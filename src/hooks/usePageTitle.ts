import { useEffect } from 'react';
import { BRAND_TITLE, pageTitle } from '../../shared/utils/pageTitle';

// Null while there is no name yet, so the tab never keeps the name of the page before
export function usePageTitle(name: string | null | undefined): void {
  useEffect(() => {
    document.title = pageTitle(name);
    return () => {
      document.title = BRAND_TITLE;
    };
  }, [name]);
}
