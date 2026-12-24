import { cn } from '@/lib/utils';

/** La marca, en las pantallas de antes de entrar. */
export function Brand({ isLarge = false }: { isLarge?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <img
        src={`${import.meta.env.BASE_URL}icons/icon-192.png`}
        alt=""
        className={isLarge ? 'size-14 rounded-xl' : 'size-10 rounded-lg'}
      />
      <span className={cn('font-bold', isLarge ? 'text-[34px] leading-none' : 'text-h2')}>
        bot-tv
      </span>
    </div>
  );
}
