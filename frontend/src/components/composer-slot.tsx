import { SelectField, type SelectOption } from '@/components/select-field';
import { UserAvatar } from '@/components/user-avatar';

interface ComposerSlotProps {
  /** De quién es la foto. */
  userId: string | undefined;
  /** Dirección de la foto, si no es de alguien del canal propio. */
  picture?: string | null;
  name: string;
  color?: string;
  /** Con esto la foto abre una lista para elegir otra. Sin esto queda fija. */
  choice?: {
    /** Nombre del botón: qué hay elegido y qué se puede cambiar. */
    label: string;
    options: readonly SelectOption<string>[];
    value: string;
    onValueChange: (value: string) => void;
  };
}

/** El círculo antes del texto de `Composer`: con quién se escribe, o de qué canal se habla. */
export function ComposerSlot({
  userId,
  picture,
  name,
  color = 'var(--highlight)',
  choice,
}: ComposerSlotProps) {
  const photo = (
    <UserAvatar
      userId={userId}
      picture={picture}
      name={name}
      color={color}
      className="size-7 text-body-sm phone:text-body-sm short:size-7 short:text-body-sm"
    />
  );
  return (
    <div className="flex shrink-0 items-center gap-2 self-center after:h-5 after:w-px after:bg-border">
      {choice ? (
        <SelectField
          {...choice}
          disabled={choice.options.length === 0}
          className="size-9 justify-center rounded-sm border-transparent bg-transparent p-0 shadow-none hover:bg-accent data-[size=default]:h-9 data-open:bg-accent phone:size-11 phone:data-[size=default]:h-11"
          trigger={photo}
        />
      ) : (
        // Del tamaño del botón de la lista: la barra mide lo mismo con ella y sin ella.
        <span className="grid size-9 place-items-center phone:size-11">{photo}</span>
      )}
    </div>
  );
}
