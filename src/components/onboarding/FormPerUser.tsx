import { useCallback, useState, type ComponentType } from 'react';
import { useLocation } from 'react-router-dom';
import { readSignedInStoredUserId } from '../../lib/staleAuthAnswers';
import { useAuthSession } from '../../store/auth';
import {
  readOnboardingDraft,
  type OnboardingDraft,
} from '../../utils/onboardingDraft';

export interface OnboardingFormProps {
  draft: OnboardingDraft | null;
  // Who the typed text belongs to, for the history state this form writes
  draftOwner: Pick<OnboardingDraft, 'userId' | 'unconfirmed'>;
  // For a sign-out that the form itself runs before it leaves the page
  holdThroughSignOut: (hold: boolean) => void;
  // For a sign-in answer that was dropped, because another User had signed in
  startAgain: () => void;
}

// Starts the form again when its User changes or signs out; a visitor who signs in keeps it
export function FormPerUser({
  form: Form,
}: {
  form: ComponentType<OnboardingFormProps>;
}) {
  const { user } = useAuthSession();
  // No User with a saved session means not read yet, or no connection: not a sign-out
  const userId = user?.id ?? readSignedInStoredUserId();
  const draft = readOnboardingDraft(useLocation().state);
  const [owner, setOwner] = useState(() => {
    const id = draft?.userId ?? userId;
    return {
      id,
      // Only a real User, or a draft that one wrote, owns typed text
      confirmed: draft?.userId ? !draft.unconfirmed : id === user?.id,
      key: 0,
      held: false,
    };
  });
  const holdThroughSignOut = useCallback(
    (held: boolean) => setOwner((prev) => ({ ...prev, held })),
    [],
  );

  const startAgain = useCallback(
    () => setOwner((prev) => ({ ...prev, key: prev.key + 1 })),
    [],
  );

  // Another User ends the hold; only the signed-out state is held
  if (owner.id !== userId && !(owner.held && !userId)) {
    // A saved session that never gave a User may be dead: losing it is no sign-out
    const reset = owner.id !== null && (userId !== null || owner.confirmed);
    setOwner({
      id: userId,
      confirmed: userId === user?.id,
      key: reset ? owner.key + 1 : owner.key,
      held: false,
    });
  } else if (!owner.confirmed && user && user.id === owner.id) {
    setOwner({ ...owner, confirmed: true });
  }

  return (
    <Form
      key={owner.key}
      // After a reset, the history state still holds what the earlier User typed
      draft={owner.key === 0 ? draft : null}
      draftOwner={{
        userId: owner.id ?? undefined,
        unconfirmed: owner.id && !owner.confirmed ? true : undefined,
      }}
      holdThroughSignOut={holdThroughSignOut}
      startAgain={startAgain}
    />
  );
}
