import { useEffect, useSyncExternalStore } from 'react';
import {
  getPushSnapshot,
  refreshPushState,
  subscribePushState,
} from './pushClient';

export function usePush() {
  const snapshot = useSyncExternalStore(
    subscribePushState,
    getPushSnapshot,
    getPushSnapshot,
  );
  useEffect(() => {
    void refreshPushState();
    // Allowing or blocking in the phone's settings changes the state without a reload
    let status: PermissionStatus | null = null;
    const onChange = () => void refreshPushState();
    navigator.permissions
      ?.query({ name: 'notifications' })
      .then((s) => {
        status = s;
        s.addEventListener('change', onChange);
      })
      .catch(() => undefined);
    return () => status?.removeEventListener('change', onChange);
  }, []);
  return snapshot;
}
