import { Tv } from 'lucide-react';

import { EmptyState } from '@/components/view-states';
import { useLive } from '@/live';

/** Reproductor oficial de Twitch: https://dev.twitch.tv/docs/embed/video-and-clips/ */
function playerUrl(channel: string): string {
  const url = new URL('https://player.twitch.tv/');
  url.search = new URLSearchParams({
    channel,
    // Twitch solo se muestra dentro del dominio que se declara aquí.
    parent: window.location.hostname,
    autoplay: 'true',
    muted: 'false',
  }).toString();
  return url.href;
}

/** El directo del canal. Al cambiar de vista se desmonta y deja de consumir datos y sonar. */
export function StreamView() {
  const channel = useLive(state => state.stream.broadcasterName);
  if (!channel) return <EmptyState icon={Tv}>Todavía no llegan los datos del canal.</EmptyState>;

  return (
    <div className="[container-type:size] flex h-full items-center justify-center p-[clamp(16px,3vw,24px)]">
      {/* El lado que falte manda: así el video conserva 16:9 sin franjas negras. */}
      <iframe
        src={playerUrl(channel)}
        title={`Directo de ${channel} en Twitch`}
        allow="autoplay; fullscreen"
        // `scheme-light`: con el modo oscuro de la app, el navegador pinta de blanco lo que carga.
        className="aspect-video w-[min(100cqw,1000px,100cqh*16/9)] shrink-0 appear-1 rounded-xl border bg-background scheme-light shadow-lg"
      />
    </div>
  );
}
