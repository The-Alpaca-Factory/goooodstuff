import { useEffect } from 'react';
import { isStandaloneDisplay } from '../utils/displayMode';

const FIELD = 'input, select, textarea';

// Standalone mode only. The shell height follows the visual viewport, so the keyboard cannot cover the footer button, and a focused field scrolls into view.
export function useStandaloneKeyboard() {
  useEffect(() => {
    if (!isStandaloneDisplay()) return;
    const viewport = window.visualViewport;
    const root = document.documentElement;
    const apply = () => {
      if (viewport)
        root.style.setProperty('--app-height', `${viewport.height}px`);
    };
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || !target.matches(FIELD)) return;
      window.setTimeout(
        () => target.scrollIntoView({ block: 'center', behavior: 'smooth' }),
        300,
      );
    };
    apply();
    viewport?.addEventListener('resize', apply);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      viewport?.removeEventListener('resize', apply);
      document.removeEventListener('focusin', onFocusIn);
      root.style.removeProperty('--app-height');
    };
  }, []);
}
