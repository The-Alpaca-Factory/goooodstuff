import { useLanguage } from '../../i18n/useLanguage';
import { Link } from 'react-router-dom';
import { Loader2, Upload } from 'lucide-react';
import { formatPrice } from '../../../shared/utils/format';
import { useOnline } from '../../hooks/useConnectivity';
import { OfflineReason } from '../OfflineReason';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';

interface PayFooterProps {
  totalPrice: number;
  requiresSignIn: boolean;
  loginRedirectUrl: string;
  onSignIn: () => void;
  canSubmit: boolean;
  isSubmitting: boolean;
}

export function PayFooter({
  totalPrice,
  requiresSignIn,
  loginRedirectUrl,
  onSignIn,
  canSubmit,
  isSubmitting,
}: PayFooterProps) {
  const language = useLanguage();
  const { t } = useBookingTranslation();
  const offline = !useOnline();
  return (
    <div className="shrink-0 border-t border-border bg-background/95 px-5 pb-4 pt-3 backdrop-blur-md">
      <div className="mb-2.5 flex items-center justify-between">
        <span className="text-[15px] font-bold text-foreground">
          {t('common.total')}
        </span>
        <span className="text-[18px] font-bold tabular-nums text-foreground">
          {formatPrice(totalPrice, language)}
        </span>
      </div>

      {requiresSignIn ? (
        <Link
          to={loginRedirectUrl}
          onClick={(event) => {
            event.preventDefault();
            onSignIn();
          }}
          aria-disabled={offline}
          className={`gs-btn w-full bg-brand px-4 text-brand-foreground shadow-sm hover:brightness-[0.98] ${offline ? 'pointer-events-none opacity-45' : ''}`}
        >
          {t('pay.signInToSubmit')}
        </Link>
      ) : (
        <button
          type="submit"
          disabled={!canSubmit || offline}
          className="gs-btn w-full bg-brand px-4 text-brand-foreground shadow-sm hover:brightness-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
        >
          {isSubmitting ? (
            <>
              <Loader2
                size={18}
                className="shrink-0 animate-spin"
                aria-hidden="true"
              />
              <span className="text-[13px] tracking-[0.06em]">
                {t('pay.uploading')}
              </span>
            </>
          ) : (
            <>
              <Upload size={16} className="shrink-0" aria-hidden="true" />
              <span>
                {t('pay.submit', {
                  amount: formatPrice(totalPrice, language),
                })}
              </span>
            </>
          )}
        </button>
      )}
      {offline && (
        <OfflineReason
          action={requiresSignIn ? 'sign in' : 'send your Transfer Slip'}
        />
      )}
    </div>
  );
}
