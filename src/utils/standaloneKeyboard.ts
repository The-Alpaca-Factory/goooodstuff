const FIELD = 'input, select, textarea';
const FOCUS_SCROLL_DELAY_MS = 300;

interface ViewportLike {
  height: number;
  scale: number;
  addEventListener(type: 'resize', listener: () => void): void;
  removeEventListener(type: 'resize', listener: () => void): void;
}

export function isUnzoomed(scale: number): boolean {
  return Math.abs(scale - 1) < 0.01;
}

// The shell height follows the visual viewport, so the keyboard cannot cover the footer button.
// Pinch zoom also shrinks that height, so it is ignored while the page is zoomed.
export function startStandaloneKeyboard(
  viewport: ViewportLike | null,
  root: HTMLElement,
  doc: Document,
): () => void {
  let focusTimer: number | undefined;
  const apply = () => {
    if (viewport && isUnzoomed(viewport.scale)) {
      root.style.setProperty('--app-height', `${viewport.height}px`);
    }
  };
  const onFocusIn = (event: FocusEvent) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.matches(FIELD)) return;
    window.clearTimeout(focusTimer);
    focusTimer = window.setTimeout(
      () => target.scrollIntoView({ block: 'center', behavior: 'smooth' }),
      FOCUS_SCROLL_DELAY_MS,
    );
  };
  apply();
  viewport?.addEventListener('resize', apply);
  doc.addEventListener('focusin', onFocusIn);
  return () => {
    window.clearTimeout(focusTimer);
    viewport?.removeEventListener('resize', apply);
    doc.removeEventListener('focusin', onFocusIn);
    root.style.removeProperty('--app-height');
  };
}
