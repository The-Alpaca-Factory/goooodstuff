import { useOnline } from '../../hooks/useConnectivity';
import { OfflineReason } from '../OfflineReason';
import { Loader2 } from 'lucide-react';
import { GoogleLogo } from './GoogleLogo';
import { useAccountTranslation } from '../../i18n/useAccountTranslation';

interface LoginGoogleButtonProps {
  loading: boolean;
  label?: string;
  onClick: () => void;
}

export function LoginGoogleButton({
  loading,
  label,
  onClick,
}: LoginGoogleButtonProps) {
  const { t } = useAccountTranslation();
  const offline = !useOnline();
  return (
    <>
      <button
        type="button"
        disabled={loading || offline}
        onClick={onClick}
        className="flex h-14 w-full cursor-pointer items-center justify-center gap-2.5 rounded-[24px] border-[1.5px] border-muted-foreground/55 bg-card px-4 text-[14px] font-bold tracking-[0.06em] text-foreground transition hover:border-[var(--ink)]/55 hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/20 active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? (
          <Loader2 size={18} className="animate-spin" aria-hidden="true" />
        ) : (
          <GoogleLogo />
        )}
        <span>
          {loading ? t('login.redirecting') : (label ?? t('login.google'))}
        </span>
      </button>
      {offline && <OfflineReason action="sign in" />}
    </>
  );
}
