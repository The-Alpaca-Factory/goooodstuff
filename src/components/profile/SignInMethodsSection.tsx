import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Check, Loader2, Mail } from 'lucide-react';
import type { OAuthLoginMethod } from '../../checkout/checkout';
import { useAuthFormState } from '../../hooks/useAuthFormState';
import { useOnline } from '../../hooks/useConnectivity';
import { useSignInIdentities } from '../../hooks/useSignInIdentities';
import { useSignInProviders } from '../../hooks/useSignInProviders';
import { useAuthMessage } from '../../i18n/useAuthMessage';
import { useProfileTranslation } from '../../i18n/useProfileTranslation';
import { isInAppBrowser } from '../../pwa/installPlatform';
import { useAccount, useAuthSession } from '../../store/auth';
import { useAuthActions } from '../../store/useAuthActions';
import { authMessageKey } from '../../utils/authMessageKey';
import {
  buildReturnUrl,
  parseOAuthCallbackError,
} from '../../utils/oauthCallback';
import {
  clearPendingConnect,
  markPendingConnect,
  readPendingConnect,
} from '../../utils/pendingConnect';
import { FacebookLogo } from '../auth/FacebookLogo';
import { GoogleLogo } from '../auth/GoogleLogo';
import { InAppBrowserNote } from '../auth/InAppBrowserNote';
import { LineLogo } from '../auth/LineLogo';
import { OfflineReason } from '../OfflineReason';

const PROVIDERS: Record<
  OAuthLoginMethod,
  { name: string; identity: string; icon: ReactNode }
> = {
  line: {
    name: 'LINE',
    identity: 'custom:line',
    icon: (
      <span className="flex size-7 items-center justify-center rounded-lg bg-[var(--line)]">
        <LineLogo className="size-7" />
      </span>
    ),
  },
  google: { name: 'Google', identity: 'google', icon: <GoogleLogo /> },
  facebook: { name: 'Facebook', identity: 'facebook', icon: <FacebookLogo /> },
};

interface SignInMethodsSectionProps {
  showToast: (message: string) => void;
}

export function SignInMethodsSection({ showToast }: SignInMethodsSectionProps) {
  const { user } = useAuthSession();
  const providers = useSignInProviders();
  // Google alone is no choice to offer: the section waits for LINE or Facebook
  if (!user || !providers?.some((p) => p !== 'google')) return null;
  return (
    <SignInMethods
      // Keyed: an error and a busy button must not pass to another User
      key={user.id}
      userId={user.id}
      sessionEmail={user.email}
      providers={providers}
      showToast={showToast}
    />
  );
}

interface SignInMethodsProps extends SignInMethodsSectionProps {
  userId: string;
  sessionEmail: string | undefined;
  providers: OAuthLoginMethod[];
}

