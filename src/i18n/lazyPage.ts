import { lazy, type ComponentType } from 'react';
import { loadThai, requestedLanguage, waitForThai } from './i18n';

// The page's module registers its namespace; this gets the Thai text before the page shows.
export function loadRouteMessages(): Promise<void> {
  return requestedLanguage() === 'th'
    ? waitForThai(loadThai())
    : Promise.resolve();
}

export function lazyPage<Props>(
  load: () => Promise<{ default: ComponentType<Props> }>,
) {
  return lazy(async () => {
    const page = await load();
    await loadRouteMessages();
    return page;
  });
}
