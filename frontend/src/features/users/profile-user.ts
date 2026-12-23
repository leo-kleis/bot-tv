export interface ProfileUser {
  username: string;
  display_name?: string | null;
  user_id?: string | null;
  nickname?: string | null;
  sub_tier?: string | null;
  is_bot?: boolean;
  is_moderator?: boolean;
  is_vip?: boolean;
  is_subscriber?: boolean;
}

/** El nombre con que se muestra a la persona en avisos y confirmaciones. */
export function userLabel(user: ProfileUser): string {
  return user.display_name || user.username;
}
