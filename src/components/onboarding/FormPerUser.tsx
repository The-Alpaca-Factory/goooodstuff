import { useCallback, useState, type ComponentType } from 'react';
import { useLocation } from 'react-router-dom';
import { readStoredAuthUserId } from '../../lib/storedAuthUser';
import { useAuthSession } from '../../store/auth';
import {
  readOnboardingDraft,
  type OnboardingDraft,
} from '../../utils/onboardingDraft';

export interface OnboardingFormProps {
  draft: OnboardingDraft | null;
  // The User the typed text belongs to, also while their session cannot refresh
  ownerId: string | null;
  // For a sign-out that the form itself runs before it leaves the page
  holdThroughSignOut: (hold: boolean) => void;
}

// Starts the form again when its User changes or signs out; a visitor who signs in keeps it
export function FormPerUser({
  form: Form,
}: {
  form: ComponentType<OnboardingFormProps>;
}) {
  const { user } = useAuthSession();
  // No User with a saved session means not read yet, or no connection: not a sign-out
  const userId = user?.id ?? readStoredAuthUserId();
  const draft = readOnboardingDraft(useLocation().state);
  const [owner, setOwner] = useState(() => ({
    id: draft?.userId ?? userId,
    key: 0,
    held: false,
  }));
  const holdThroughSignOut = useCallback(
    (held: boolean) => setOwner((prev) => ({ ...prev, held })),
    [],
  );

  // Another User ends the hold; only the signed-out state is held
  if (owner.id !== userId && !(owner.held && !userId)) {
    setOwner({
      id: userId,
      key: owner.id === null ? owner.key : owner.key + 1,
      held: false,
    });
  }

  return (
    <Form
      key={owner.key}
      // After a reset, the history state still holds what the earlier User typed
      draft={owner.key === 0 ? draft : null}
      ownerId={owner.id}
      holdThroughSignOut={holdThroughSignOut}
    />
  );
}
