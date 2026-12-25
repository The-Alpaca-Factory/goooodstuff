import { useState } from 'react';
import { X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useDiscoverTranslation } from '../../i18n/useDiscoverTranslation';
import { isAnalyticsEnabled } from '../../services/analytics';
import { useProfileSlice } from '../../store/appStore';
import { useAuthSession } from '../../store/auth';
import { isConsentPromptOpen } from '../../utils/analyticsConsent';
import {
  SIGNUP_BAR_CLOSED,
  hasSessionFlag,
  setSessionFlag,
} from '../../utils/sessionFlag';

export function SignUpBar() {
  const { t } = useDiscoverTranslation();
  const { authLoading, user, offlineUserId } = useAuthSession();
  const { analyticsConsent } = useProfileSlice();
  const [closed, setClosed] = useState(() => hasSessionFlag(SIGNUP_BAR_CLOSED));

  // The analytics question needs the same spot, so it goes first
  if (
    closed ||
    authLoading ||
    user ||
    offlineUserId ||
    isConsentPromptOpen(isAnalyticsEnabled(), analyticsConsent)
  ) {
    return null;
  }

  const close = () => {
    setSessionFlag(SIGNUP_BAR_CLOSED);
    setClosed(true);
  };

  return (
    // index.css lifts toasts above this bar by its data attribute
    <section
      data-signup-bar
      aria-label={t('signUpBar.title')}
      className="shrink-0 border-t border-border bg-card px-4 pb-4 pt-1 shadow-[0_-8px_24px_rgba(15,23,42,0.08)]"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-foreground">
          {t('signUpBar.title')}
        </p>
        <button
          type="button"
          onClick={close}
          aria-label={t('signUpBar.close')}
          className="-mr-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:text-foreground active:scale-95"
        >
          <X size={18} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
      <div className="flex gap-2.5">
        <Link
          to="/login"
          className="flex h-[46px] flex-1 items-center justify-center rounded-2xl border border-border bg-card px-2 text-sm font-bold text-foreground transition hover:bg-secondary active:scale-[0.99]"
        >
          {t('signUpBar.logIn')}
        </Link>
        <Link
          to="/onboarding"
          className="flex h-[46px] flex-1 items-center justify-center rounded-2xl bg-[var(--brand)] px-2 text-sm font-bold text-[var(--brand-foreground)] transition hover:opacity-95 active:scale-[0.99]"
        >
          {t('signUpBar.signUp')}
        </Link>
      </div>
    </section>
  );
}
