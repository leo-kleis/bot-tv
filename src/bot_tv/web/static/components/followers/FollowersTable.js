import { html } from 'preact-setup';
import { FollowStatus, UserRoles } from '../user/UserStatus.js';
import { APP_LOCALE } from 'lib/utils';

export function FollowersTable({
  users = [],
  loadingUsers,
  sortBy,
  sortOrder,
  onSort,
  onOpenProfile,
}) {
  return html`
    <div
      class="users-table-wrapper ${loadingUsers ? 'loading' : ''}"
      style="border-radius: var(--radius-sm) var(--radius-sm) 0 0; border-bottom: none; position: relative;"
    >
      ${
        loadingUsers &&
        html`
          <div class="table-loading-overlay">
            <span class="spinner"></span> Cargando usuarios...
          </div>
        `
      }
      ${
        users.length === 0
          ? html`<div class="empty-table" style="border-bottom: 1px solid var(--border-2);">
              No se encontraron usuarios con los filtros seleccionados.
            </div>`
          : html`
              <table class="users-table">
                <thead>
                  <tr>
                    <th
                      class="sortable"
                      role="button"
                      tabindex=${0}
                      aria-sort=${
                        sortBy === 'username'
                          ? sortOrder === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                      }
                      onClick=${() => onSort('username')}
                      onKeyDown=${e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSort('username');
                        }
                      }}
                      data-tooltip="Ordenar por nombre"
                    >
                      Usuario
                      ${
                        sortBy === 'username'
                          ? html`<i
                              class="fa-solid fa-sort-${sortOrder === 'asc' ? 'up' : 'down'}"
                            ></i>`
                          : html`<i class="fa-solid fa-sort sort-icon-muted"></i>`
                      }
                    </th>
                    <th
                      class="sortable"
                      role="button"
                      tabindex=${0}
                      aria-sort=${
                        sortBy === 'role'
                          ? sortOrder === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                      }
                      onClick=${() => onSort('role')}
                      onKeyDown=${e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSort('role');
                        }
                      }}
                      data-tooltip="Ordenar por rol: moderador, VIP, suscriptor y bot"
                    >
                      Roles
                      ${
                        sortBy === 'role'
                          ? html`<i
                              class="fa-solid fa-sort-${sortOrder === 'asc' ? 'up' : 'down'}"
                            ></i>`
                          : html`<i class="fa-solid fa-sort sort-icon-muted"></i>`
                      }
                    </th>
                    <th
                      class="sortable"
                      role="button"
                      tabindex=${0}
                      aria-sort=${
                        sortBy === 'follow_date'
                          ? sortOrder === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                      }
                      onClick=${() => onSort('follow_date')}
                      onKeyDown=${e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSort('follow_date');
                        }
                      }}
                      data-tooltip="Ordenar por fecha de seguimiento"
                    >
                      Estado de seguimiento
                      ${
                        sortBy === 'follow_date'
                          ? html`<i
                              class="fa-solid fa-sort-${sortOrder === 'asc' ? 'up' : 'down'}"
                            ></i>`
                          : html`<i class="fa-solid fa-sort sort-icon-muted"></i>`
                      }
                    </th>
                    <th style="width: 100px; text-align: center;">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  ${users.map(u => {
                    return html`
                      <tr key=${u.user_id || u.username}>
                        <!-- Info del Usuario -->
                        <td
                          data-label="Usuario"
                          onClick=${() => onOpenProfile(u)}
                          style="cursor:pointer;"
                        >
                          <div class="user-info-cell">
                            <div class="user-display-name">${u.display_name || u.username}</div>
                            ${
                              u.nickname ||
                              (u.display_name &&
                                u.display_name.toLowerCase() !== u.username.toLowerCase())
                                ? html`
                                    <div class="user-sub-names">
                                      ${
                                        u.nickname
                                          ? html`<span
                                              class="user-nickname-tag"
                                              data-tooltip="Apodo en la app"
                                              ><i class="fa-solid fa-signature"></i>
                                              ${u.nickname}</span
                                            >`
                                          : null
                                      }
                                      ${
                                        u.display_name &&
                                        u.display_name.toLowerCase() !== u.username.toLowerCase()
                                          ? html`<span>@${u.username}</span>`
                                          : null
                                      }
                                    </div>
                                  `
                                : null
                            }
                            ${
                              u.message_count > 0
                                ? html`
                                    <div class="user-sub-names" style="margin-top:2px;">
                                      <span
                                        style="color:var(--text-muted);font-size:11px;"
                                        data-tooltip="Mensajes registrados"
                                      >
                                        <i
                                          class="fa-solid fa-message"
                                          style="font-size:11px;margin-right:3px;"
                                        ></i>
                                        ${u.message_count.toLocaleString(APP_LOCALE)}
                                      </span>
                                    </div>
                                  `
                                : null
                            }
                          </div>
                        </td>

                        <!-- Roles -->
                        <td
                          data-label="Roles"
                          onClick=${() => onOpenProfile(u)}
                          style="cursor:pointer;"
                        >
                          <${UserRoles} user=${u} />
                        </td>

                        <!-- Estado Seguimiento -->
                        <td
                          data-label="Seguimiento"
                          onClick=${() => onOpenProfile(u)}
                          style="cursor:pointer;"
                        >
                          <${FollowStatus} user=${u} />
                        </td>

                        <!-- Acciones unificadas -->
                        <td data-label="Acciones">
                          <div class="user-table-actions">
                            <button
                              type="button"
                              class="btn btn-secondary btn-sm"
                              onClick=${() => onOpenProfile(u)}
                              data-tooltip="Ver perfil y gestionar usuario"
                              aria-label="Ver perfil de ${u.display_name || u.username}"
                            >
                              <i class="fa-solid fa-user-gear"></i> Ver perfil
                            </button>
                          </div>
                        </td>
                      </tr>
                    `;
                  })}
                </tbody>
              </table>
            `
      }
    </div>
  `;
}
