import type { RefObject } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Loader2,
} from 'lucide-react';
import { useOnline } from '../../hooks/useConnectivity';
import { OfflineReason } from '../OfflineReason';
import type {
  ListingStatus,
  StudioVerificationStatus,
} from '../../../shared/types';
import type { WizardStep } from '../../utils/listingForm';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';
import { hostErrorText } from '../../i18n/hostText';

interface ListingFormFooterProps {
  activeStep: WizardStep;
  onStepChange: (step: WizardStep) => void;
  paidPublishBlocked: boolean;
  studioVerificationStatus: StudioVerificationStatus;
  submitError: string | null;
  errorCount: number;
  isEditMode: boolean;
  listingStatus: ListingStatus | undefined;
  isSubmitting: boolean;
  isUploading: boolean;
  saveChangesRef: RefObject<HTMLButtonElement | null>;
  onSubmit: (targetStatus: ListingStatus) => void | Promise<void>;
}

const FOOTER_BTN_BASE =
  'inline-flex min-h-14 items-center justify-center gap-1.5 rounded-3xl font-bold uppercase whitespace-nowrap cursor-pointer select-none transition active:scale-[0.975] disabled:pointer-events-none disabled:opacity-45';

export function ListingFormFooter({
  activeStep,
  onStepChange,
  paidPublishBlocked,
  studioVerificationStatus,
  submitError,
  errorCount,
  isEditMode,
  listingStatus,
  isSubmitting,
  isUploading,
  saveChangesRef,
  onSubmit,
}: ListingFormFooterProps) {
  const { t } = useHostListingTranslation();
  const offline = !useOnline();
  const isPublished = isEditMode && listingStatus === 'published';
  const saveBlocked = isSubmitting || isUploading || offline;

  return (
    <footer className="shrink-0 border-t border-border bg-background/95 px-5 pb-5 pt-3 backdrop-blur-xs">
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

      {offline && <OfflineReason action="save or publish" className="mb-2.5" />}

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

      <div className="flex items-center gap-1.5">
        {activeStep > 1 && (
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => onStepChange((activeStep - 1) as WizardStep)}
            aria-label={t('footer.previous')}
            className="flex h-14 w-11 shrink-0 items-center justify-center rounded-3xl border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95 disabled:opacity-45"
          >
            <ArrowLeft size={18} />
          </button>
        )}

        {isPublished ? (
          <>
            <button
              ref={saveChangesRef}
              type="button"
              disabled={saveBlocked || paidPublishBlocked}
              title={
                paidPublishBlocked ? t('footer.approvalRequired') : undefined
              }
              onClick={() => void onSubmit('published')}
              className={`${FOOTER_BTN_BASE} min-w-0 flex-1 bg-brand px-3.5 text-[12px] tracking-[0.04em] text-brand-foreground shadow-sm hover:brightness-[0.98]`}
            >
              {isSubmitting ? t('footer.saving') : t('footer.saveChanges')}
            </button>

            {activeStep < 3 && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => onStepChange((activeStep + 1) as WizardStep)}
                className={`${FOOTER_BTN_BASE} shrink-0 border border-border bg-card px-3.5 text-[12px] tracking-[0.04em] text-foreground hover:bg-secondary`}
              >
                <span>{t('footer.next')}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            )}
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={saveBlocked}
              onClick={() => void onSubmit('paused')}
              className={`${FOOTER_BTN_BASE} shrink-0 border border-border bg-card px-3 text-[11px] tracking-[0.03em] text-foreground hover:bg-secondary`}
            >
              {isSubmitting ? t('footer.saving') : t('footer.saveDraft')}
            </button>

            {activeStep < 3 ? (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => onStepChange((activeStep + 1) as WizardStep)}
                className={`${FOOTER_BTN_BASE} min-w-0 flex-1 bg-[var(--ink)] px-3.5 text-[12px] tracking-[0.04em] text-[var(--ink-foreground)] shadow-sm hover:opacity-95`}
              >
                <span>{t('footer.next')}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                disabled={saveBlocked || paidPublishBlocked}
                title={
                  paidPublishBlocked ? t('footer.approvalRequired') : undefined
                }
                onClick={() => void onSubmit('published')}
                className={`${FOOTER_BTN_BASE} min-w-0 flex-1 bg-brand px-3 text-[11.5px] tracking-[0.03em] text-brand-foreground shadow-sm hover:brightness-[0.98]`}
              >
                {isSubmitting ? t('footer.publishing') : t('footer.publish')}
              </button>
            )}
          </>
        )}
      </div>
    </footer>
  );
}
