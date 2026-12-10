export const TOAST_DURATION_MS = 2600;

export interface ToastTimer {
  show: (msg: string) => void;
  clear: () => void;
}

export function createToastTimer(
  setToast: (msg: string | null) => void,
  durationMs: number = TOAST_DURATION_MS,
): ToastTimer {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  return {
    show(msg) {
      cancel();
      setToast(msg);
      timer = setTimeout(() => {
        timer = null;
        setToast(null);
      }, durationMs);
    },
    clear() {
      cancel();
      setToast(null);
    },
  };
}
