import { useRef, useState } from 'react';
import { useAppStore } from '../../store/appStore';
import { setSessionMarkedFull } from '../../services/hostListingsService';
import type { Session } from '../../../shared/types';
import { useRefreshSeats } from './useRefreshSeats';
import { useHostGuestsTranslation } from '../../i18n/useHostGuestsTranslation';
import { hostErrorText } from '../../i18n/hostText';

interface SessionFullOptions {
  listingSlug: string | undefined;
  applySessionUpdate: (session: Session) => Promise<void>;
  reload: () => Promise<void>;
}

function changedKey(session: Session) {
  if (session.hostMarkedFull) return 'session.marked';
  return session.status === 'full' ? 'session.stillFull' : 'session.reopened';
}

export function useSessionFull({
  listingSlug,
  applySessionUpdate,
  reload,
}: SessionFullOptions) {
  const { showToast } = useAppStore();
  const { t } = useHostGuestsTranslation();
  const refreshSeats = useRefreshSeats(listingSlug);
  // The ref blocks a second tap that lands before React has disabled the button
  const inFlight = useRef(new Set<string>());
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());

  const toggle = async (session: Session) => {
    if (inFlight.current.has(session.id)) return;
    inFlight.current.add(session.id);
    setBusyIds(new Set(inFlight.current));

    const res = await setSessionMarkedFull(session.id, !session.hostMarkedFull);
    if (res.session) {
      refreshSeats();
      await applySessionUpdate(res.session);
      showToast(t(changedKey(res.session)));
    } else {
      showToast(
        res.error
          ? hostErrorText(res.error, t('session.updateFailed'))
          : t('session.updateFailed'),
      );
    }

    inFlight.current.delete(session.id);
    setBusyIds(new Set(inFlight.current));
    // Also after an error: it can mean the Session on screen is out of date
    void reload();
  };

  return { busyIds, toggle };
}
