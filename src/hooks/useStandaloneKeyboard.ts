import { useEffect } from 'react';
import { isStandaloneDisplay } from '../utils/displayMode';
import { startStandaloneKeyboard } from '../utils/standaloneKeyboard';

export function useStandaloneKeyboard() {
  useEffect(() => {
    if (!isStandaloneDisplay()) return;
    return startStandaloneKeyboard(
      window.visualViewport,
      document.documentElement,
      document,
    );
  }, []);
}
