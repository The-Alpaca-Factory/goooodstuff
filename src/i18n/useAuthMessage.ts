import { useCallback } from 'react';
import { authMessageKey } from '../utils/authMessageKey';
import { useAccountTranslation } from './useAccountTranslation';

export function useAuthMessage() {
  const { t } = useAccountTranslation();
  return useCallback(
    (message: string): string => {
      const found = authMessageKey(message);
      // The keys with values differ in their value names, which the typed `t` cannot join.
      const translate = t as unknown as (
        key: string,
        values?: object,
      ) => string;
      return translate(found.key, 'values' in found ? found.values : undefined);
    },
    [t],
  );
}
