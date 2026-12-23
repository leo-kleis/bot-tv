import { FollowerLists } from './follower-lists';
import { Summary } from './summary';
import { UsersSection } from './users-section';

/**
 * Comunidad: el resumen de seguidores y la lista de usuarios. El panel es el contenedor de las
 * consultas `@container` de sus partes (filtros, estadísticas, paginación).
 */
export function View() {
  return (
    <div className="@container flex h-full flex-col gap-5 overflow-y-auto px-5 py-6 [overflow-anchor:none] phone:px-4 phone:pt-4 phone:pb-10 short:px-4 short:pt-3 short:pb-6 slim:gap-4 slim:px-3 slim:pt-3 slim:pb-8">
      <div className="flex w-full min-w-0 flex-col gap-4 @min-[820px]:flex-row @min-[820px]:gap-6 short:flex-row short:gap-4">
        <Summary />
        <FollowerLists />
      </div>
      <UsersSection />
    </div>
  );
}
