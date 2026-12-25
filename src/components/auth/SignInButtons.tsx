import { AlertCircle, Loader2 } from 'lucide-react';
import type { OAuthLoginMethod } from '../../checkout/checkout';
import { useOnline } from '../../hooks/useConnectivity';
import { useAccountTranslation } from '../../i18n/useAccountTranslation';
import { useAuthMessage } from '../../i18n/useAuthMessage';
import { isInAppBrowser } from '../../pwa/installPlatform';
import { OfflineReason } from '../OfflineReason';
import { FacebookLogo } from './FacebookLogo';
import { GoogleLogo } from './GoogleLogo';
import { InAppBrowserNote } from './InAppBrowserNote';
import { LineLogo } from './LineLogo';

const PROVIDER_NAMES: Record<OAuthLoginMethod, string> = {
  line: 'LINE',
  google: 'Google',
  facebook: 'Facebook',
};

const BASE =
  'group flex h-14 w-full cursor-pointer items-center justify-center rounded-[24px] px-4 text-[14px] font-bold tracking-[0.06em] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/20 enabled:active:scale-[0.985] disabled:cursor-not-allowed';
const WHITE =
  'gap-2.5 border-[1.5px] border-muted-foreground/55 bg-card text-foreground enabled:hover:border-[var(--ink)]/55 enabled:hover:bg-secondary/40 disabled:opacity-60';
const LINE =
  'gap-1 bg-[var(--line)] text-[var(--line-foreground)] enabled:hover:bg-[color-mix(in_srgb,var(--line),black_10%)] enabled:active:bg-[color-mix(in_srgb,var(--line),black_30%)]';
// LINE allows no faded green, so its rules give the disabled button its own colours
const LINE_DISABLED =
  'gap-1 border border-[color-mix(in_srgb,var(--line-disabled-border)_60%,transparent)] bg-card text-[color-mix(in_srgb,var(--line-disabled-ink)_20%,transparent)]';

interface SignInButtonsProps {
  providers: OAuthLoginMethod[];
  loadingProvider: OAuthLoginMethod | null;
  googleLabel: string;
  error: string | null;
  onSelect: (provider: OAuthLoginMethod) => void;
}

export function SignInButtons({
  providers,
  loadingProvider,
  googleLabel,
  error,
  onSelect,
}: SignInButtonsProps) {
  const { t } = useAccountTranslation();
  const authMessage = useAuthMessage();
  const offline = !useOnline();
  const inApp = isInAppBrowser(navigator.userAgent);
  const disabled = offline || loadingProvider !== null;
  const labels: Record<OAuthLoginMethod, string> = {
    line: t('providers.line'),
    google: googleLabel,
    facebook: t('providers.facebook'),
  };

  return (
    <div>
      <div className="flex flex-col gap-3">
        {providers.map((provider) => {
          if (provider === 'google' && inApp) {
            return <InAppBrowserNote key={provider} />;
          }
          const loading = loadingProvider === provider;
          const greyed = disabled && !loading;
          const style =
            provider === 'line' ? (greyed ? LINE_DISABLED : LINE) : WHITE;
          return (
            <button
              key={provider}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(provider)}
              className={`${BASE} ${style}`}
            >
              {loading ? (
                <Loader2
                  size={18}
                  className="mr-1.5 animate-spin"
                  aria-hidden="true"
                />
              ) : provider === 'line' ? (
                <LineLogo className={greyed ? 'opacity-20 brightness-0' : ''} />
              ) : provider === 'google' ? (
                <GoogleLogo />
              ) : (
                <FacebookLogo />
              )}
              <span>
                {loading
                  ? t('login.redirecting', {
                      provider: PROVIDER_NAMES[provider],
                    })
                  : labels[provider]}
              </span>
            </button>
          );
        })}
      </div>
      {offline && <OfflineReason action="sign in" />}
      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/8 px-3.5 py-2.5 text-[12.5px] font-medium leading-snug text-destructive"
        >
          <AlertCircle
            size={15}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />
          <span>{authMessage(error)}</span>
        </div>
      )}
    </div>
  );
}
