import { useState } from 'react';
import type { Session } from '../../types';
import { pickCheckoutSession } from '../../utils/bookingSessionSelection';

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
  let found: Session | null | undefined = null;
  if (!picked) found = pickCheckoutSession(open, params);
  else if (held) found = open.find((s) => s.id === held.id);

  if (sessions && (!picked || (found && found !== held))) {
    setState({ key, session: found ?? null });
  }

  // Guests cannot read a cancelled Session, so one that is gone was cancelled
  return found ?? (held ? { ...held, status: 'cancelled' } : null);
}
