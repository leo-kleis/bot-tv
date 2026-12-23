"""Script utilitario para inspeccionar las tablas en PostgreSQL."""

import asyncio
import sys

sys.path.insert(0, "src")

from bot_tv.config import load_server_config
from bot_tv.database import create_pg_pool
from bot_tv.utils import env  # noqa: F401  (carga .env mientras exista)


async def main() -> None:
    print("Verificando tablas en PostgreSQL...")
    config = load_server_config()
    if config is None:
        sys.exit("Este servidor no está instalado.")
    pool = await create_pg_pool(config.database_url)
    async with pool.acquire() as conn:
        query = (
            "SELECT tablename FROM pg_tables"
            " WHERE schemaname = 'public' ORDER BY tablename"
        )
        tables = await conn.fetch(query)
        print(f"Tablas creadas ({len(tables)}):")
        for t in tables:
            print(f"  - {t['tablename']}")
    await pool.close()
    print("Listo.")


if __name__ == "__main__":
    asyncio.run(main())
