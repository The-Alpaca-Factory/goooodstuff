import { useState } from 'react';
import type { Session } from '../../../shared/types';
import { pickCheckoutSession } from '../../utils/bookingSessionSelection';

// The same Session in a later read. Guests cannot read a cancelled one, so one that is gone was cancelled
export function findHeldSession(
  held: Session,
  sessions: Session[] | null | undefined,
): Session {
  const found = (sessions ?? []).find(
    (s) => s.id === held.id && s.status !== 'cancelled',
  );
  return found ?? { ...held, status: 'cancelled' };
}

// The Guest may have paid for this Session, so a later Listing read must never swap in another one
export function useHeldSession(
  // Undefined until the Listing has loaded
  sessions: Session[] | null | undefined,
  params: URLSearchParams,
): Session | null {
  const key = ['sessionId', 'date', 'time']
    .map((name) => params.get(name))
    .join('|');
  // A null Session is held too: one that appears later is never picked for the Guest
  const [state, setState] = useState<{
    key: string;
    session: Session | null;
  } | null>(null);
  const picked = state?.key === key;
  const held = picked ? state.session : null;
  const open = (sessions ?? []).filter((s) => s.status !== 'cancelled');
  const wanted = params.get('sessionId');
  let found: Session | null | undefined = null;
  if (held) found = open.find((s) => s.id === held.id);
  // A Session named in the URL is never replaced by another one, also when it is not there
  else if (wanted) found = open.find((s) => s.id === wanted);
  else if (!picked) found = pickCheckoutSession(open, params);

  if (sessions && (!picked || (found && found !== held))) {
    setState({ key, session: found ?? null });
  }

  return found ?? (held ? findHeldSession(held, sessions) : null);
}
