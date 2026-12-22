import { useEffect, useReducer } from 'react';

const MAX_TIMER_MS = 2 ** 31 - 1;

// Renders again when the time passes, and on a return to the app, because a sleeping phone holds timers back
export function useRenderAt(time: string | undefined) {
  const [, render] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState === 'visible') render();
    };
    document.addEventListener('visibilitychange', onReturn);
    const wait = time ? Date.parse(time) - Date.now() : NaN;
    const timer =
      wait > 0 && wait < MAX_TIMER_MS
        ? window.setTimeout(render, wait + 50)
        : undefined;
    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.clearTimeout(timer);
    };
  }, [time]);
  return render;
}
