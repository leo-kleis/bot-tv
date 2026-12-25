"""Base de datos local: copia de la real en Docker, con datos de relleno.

Uso: uv run python extra/local_db.py <comando>

  setup         respaldo, carga y relleno en un solo paso
  backup        copia la base real a backups/, sin cuentas ni claves (solo la lee)
  restore       recrea la base local y carga el ultimo respaldo
  seed          agrega los datos de relleno, todos marcados con "demo"
  check         compara la base local con el respaldo
  run <cmd...>  ejecuta un comando contra la base local, sin claves reales
  down          detiene el contenedor; con --purge borra la base y los respaldos
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import json
import os
import random
import shutil
import sys
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from urllib.parse import unquote, urlsplit

import asyncpg
from dotenv import dotenv_values

from bot_tv.config import ServerConfigError, format_master_key, read_server_file

ROOT = Path(__file__).resolve().parents[1]
BACKUPS_DIR = ROOT / "backups"
COMPOSE_FILE = ROOT / "compose.dev.yml"
IMAGE = "postgres:17.2"
CONTAINER = "bot-tv-dev-db"
LOCAL_USER = "bot_tv"
LOCAL_DATABASE = "bot_tv"
DEFAULT_LOCAL_URL = "postgresql://bot_tv:local@127.0.0.1:54329/bot_tv"
LOCAL_HOST = "127.0.0.1"

# Sus filas no se copian. Con los tokens, un arranque local seria el bot real; y las
# cuentas, sus sesiones y la auditoria estan cifradas con la clave maestra real.
PRIVATE_TABLES = (
    "tokens",
    "accounts",
    "account_channels",
    "account_devices",
    "account_passkeys",
    "account_people",
    "account_secrets",
    "account_sessions",
    "alerts",
    "audit_checkpoint",
    "audit_log",
    "favorite_channels",
    "forgotten_people",
    "one_time_links",
    "server_settings",
    "sign_in_throttle",
    "visited_channels",
    "visited_messages",
    "visited_samples",
    "visited_streams",
)
MIGRATIONS_TABLE = "_prisma_migrations"

# Claves de servicios reales que ningun comando local debe recibir desde .env.
BLANKED_VARIABLES = (
    "TWITCH_CLIENT_ID",
    "TWITCH_CLIENT_SECRET",
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
    "WEB_ACCESS_TOKEN",
)
LOCAL_ENCRYPTION_KEY = base64.urlsafe_b64encode(
    b"bot-tv-local-only-encryption-key"
).decode()
LOCAL_MASTER_KEY = format_master_key(b"bot-tv-local-only-master-key-000")
# Aparte de la carpeta protegida real, para que nada local la toque.
LOCAL_HOME = BACKUPS_DIR / "local-home"

# Por tabla: filas totales y filas de relleno (None si la tabla no lleva relleno).
COUNT_QUERIES: dict[str, tuple[str, str | None]] = {
    "app_settings": ("SELECT count(*) FROM app_settings", None),
    "api_consumption_log": ("SELECT count(*) FROM api_consumption_log", None),
    "users": (
        "SELECT count(*) FROM users",
        "SELECT count(*) FROM users WHERE user_id LIKE 'demo-%'",
    ),
    "channel_users": (
        "SELECT count(*) FROM channel_users",
        "SELECT count(*) FROM channel_users WHERE user_id LIKE 'demo-%'",
    ),
    "chat_history": (
        "SELECT count(*) FROM chat_history",
        "SELECT count(*) FROM chat_history WHERE stream_id LIKE 'demo-%'",
    ),
    "stream_sessions": (
        "SELECT count(*) FROM stream_sessions",
        "SELECT count(*) FROM stream_sessions WHERE stream_id LIKE 'demo-%'",
    ),
    "viewer_snapshots": (
        "SELECT count(*) FROM viewer_snapshots",
        "SELECT count(*) FROM viewer_snapshots WHERE stream_id LIKE 'demo-%'",
    ),
    "stream_events": (
        "SELECT count(*) FROM stream_events",
        "SELECT count(*) FROM stream_events WHERE stream_id LIKE 'demo-%'",
    ),
}


class LocalDbError(Exception):
    """Fallo esperado, con un mensaje para mostrar."""


# ── Aislamiento de la base real ─────────────────────────────────────────────


def local_url() -> str:
    """Retorna la direccion local y rechaza cualquier otro equipo."""
    url = os.environ.get("LOCAL_DATABASE_URL", DEFAULT_LOCAL_URL)
    host = urlsplit(url).hostname
    if host != LOCAL_HOST:
        raise LocalDbError(
            f"La base local debe estar en {LOCAL_HOST}, no en '{host}'. "
            "No se ejecuto nada."
        )
    return url


def local_environment() -> dict[str, str]:
    """Entorno para los comandos locales: la base local y ninguna clave real.

    python-dotenv y dotenv no reemplazan variables que ya existen, aunque esten
    vacias, asi que estos valores ganan a los de .env.
    """
    url = local_url()
    return {
        **os.environ,
        **dict.fromkeys(BLANKED_VARIABLES, ""),
        "DATABASE_URL": url,
        "DIRECT_URL": url,
        "ENCRYPTION_KEY": LOCAL_ENCRYPTION_KEY,
        "MASTER_KEY": LOCAL_MASTER_KEY,
        "BOT_TV_HOME": str(LOCAL_HOME),
        "APP_ENV": "development",
    }


def source_environment() -> dict[str, str]:
    """Conexion de la base real para pg_dump, como variables PG*.

    Va por el entorno para que la clave no aparezca en ningun comando.
    """
    try:
        config = read_server_file()
    except ServerConfigError as e:
        raise LocalDbError(str(e)) from None
    values = dotenv_values(ROOT / ".env")
    address = values.get("DIRECT_URL") or values.get("DATABASE_URL") or ""
    return connection_environment(config.database_url if config else address)


def connection_environment(address: str) -> dict[str, str]:
    """Una direccion como variables PG*, para usarla desde un contenedor."""
    url = urlsplit(address)
    if not url.hostname:
        raise LocalDbError("No se encontro la direccion de la base real.")
    is_here = url.hostname in (LOCAL_HOST, "localhost")
    return {
        # Dentro del contenedor, este equipo tiene otro nombre.
        "PGHOST": "host.docker.internal" if is_here else url.hostname,
        "PGPORT": str(url.port or 5432),
        "PGUSER": unquote(url.username or ""),
        "PGPASSWORD": unquote(url.password or ""),
        "PGDATABASE": url.path.lstrip("/") or "postgres",
        "PGSSLMODE": "prefer" if is_here else "require",
    }


# ── Procesos ────────────────────────────────────────────────────────────────


async def execute(
    program: str,
    *args: str,
    env: dict[str, str] | None = None,
    stdin: Path | None = None,
    stdout: Path | None = None,
) -> bytes:
    """Ejecuta un programa y retorna su salida; falla si termina con error."""
    path = shutil.which(program)
    if path is None:
        raise LocalDbError(f"No se encontro '{program}'.")
    source = stdin.open("rb") if stdin else None
    target = stdout.open("wb") if stdout else None
    try:
        process = await asyncio.create_subprocess_exec(
            path,
            *args,
            cwd=ROOT,
            env=env,
            stdin=source or asyncio.subprocess.DEVNULL,
            stdout=target or asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        output, errors = await process.communicate()
    finally:
        for stream in (source, target):
            if stream:
                stream.close()
    if process.returncode:
        detail = (errors or output or b"").decode(errors="replace").strip()
        raise LocalDbError(f"'{program}' fallo:\n{detail[-2000:]}")
    return output or b""


async def start_container() -> None:
    """Levanta PostgreSQL y espera a que responda."""
    await execute("docker", "compose", "-f", str(COMPOSE_FILE), "up", "-d", "--wait")


def latest_backup() -> Path:
    backups = sorted(BACKUPS_DIR.glob("*.dump"))
    if not backups:
        raise LocalDbError("No hay respaldos. Ejecuta primero: backup")
    return backups[-1]


# ── Respaldo y carga ────────────────────────────────────────────────────────


async def backup() -> None:
    """Copia la base real, sin las filas de `PRIVATE_TABLES`."""
    BACKUPS_DIR.mkdir(exist_ok=True)
    source = source_environment()
    stamp = datetime.now().astimezone().strftime("%Y%m%d-%H%M%S")
    target = BACKUPS_DIR / f"{stamp}.dump"
    partial = target.with_suffix(".partial")
    forwarded = [part for name in source for part in ("-e", name)]
    try:
        # pg_dump abre una transaccion de solo lectura: no puede escribir en la real.
        await execute(
            *("docker", "run", "--rm", *forwarded, IMAGE, "pg_dump"),
            *("--schema=public", "--no-owner", "--no-privileges"),
            *(f"--exclude-table-data=public.{table}" for table in PRIVATE_TABLES),
            "--format=custom",
            env={**os.environ, **source},
            stdout=partial,
        )
        partial.replace(target)
    finally:
        partial.unlink(missing_ok=True)
    print(f"Respaldo: {target.relative_to(ROOT)} ({target.stat().st_size // 1024} KB)")


async def restore() -> None:
    """Recrea la base local desde el ultimo respaldo y aplica migraciones nuevas.

    La estructura sale del respaldo y no de prisma/migrations, para trabajar con
    la que tiene la base real aunque las migraciones no la describan completa.
    """
    environment = local_environment()
    dump = latest_backup()
    await start_container()
    psql = ("exec", CONTAINER, "psql", "-U", LOCAL_USER, "-d", "postgres", "-q")
    await execute(
        *("docker", *psql, "-v", "ON_ERROR_STOP=1"),
        *("-c", f"DROP DATABASE IF EXISTS {LOCAL_DATABASE} WITH (FORCE)"),
        *("-c", f"CREATE DATABASE {LOCAL_DATABASE}"),
    )
    await execute(
        *("docker", "exec", CONTAINER, "psql", "-U", LOCAL_USER, "-q"),
        *("-d", LOCAL_DATABASE, "-c", "DROP SCHEMA public"),
    )
    await execute(
        *("docker", "exec", "-i", CONTAINER, "pg_restore", "-U", LOCAL_USER),
        *("-d", LOCAL_DATABASE, "--no-owner", "--exit-on-error"),
        stdin=dump,
    )
    await execute("pnpm", "exec", "prisma", "migrate", "deploy", env=environment)
    print(f"Base local cargada desde {dump.name}")


async def backup_counts(dump: Path) -> dict[str, int]:
    """Cuenta las filas de cada tabla dentro del respaldo."""
    script = await execute(
        *("docker", "exec", "-i", CONTAINER, "pg_restore", "--data-only", "-f", "-"),
        stdin=dump,
    )
    counts: dict[str, int] = {}
    table: str | None = None
    for line in script.decode(errors="replace").split("\n"):
        if table is not None:
            if line == "\\.":
                table = None
            else:
                counts[table] += 1
        elif line.startswith("COPY public."):
            table = line.split()[1].removeprefix("public.")
            counts[table] = 0
    return counts


async def check() -> None:
    """Compara la base local con el respaldo y revisa las marcas del relleno."""
    url = local_url()
    expected = await backup_counts(latest_backup())
    problems: list[str] = []
    if private := [table for table in PRIVATE_TABLES if expected.get(table)]:
        problems.append(f"el respaldo contiene filas de {', '.join(private)}")
    conn = await asyncpg.connect(url)
    try:
        for table, rows in sorted(expected.items()):
            if table in (*PRIVATE_TABLES, MIGRATIONS_TABLE):
                continue
            if table not in COUNT_QUERIES:
                problems.append(f"{table}: tabla nueva sin consulta de conteo")
                continue
            total_query, demo_query = COUNT_QUERIES[table]
            total = await conn.fetchval(total_query)
            demo = await conn.fetchval(demo_query) if demo_query else 0
            # Usar la app agrega filas propias; lo que no puede pasar es que falten.
            added = total - demo - rows
            print(f"{table:20} respaldo {rows:6} relleno {demo:6} por el uso {added:5}")
            if added < 0:
                problems.append(f"{table}: faltan {-added} filas del respaldo")
            if demo_query and not demo:
                problems.append(f"{table}: sin datos de relleno")
    finally:
        await conn.close()
    if problems:
        raise LocalDbError("La base local no esta completa: " + "; ".join(problems))
    print("La base local tiene todo el respaldo.")


# ── Relleno ─────────────────────────────────────────────────────────────────

DEMO_SEED = 20261223
DEMO_USERS = 180
DEMO_STREAMS = 18
DAYS_BETWEEN_STREAMS = 6
SNAPSHOT_INTERVAL = timedelta(minutes=1)
MIN_STREAM_MINUTES, MAX_STREAM_MINUTES = 95, 290

# Dos nombres largos a proposito: la interfaz tiene que poder con ellos.
DEMO_NAMES = (
    "luna_pixel",
    "elGatoConBotasDeAgua",
    "nico_tv",
    "ValeStreams",
    "zorro_nocturno",
    "MaxiGamer",
    "cata_lina",
    "TheRealPancho",
    "sofi_art",
    "nombre_de_usuario_largo",
    "rayo_mcqueen",
    "DonTorta",
)
DEMO_TITLES = (
    ("Ranked hasta subir de liga o llorar en el intento", "League of Legends"),
    ("Construyendo una ciudad con el chat", "Cities: Skylines II"),
    ("Charla tranquila de domingo", "Just Chatting"),
    (
        "Maratón completa del juego que ustedes votaron, con pausas, premios "
        "sorpresa y un invitado al final",
        "Hollow Knight: Silksong",
    ),
    ("Programando el bot en vivo", "Software and Game Development"),
    ("Speedrun: vamos por el récord personal", "Celeste"),
)
DEMO_MESSAGES = (
    "hola chat!",
    "buenas buenas, llegué justo",
    "jajajaja no puede ser",
    "GG",
    "Kappa",
    "PogChamp PogChamp PogChamp",
    "¿a qué hora termina el directo de hoy?",
    "subí un clip de eso https://clips.twitch.tv/ejemplo",
    "@luna_pixel tienes toda la razón",
    "esa jugada estuvo increíble, no sé cómo lo hiciste",
    "no se escucha el juego, solo el micrófono",
    "<b>esto no debería verse en negrita</b>",
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "yo digo que esta vez sí sale, llevamos toda la tarde intentando lo mismo "
    "y cada vez falta menos",
)
DEMO_REWARDS = (
    ("Hidrátate", 200),
    ("Elige la próxima canción", 1500),
    ("Mensaje destacado", 500),
    ("Cambiar el título por 10 minutos", 5000),
)


def demo_event(rng: random.Random, kind: str, name: str) -> dict[str, object]:
    """Arma event_data con la misma forma que twitch_events_component.py."""
    who = {"user_name": name.lower(), "display_name": name}
    tier = rng.choice(("1000", "1000", "1000", "2000", "3000"))
    match kind:
        case "raid":
            return {
                "from_broadcaster": name.lower(),
                "viewer_count": rng.randint(5, 140),
                "from_display_name": name,
            }
        case "subscription":
            return {**who, "tier": tier, "gift": rng.random() < 0.3}
        case "subscription_gift":
            total = rng.choice((1, 1, 5, 10))
            return {
                **who,
                "tier": "1000",
                "total": total,
                "cumulative_total": total + rng.randint(0, 40),
                "anonymous": False,
            }
        case "subscription_message":
            months = rng.randint(2, 38)
            return {
                **who,
                "tier": tier,
                "cumulative_months": months,
                "streak_months": rng.choice((None, months)),
                "message": rng.choice(DEMO_MESSAGES),
            }
        case "cheer":
            return {
                **who,
                "bits": rng.choice((1, 50, 100, 100, 500, 1000)),
                "message": rng.choice(DEMO_MESSAGES),
                "anonymous": False,
            }
        case "channel_points":
            title, cost = rng.choice(DEMO_REWARDS)
            text = rng.choice(DEMO_MESSAGES) if cost == 500 else ""
            return {
                "reward_title": title,
                "reward_cost": cost,
                "user_input": text,
                **who,
            }
    raise LocalDbError(f"Tipo de evento sin relleno: {kind}")


# Rango de eventos por directo.
DEMO_EVENT_RANGES = {
    "raid": (0, 2),
    "subscription": (1, 7),
    "subscription_gift": (0, 3),
    "subscription_message": (0, 5),
    "cheer": (1, 6),
    "channel_points": (4, 18),
}


def demo_viewer_curve(
    rng: random.Random, minutes: int, peak: int, raids: list[tuple[int, int]]
) -> list[int]:
    """Sube al empezar, oscila, baja al final y salta con cada raid."""
    curve: list[int] = []
    drift = 0.0
    for minute in range(minutes):
        ramp = min(1.0, (minute + 3) / 35, (minutes - minute + 2) / 18)
        drift = max(-0.2, min(0.2, drift + rng.uniform(-0.03, 0.03)))
        # Cada raid aporta espectadores que se van de a poco.
        extra = sum(size * 0.97 ** (minute - at) for at, size in raids if minute >= at)
        curve.append(max(1, round(peak * ramp * (0.8 + drift) + extra)))
    return curve


async def seed() -> None:
    """Agrega usuarios, directos, espectadores, eventos y chat de relleno."""
    url = local_url()
    rng = random.Random(DEMO_SEED)
    today = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)

    names: list[str] = []
    for index in range(DEMO_USERS):
        copy, base = divmod(index, len(DEMO_NAMES))
        names.append(f"{DEMO_NAMES[base]}{copy + 1 if copy else ''}")
    user_ids = [f"demo-{i:04}" for i in range(DEMO_USERS)]
    people = list(zip(user_ids, names, strict=True))

    conn = await asyncpg.connect(url)
    try:
        channel_id = await conn.fetchval(
            "SELECT channel_id FROM stream_sessions ORDER BY started_at DESC LIMIT 1"
        )
        if channel_id is None:
            raise LocalDbError("La base local esta vacia. Ejecuta primero: restore")
        async with conn.transaction():
            await clear_demo(conn)
            await seed_people(conn, rng, channel_id, people)
            for index in range(DEMO_STREAMS):
                days = (DEMO_STREAMS - index) * DAYS_BETWEEN_STREAMS
                started_at = today - timedelta(days=days - rng.randint(0, 2))
                started_at += timedelta(hours=rng.choice((18, 20, 22, 23)))
                await seed_stream(conn, rng, channel_id, index, started_at, people)
    finally:
        await conn.close()
    print(f"Relleno: {DEMO_USERS} usuarios y {DEMO_STREAMS} directos")


async def clear_demo(conn: asyncpg.Connection) -> None:
    """Borra el relleno anterior; los datos copiados no llevan la marca."""
    await conn.execute(
        """
        DELETE FROM chat_history WHERE stream_id LIKE 'demo-%';
        DELETE FROM stream_events WHERE stream_id LIKE 'demo-%';
        DELETE FROM viewer_snapshots WHERE stream_id LIKE 'demo-%';
        DELETE FROM stream_sessions WHERE stream_id LIKE 'demo-%';
        DELETE FROM channel_users WHERE user_id LIKE 'demo-%';
        DELETE FROM users WHERE user_id LIKE 'demo-%';
        """
    )


async def seed_people(
    conn: asyncpg.Connection,
    rng: random.Random,
    channel_id: str,
    people: list[tuple[str, str]],
) -> None:
    """Crea los usuarios y sus roles; las altas y bajas van con cada directo."""
    await conn.copy_records_to_table(
        "users",
        columns=("user_id", "username", "display_name", "nickname", "is_bot"),
        records=[
            (
                user_id,
                name.lower(),
                name,
                "Apodo de prueba" if index % 25 == 3 else None,
                index == 7,
            )
            for index, (user_id, name) in enumerate(people)
        ],
    )
    records = []
    for index, (user_id, _name) in enumerate(people):
        subscribed = index % 6 == 1
        records.append(
            (
                channel_id,
                user_id,
                index < 4,
                4 <= index < 10,
                subscribed,
                rng.choice(("1000", "1000", "2000", "3000")) if subscribed else None,
                people[0][0] if subscribed and index % 12 == 1 else None,
            )
        )
    await conn.copy_records_to_table(
        "channel_users",
        columns=(
            "channel_id",
            "user_id",
            "is_moderator",
            "is_vip",
            "is_subscriber",
            "sub_tier",
            "gifter_id",
        ),
        records=records,
    )


async def seed_stream(
    conn: asyncpg.Connection,
    rng: random.Random,
    channel_id: str,
    index: int,
    started_at: datetime,
    people: list[tuple[str, str]],
) -> None:
    """Crea un directo cerrado con sus espectadores, eventos, seguidores y chat."""
    stream_id = f"demo-{index:04}"
    minutes = rng.randint(MIN_STREAM_MINUTES, MAX_STREAM_MINUTES)
    title, category = DEMO_TITLES[index % len(DEMO_TITLES)]

    events: list[tuple[int, str, dict[str, object]]] = []
    raids: list[tuple[int, int]] = []
    for kind, (low, high) in DEMO_EVENT_RANGES.items():
        for _ in range(rng.randint(low, high)):
            minute = rng.randint(5, minutes - 5)
            data = demo_event(rng, kind, rng.choice(people)[1])
            events.append((minute, kind, data))
            if kind == "raid":
                raids.append((minute, int(str(data["viewer_count"]))))
    curve = demo_viewer_curve(rng, minutes, 25 + index * 7, raids)

    await conn.execute(
        """
        INSERT INTO stream_sessions (
            stream_id, channel_id, title, category_name, is_live,
            started_at, ended_at, last_seen_at, peak_viewers, close_reason
        )
        VALUES ($1, $2, $3, $4, FALSE, $5, $6, $6, $7, 'eventsub_offline')
        """,
        *(stream_id, channel_id, title, category, started_at),
        *(started_at + timedelta(minutes=minutes), max(curve)),
    )
    await conn.copy_records_to_table(
        "viewer_snapshots",
        columns=("stream_id", "channel_id", "viewer_count", "recorded_at"),
        records=[
            (stream_id, channel_id, viewers, started_at + SNAPSHOT_INTERVAL * minute)
            for minute, viewers in enumerate(curve)
        ],
    )
    await conn.executemany(
        """
        INSERT INTO stream_events (
            stream_id, channel_id, event_type, event_data, timestamp
        )
        VALUES ($1, $2, $3, $4::jsonb, $5)
        """,
        [
            (
                stream_id,
                channel_id,
                kind,
                json.dumps(data),
                started_at + timedelta(minutes=minute, seconds=rng.randint(0, 59)),
            )
            for minute, kind, data in sorted(events, key=lambda event: event[0])
        ],
    )

    # Cada persona sigue el canal una sola vez, repartida entre los directos.
    followers = people[index::DEMO_STREAMS]
    for order, (user_id, _name) in enumerate(followers):
        followed_at = started_at + timedelta(minutes=rng.randint(1, minutes - 30))
        left_at = followed_at + timedelta(minutes=20) if order % 5 == 4 else None
        await conn.execute(
            """
            UPDATE channel_users SET followed_at = $3, unfollowed_at = $4
            WHERE channel_id = $1 AND user_id = $2
            """,
            *(channel_id, user_id, followed_at, left_at),
        )

    chatters = rng.sample(people, 40)
    await conn.copy_records_to_table(
        "chat_history",
        columns=("id", "channel_id", "user_id", "message", "timestamp", "stream_id"),
        records=[
            (
                uuid.UUID(int=rng.getrandbits(128), version=4),
                channel_id,
                rng.choice(chatters)[0],
                rng.choice(DEMO_MESSAGES),
                started_at + timedelta(seconds=rng.randint(30, minutes * 60 - 30)),
                stream_id,
            )
            for _ in range(rng.randint(120, 420))
        ],
    )


# ── Comandos ────────────────────────────────────────────────────────────────


async def run_command(command: list[str]) -> int:
    """Ejecuta un comando con el entorno local y retorna su codigo de salida."""
    if command and command[0] == "--":
        command = command[1:]
    if not command:
        raise LocalDbError("Falta el comando. Ejemplo: run uv run bot-tv")
    path = shutil.which(command[0])
    if path is None:
        raise LocalDbError(f"No se encontro '{command[0]}'.")
    process = await asyncio.create_subprocess_exec(
        path, *command[1:], cwd=ROOT, env=local_environment()
    )
    return await process.wait()


async def down(*, purge: bool) -> None:
    """Detiene el contenedor y, si se pide, borra la base local y los respaldos."""
    extra = ("--volumes",) if purge else ()
    await execute("docker", "compose", "-f", str(COMPOSE_FILE), "down", *extra)
    if purge:
        for dump in BACKUPS_DIR.glob("*.dump"):
            dump.unlink()
    print("Base local borrada con sus respaldos" if purge else "Contenedor detenido")


async def dispatch(arguments: argparse.Namespace) -> int:
    match arguments.command:
        case "setup":
            await backup()
            await restore()
            await seed()
        case "backup":
            await backup()
        case "restore":
            await restore()
        case "seed":
            await seed()
        case "check":
            await check()
        case "run":
            return await run_command(arguments.args)
        case "down":
            await down(purge=arguments.purge)
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("setup", "backup", "restore", "seed", "check"):
        commands.add_parser(name)
    runner = commands.add_parser("run")
    runner.add_argument("args", nargs=argparse.REMAINDER)
    commands.add_parser("down").add_argument("--purge", action="store_true")
    try:
        # Todo comando valida primero que la base destino sea la local.
        local_url()
        sys.exit(asyncio.run(dispatch(parser.parse_args())))
    except LocalDbError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
