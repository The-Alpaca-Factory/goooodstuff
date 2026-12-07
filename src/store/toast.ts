import { createContext, useContext } from 'react';

export interface ToastActions {
  showToast: (msg: string) => void;
  clearToast: () => void;
}

export const ToastMessageContext = createContext<string | null>(null);
export const ToastActionsContext = createContext<ToastActions | null>(null);

export function useToastActions(): ToastActions {
  const ctx = useContext(ToastActionsContext);
  if (!ctx) {
    throw new Error('useToastActions must be used within a ToastProvider');
  }
  return ctx;
}

export function useToast(): ToastActions & { toast: string | null } {
  const toast = useContext(ToastMessageContext);
  const actions = useToastActions();
  return { toast, ...actions };
}
