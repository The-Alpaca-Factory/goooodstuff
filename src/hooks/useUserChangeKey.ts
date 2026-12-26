import { useState } from 'react';
import { readSignedInStoredUserId } from '../lib/staleAuthAnswers';
import { useAuthSession } from '../store/auth';

// A new value after the signed-in User changes or signs out; a visitor who signs in keeps the old one
export function useUserChangeKey(): number {
  const { user } = useAuthSession();
  // No User with a saved session means not read yet, or no connection: not a sign-out
  const userId = user?.id ?? readSignedInStoredUserId();
  const [owner, setOwner] = useState(() => ({
    id: userId,
    confirmed: userId === user?.id,
    key: 0,
  }));

  if (owner.id !== userId) {
    // A saved session that never gave a User may be dead: losing it is no sign-out
    const changed = owner.id !== null && (userId !== null || owner.confirmed);
    setOwner({
      id: userId,
      confirmed: userId === user?.id,
      key: changed ? owner.key + 1 : owner.key,
    });
  } else if (!owner.confirmed && user && user.id === owner.id) {
    setOwner({ ...owner, confirmed: true });
  }

  return owner.key;
}
