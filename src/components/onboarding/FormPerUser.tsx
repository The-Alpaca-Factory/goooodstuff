import { useState, type ComponentType } from 'react';
import { useLocation } from 'react-router-dom';
import { useAccountTranslation } from '../../i18n/useAccountTranslation';
import { useAuthSession } from '../../store/auth';
import {
  readOnboardingDraft,
  type OnboardingDraft,
} from '../../utils/onboardingDraft';
import { LoadingScreen } from '../LoadingScreen';

// Starts the form again when its User changes or signs out; a visitor who signs in keeps it
export function FormPerUser({
  form: Form,
}: {
  form: ComponentType<{ draft: OnboardingDraft | null }>;
}) {
  const { t } = useAccountTranslation();
  const { authLoading, user } = useAuthSession();
  const userId = user?.id ?? null;
  const draft = readOnboardingDraft(useLocation().state);
  const restoring = authLoading && !user;
  const [owner, setOwner] = useState(() => ({
    id: draft?.userId ?? userId,
    key: 0,
  }));

  if (!restoring && owner.id !== userId) {
    setOwner({
      id: userId,
      key: owner.id === null ? owner.key : owner.key + 1,
    });
  }

  // Whose draft it is shows only after the saved session is back
  if (restoring && draft?.userId) {
    return <LoadingScreen message={t('common:loading')} />;
  }

  // After a reset, the history state still holds what the earlier User typed
  return <Form key={owner.key} draft={owner.key === 0 ? draft : null} />;
}
