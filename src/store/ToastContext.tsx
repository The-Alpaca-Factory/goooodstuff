import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createToastTimer } from './toastTimer';
import {
  ToastActionsContext,
  ToastMessageContext,
  type ToastActions,
} from './toast';

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<string | null>(null);

  const timer = useMemo(() => createToastTimer(setToast), []);
  const actions = useMemo<ToastActions>(
    () => ({ showToast: timer.show, clearToast: timer.clear }),
    [timer]
  );

  useEffect(() => timer.clear, [timer]);

  return (
    <ToastActionsContext.Provider value={actions}>
      <ToastMessageContext.Provider value={toast}>
        {children}
      </ToastMessageContext.Provider>
    </ToastActionsContext.Provider>
  );
}
