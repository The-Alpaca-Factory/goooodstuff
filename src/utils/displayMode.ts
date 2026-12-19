type StandaloneNavigator = Navigator & { standalone?: boolean };

// iOS Safari sets navigator.standalone; other browsers match the display-mode media query.
export function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  if ((navigator as StandaloneNavigator).standalone === true) return true;
  return window.matchMedia('(display-mode: standalone)').matches;
}
