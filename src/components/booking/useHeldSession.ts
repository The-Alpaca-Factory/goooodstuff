import { useState } from 'react';
import type { Session } from '../../types';
import { pickCheckoutSession } from '../../utils/bookingSessionSelection';

// The Guest may have paid for this Session, so a later Listing read must never swap in another one
export function useHeldSession(
  sessions: Session[],
  params: URLSearchParams,
): Session | null {
  const key = ['sessionId', 'date', 'time']
    .map((name) => params.get(name))
    .join('|');
  const [state, setState] = useState<{ key: string; session: Session } | null>(
    null,
  );
  const held = state?.key === key ? state.session : null;
  const open = sessions.filter((s) => s.status !== 'cancelled');
  const found = held
    ? open.find((s) => s.id === held.id)
    : pickCheckoutSession(open, params);

  if (found && found !== held) setState({ key, session: found });

  // Guests cannot read a cancelled Session, so one that is gone was cancelled
  return found ?? (held ? { ...held, status: 'cancelled' } : null);
}
