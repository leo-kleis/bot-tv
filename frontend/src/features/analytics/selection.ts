/** Lo que muestra el panel de mensajes: un intervalo del directo o las palabras de una persona. */
export interface MessagesSelection {
  /** Directo al que pertenece: el panel sigue mostrándolo mientras se cierra aunque se cambie de sesión. */
  streamId: string;
  title: string;
  subtitle: string;
  since: string | null;
  until: string | null;
  userId: string | null;
}
