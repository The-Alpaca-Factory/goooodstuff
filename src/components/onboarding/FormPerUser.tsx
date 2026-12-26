import { useCallback, useState, type ComponentType } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAccountTranslation } from '../../i18n/useAccountTranslation';
import { useAuthSession } from '../../store/auth';
import {
  readOnboardingDraft,
  type OnboardingDraft,
} from '../../utils/onboardingDraft';
import { LoadingScreen } from '../LoadingScreen';
import { OnboardingHeader } from './OnboardingHeader';

export interface OnboardingFormProps {
  draft: OnboardingDraft | null;
  // The User the typed text belongs to, also while their saved session is offline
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
  const { t } = useAccountTranslation();
  const navigate = useNavigate();
  const { authLoading, user, offlineUserId } = useAuthSession();
  // A saved session that cannot refresh yet is not a sign-out
  const userId = user?.id ?? offlineUserId ?? null;
  const draft = readOnboardingDraft(useLocation().state);
  const restoring = authLoading && !userId;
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
  if (!restoring && owner.id !== userId && !(owner.held && !userId)) {
    setOwner({
      id: userId,
      key: owner.id === null ? owner.key : owner.key + 1,
      held: false,
    });
  }

  // Whose draft it is shows only after the saved session is back
  if (restoring && draft?.userId) {
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-background">
        <OnboardingHeader
          onBack={() => navigate('/discover', { replace: true })}
          backLabel={t('back.discover')}
        />
        <LoadingScreen message={t('common:loading')} />
      </div>
    );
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
