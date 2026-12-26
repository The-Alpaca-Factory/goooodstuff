import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuthSession } from './auth';
import { createToastTimer } from './toastTimer';
import {
  ToastActionsContext,
  ToastMessageContext,
  type ToastActions,
} from './toast';

export function ToastProvider({ children }: { children: ReactNode }) {
  const { user, getUserId } = useAuthSession();
  const userId = user?.id ?? null;
  const [toast, setToast] = useState<string | null>(null);
  // Who was signed in when the toast on screen was shown
  const ownerId = useRef<string | null>(null);

  const [timer] = useState(() => createToastTimer(setToast));
  const actions = useMemo<ToastActions>(
    () => ({
      // A new function per User: a late request of an earlier User still holds the old one and shows nothing
      showToast: (msg) => {
        const currentId = getUserId();
        if (userId && currentId && currentId !== userId) return;
        ownerId.current = currentId;
        timer.show(msg);
      },
      clearToast: timer.clear,
    }),
    [userId, getUserId, timer],
  );

  // By owner, not by timing: the sign-out and sign-in toasts show before React renders the change
  useEffect(() => {
    if (ownerId.current && ownerId.current !== userId) timer.clear();
  }, [userId, timer]);

  useEffect(() => timer.clear, [timer]);

  return (
    <ToastActionsContext.Provider value={actions}>
      <ToastMessageContext.Provider value={toast}>
        {children}
      </ToastMessageContext.Provider>
    </ToastActionsContext.Provider>
  );
}