function SignInMethods({
  userId,
  sessionEmail,
  providers,
  showToast,
}: SignInMethodsProps) {
  const { t } = useProfileTranslation();
  const authMessage = useAuthMessage();
  const location = useLocation();
  const navigate = useNavigate();
  const online = useOnline();
  const { dbProfile } = useAccount();
  const { connectProvider } = useAuthActions();
  const identities = useSignInIdentities(userId);
  const [pending] = useState(() => readPendingConnect());
  // Anyone can write a link with an error in it: show one only to the User who started a connect here
  const [callbackError] = useState(() =>
    pending?.userId === userId
      ? parseOAuthCallbackError(location.search, location.hash)
      : null,
  );
  const { oauthError, setOauthError, loadingProvider, setLoadingProvider } =
    useAuthFormState(callbackError);
  const reported = useRef(false);
  const section = useRef<HTMLElement>(null);
  const inApp = isInAppBrowser(navigator.userAgent);

  // The error leaves the URL, so a reload does not repeat it
  useEffect(() => {
    if (!parseOAuthCallbackError(location.search, location.hash)) return;
    clearPendingConnect();
    const url = new URL(
      buildReturnUrl(`${window.location.origin}${location.search}`),
    );
    navigate(
      { pathname: location.pathname, search: url.search },
      { replace: true, state: location.state },
    );
  }, [location, navigate]);

  useEffect(() => {
    if (callbackError) section.current?.scrollIntoView({ block: 'center' });
  }, [callbackError]);

  const { data, isFetchedAfterMount, isFetching } = identities;
  useEffect(() => {
    if (reported.current || !data || !isFetchedAfterMount || isFetching) return;
    reported.current = true;
    clearPendingConnect();
    if (pending?.userId !== userId) return;
    const { name, identity } = PROVIDERS[pending.provider];
    if (data.providers.includes(identity)) {
      showToast(t('signInMethods.connectedToast', { name }));
    }
  }, [data, isFetchedAfterMount, isFetching, pending, userId, showToast, t]);

  const connect = async (provider: OAuthLoginMethod) => {
    setOauthError(null);
    setLoadingProvider(provider);
    markPendingConnect({ userId, provider });
    // On success the page leaves for the provider, so the button stays busy
    const { error } = await connectProvider(provider, userId).catch(() => ({
      error: 'Could not complete sign-in. Please try again.',
    }));
    if (error) {
      clearPendingConnect();
      setLoadingProvider(null);
      setOauthError(error);
    }
  };

  // The input of the Add your email card above
  const goToAddEmail = () => {
    const input = document.querySelector<HTMLInputElement>(
      '[aria-labelledby="add-email-title"] input',
    );
    input?.scrollIntoView({ block: 'center' });
    input?.focus({ preventScroll: true });
  };

  const errorText = (message: string) => {
    const { key } = authMessageKey(message);
    if (key === 'errors.signInCancelled') return t('signInMethods.cancelled');
    // A pattern text holds words of the message, which can come from the URL
    if (
      key === 'errors.signInFailed' ||
      key === 'common:errors.generic' ||
      key.startsWith('errorPatterns.')
    ) {
      return t('signInMethods.failed');
    }
    return authMessage(message);
  };

  const emailAddress = data?.email ?? sessionEmail ?? dbProfile?.email;

  const connectButton = (name: string, onClick: () => void, busy = false) => (
    <button
      type="button"
      aria-label={busy ? undefined : t('signInMethods.connectLabel', { name })}
      disabled={!online || loadingProvider !== null}
      onClick={onClick}
      className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-[12.5px] font-bold text-foreground transition hover:bg-secondary active:scale-95 disabled:pointer-events-none disabled:opacity-60"
    >
      {busy && (
        <Loader2 size={13} className="animate-spin" aria-hidden="true" />
      )}
      {t(busy ? 'signInMethods.connecting' : 'signInMethods.connect')}
    </button>
  );

  const connected = (
    <span className="flex shrink-0 items-center gap-1 text-[12.5px] font-bold text-foreground">
      <Check size={14} strokeWidth={2.5} aria-hidden="true" />
      {t('signInMethods.connected')}
    </span>
  );

  const row = (
    id: OAuthLoginMethod | 'email',
    icon: ReactNode,
    name: string,
    status: ReactNode,
    detail?: ReactNode,
  ) => (
    <li key={id} data-testid={`sign-in-method-${id}`} className="py-3">
      <div className="flex min-h-9 items-center gap-3">
        <span className="flex size-7 shrink-0 items-center justify-center">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-bold text-foreground">
            {name}
          </span>
          {id === 'email' && emailAddress && (
            <span className="block break-all text-[12px] text-muted-foreground">
              {emailAddress}
            </span>
          )}
        </span>
        {status}
      </div>
      {detail}
    </li>
  );

  const providerRow = (provider: OAuthLoginMethod) => {
    const { name, identity, icon } = PROVIDERS[provider];
    if (data?.providers.includes(identity)) {
      return row(provider, icon, name, connected);
    }
    // Google refuses inside these browsers, as on the log in page
    if (provider === 'google' && inApp) {
      return row(
        provider,
        icon,
        name,
        null,
        <div className="mt-2">
          <InAppBrowserNote />
        </div>,
      );
    }
    const busy = loadingProvider === provider;
    return row(
      provider,
      icon,
      name,
      connectButton(name, () => void connect(provider), busy),
    );
  };

  const emailStatus = () => {
    if (data?.emailConfirmed) return connected;
    // Only an unconfirmed address, or one only the profile holds: there is nothing to connect
    if (emailAddress) {
      return (
        <span className="shrink-0 text-[12.5px] font-medium text-muted-foreground">
          {t('signInMethods.notConnected')}
        </span>
      );
    }
    return connectButton(t('signInMethods.email'), goToAddEmail);
  };

  return (
    <section ref={section} aria-labelledby="sign-in-methods-title">
      <h3
        id="sign-in-methods-title"
        className="text-[15px] font-bold text-foreground"
      >
        {t('signInMethods.title')}
      </h3>

      {oauthError && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/8 px-3.5 py-2.5 text-[12.5px] font-medium leading-snug text-destructive"
        >
          <AlertCircle
            size={15}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />
          <span>{errorText(oauthError)}</span>
        </div>
      )}

      <div className="mt-3 rounded-3xl border border-border bg-card px-4">
        {data ? (
          <ul className="divide-y divide-border">
            {providers.map(providerRow)}
            {row(
              'email',
              <Mail size={18} aria-hidden="true" />,
              t('signInMethods.email'),
              emailStatus(),
            )}
          </ul>
        ) : !online ? (
          <p className="py-4 text-[13px] text-muted-foreground">
            {t('signInMethods.offline')}
          </p>
        ) : identities.isError && !isFetching ? (
          <div role="alert" className="flex items-center gap-3 py-3">
            <p className="flex-1 text-[13px] text-foreground">
              {t('signInMethods.loadFailed')}
            </p>
            <button
              type="button"
              onClick={identities.retry}
              className="min-h-9 shrink-0 rounded-full border border-border px-4 text-[12.5px] font-bold text-foreground transition hover:bg-secondary active:scale-95"
            >
              {t('common:retry')}
            </button>
          </div>
        ) : (
          <p
            role="status"
            className="flex items-center gap-2 py-4 text-[13px] text-muted-foreground"
          >
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            {t('signInMethods.loading')}
          </p>
        )}
      </div>
      {!online && data && <OfflineReason action="connect a sign-in method" />}
    </section>
  );
}
