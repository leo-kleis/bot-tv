import { create } from 'zustand';

interface UsersPanelState {
  isOpen: boolean;
}

/**
 * Panel "En canal" del chat bajo el ancho de escritorio. Vive fuera del chat porque se abre desde
 * la cabecera, también cuando otra vista está a la vista.
 */
export const useUsersPanel = create<UsersPanelState>()(() => ({ isOpen: false }));

export function setUsersPanelOpen(isOpen: boolean): void {
  useUsersPanel.setState({ isOpen });
}
