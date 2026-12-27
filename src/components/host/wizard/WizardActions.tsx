import type { RefObject } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Clock, Loader2 } from 'lucide-react';
import { useOnline } from '../../../hooks/useConnectivity';
import { OfflineReason } from '../../OfflineReason';
import type { StudioVerificationStatus } from '../../../../shared/types';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import { hostErrorText } from '../../../i18n/hostText';

export type WizardPrimaryVariant = 'continue' | 'preview' | 'publish' | 'save';

export interface WizardActionsProps {
  showBack?: boolean;
  backLabel?: string;
  onBack?: () => void;
  primaryVariant?: WizardPrimaryVariant;
  primaryLabel?: string;
  primaryDisabled?: boolean;
  primaryButtonRef?: RefObject<HTMLButtonElement | null>;
  onPrimary: () => void | Promise<void>;
  onSaveDraft?: () => void | Promise<void>;
  paidPublishBlocked?: boolean;
  studioVerificationStatus?: StudioVerificationStatus;
  submitError?: string | null;
  errorCount?: number;
  isSubmitting?: boolean;
  isUploading?: boolean;
}

export function WizardActions({
  showBack = false,
  backLabel,
  onBack,
  primaryVariant = 'continue',
  primaryLabel,
  primaryDisabled = false,
  primaryButtonRef,
  onPrimary,
  onSaveDraft,
  paidPublishBlocked = false,
  studioVerificationStatus = 'unverified',
  submitError = null,
  errorCount = 0,
  isSubmitting = false,
  isUploading = false,
}: WizardActionsProps) {
  const { t } = useHostListingTranslation();
  const offline = !useOnline();
  const isTerminalSubmit =
    primaryVariant === 'publish' || primaryVariant === 'save';
  const primaryBlocked =
    primaryDisabled ||
    isSubmitting ||
    isUploading ||
    (isTerminalSubmit && (offline || paidPublishBlocked));

  const resolvedPrimaryLabel =
    primaryLabel ??
    (primaryVariant === 'preview'
      ? t('wizard.actions.preview')
      : primaryVariant === 'publish'
        ? isSubmitting
          ? t('wizard.actions.publishing')
          : t('wizard.actions.publish')
        : primaryVariant === 'save'
          ? isSubmitting
            ? t('wizard.actions.saving')
            : t('wizard.actions.saveChanges')
          : t('wizard.actions.continue'));

  return (
    <footer className="shrink-0 border-t border-border bg-background/95 px-6 pt-3 pb-5 backdrop-blur-xs">
      {paidPublishBlocked && (
        <div className="mb-2.5 flex items-start gap-2 rounded-2xl border border-amber-300/80 bg-amber-50 px-3 py-2 text-[11px] font-semibold leading-snug text-amber-950">
          <Clock size={14} className="mt-0.5 shrink-0 text-amber-700" />
          <span>
            {studioVerificationStatus === 'pending'
              ? t('footer.blockedPending')
              : studioVerificationStatus === 'rejected'
                ? t('footer.blockedRejected')
                : t('footer.blockedUnverified')}{' '}
            <Link
              to="/host/verify"
              className="font-bold underline underline-offset-2 hover:opacity-80"
            >
              {studioVerificationStatus === 'pending'
                ? t('footer.viewStatus')
                : t('footer.verifyStudio')}
            </Link>
          </span>
        </div>
      )}

      {submitError && (
        <div
          role="alert"
          className="mb-2.5 flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-[12px] font-semibold text-destructive"
        >
          <AlertCircle size={15} className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p>{hostErrorText(submitError, t('form.saveFailed'))}</p>
            {/\/host\/verify|Host Verification/i.test(submitError) && (
              <Link
                to="/host/verify"
                className="mt-1 inline-flex items-center font-bold text-ink underline underline-offset-2 hover:opacity-80"
              >
                {t('footer.goToVerification')}
              </Link>
            )}
          </div>
        </div>
      )}

      {errorCount > 0 && (
        <p className="mb-2.5 text-center text-[12px] font-semibold text-destructive">
          {t('footer.fixFields', { count: errorCount })}
        </p>
      )}

      {offline && isTerminalSubmit && (
        <OfflineReason action="save or publish" className="mb-2.5" />
      )}

      {isUploading && (
        <p
          role="status"
          className="mb-2.5 flex items-center justify-center gap-1.5 text-center text-[12px] font-semibold text-muted-foreground"
        >
          <Loader2
            size={13}
            className="shrink-0 animate-spin"
            aria-hidden="true"
          />
          {t('footer.waitUpload')}
        </p>
      )}

      <div className="flex items-center gap-2.5">
        {showBack && onBack && (
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onBack}
            className="inline-flex h-12 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-muted-foreground/60 bg-background px-4 text-[15px] font-semibold text-foreground transition hover:bg-secondary active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45"
          >
            {backLabel ?? t('wizard.actions.back')}
          </button>
        )}

        {paidPublishBlocked && primaryVariant === 'publish' && onSaveDraft ? (
          <button
            type="button"
            disabled={isSubmitting || isUploading || offline}
            onClick={() => void onSaveDraft()}
            className="inline-flex h-12 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-full bg-ink px-4 text-[15px] font-bold text-ink-foreground shadow-xs transition hover:opacity-95 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45"
          >
            {isSubmitting
              ? t('wizard.actions.saving')
              : t('wizard.actions.saveDraft')}
          </button>
        ) : (
          <button
            ref={primaryButtonRef}
            type="button"
            disabled={primaryBlocked}
            title={
              paidPublishBlocked && isTerminalSubmit
                ? t('footer.approvalRequired')
                : undefined
            }
            onClick={() => void onPrimary()}
            className="inline-flex h-12 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-full bg-brand px-4 text-[15px] font-bold text-brand-foreground shadow-xs transition hover:brightness-[0.98] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45"
          >
            {resolvedPrimaryLabel}
          </button>
        )}
      </div>
    </footer>
  );
}
