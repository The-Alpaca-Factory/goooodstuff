import { useEffect, useState, type RefObject } from 'react';
import { useSelector } from '@tanstack/react-form';
import { MessageCircle, ShieldCheck } from 'lucide-react';
import type { StudioRow } from '../../../lib/supabase';
import {
  deriveWizardPricingSummary,
  getCancellationPolicyMeta,
} from '../../../utils/listingForm';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import { hostPolicyHelper, hostPolicyLabel } from '../../../i18n/hostText';
import { PromptPayQrUploader } from '../PromptPayQrUploader';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from '../useListingForm';
import type { StartUpload } from '../useUploadTracker';

export interface StepPaymentQrProps {
  form: ListingFormApi;
  studio?: StudioRow | null;
  onUploadStart?: StartUpload;
  onUploadStateChange?: (uploading: boolean) => void;
  isSaving?: boolean;
  sectionRef?: RefObject<HTMLElement | null>;
}

const noopStartUpload: StartUpload = () => () => {};

export function StepPaymentQr({
  form,
  studio,
  onUploadStart = noopStartUpload,
  onUploadStateChange,
  isSaving = false,
  sectionRef,
}: StepPaymentQrProps) {
  const { t } = useHostListingTranslation();
  const [hasQrUpload, setHasQrUpload] = useState(false);

  const values = useSelector(form.store, (state) => state.values);
  const { isPaidListing } = deriveWizardPricingSummary(values);

  useEffect(() => {
    if (!isPaidListing) clearListingErrors(form, 'promptPayQr');
  }, [form, isPaidListing]);

  const startQrUpload: StartUpload = () => {
    const finish = onUploadStart();
    if (!finish) return null;
    setHasQrUpload(true);
    onUploadStateChange?.(true);
    return () => {
      finish();
      onUploadStateChange?.(false);
    };
  };

  const hostName = values.hostName?.trim() || studio?.name?.trim() || undefined;

  return (
    <section ref={sectionRef} className="space-y-5">
      <div className="rounded-xl bg-secondary px-3.5 py-3">
        <h2 className="gs-title text-[24px] text-foreground">
          {t('wizard.payment.title')}
        </h2>
        <p className="mt-1 text-[12px] leading-snug text-muted-foreground">
          {t('wizard.payment.subtitle')}
        </p>
      </div>

      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
            {t('payment.checkout')}
          </span>
          {isPaidListing && (
            <span className="text-[11px] font-semibold text-foreground">
              {t('requiredToPublish')}
            </span>
          )}
        </div>

        {/* Keep QR uploader mounted while an upload is in flight so it finishes cleanly */}
        {(isPaidListing || hasQrUpload) && (
          <div hidden={!isPaidListing}>
            <form.Field name="promptPayQr">
              {(field) => (
                <PromptPayQrUploader
                  value={field.state.value}
                  onChange={(next) => {
                    field.setValue(next, { dontValidate: true });
                    if (next?.qrImageUrl) {
                      clearListingErrors(form, 'promptPayQr');
                    }
                  }}
                  onUploadStart={startQrUpload}
                  isSaving={isSaving}
                  accountNamePlaceholder={hostName}
                  idPrefix="workshop-promptpay-qr"
                  error={fieldError(field.state.meta.errors)}
                  hintText={t('payment.qrHint')}
                />
              )}
            </form.Field>
          </div>
        )}

        {!isPaidListing && (
          <div className="flex items-start gap-2.5 rounded-xl border border-success/40 bg-success/10 p-3.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-success/20 text-success-foreground">
              <ShieldCheck size={16} aria-hidden="true" />
            </div>
            <div>
              <p className="text-[13px] font-bold text-foreground">
                {t('price.freeAuto')}
              </p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
                {t('payment.freeBody')}
              </p>
            </div>
          </div>
        )}
      </div>

      <form.Field name="cancellationPolicy">
        {(field) => {
          const activePolicy = field.state.value;
          const activePolicyMeta = getCancellationPolicyMeta(activePolicy);
          const isLegacyPolicy = activePolicy !== 'non_refundable';

          return (
            <div className="space-y-2">
              <span className="block text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                {t('wizard.preview.policyTitle')}
              </span>

              {isLegacyPolicy ? (
                <div className="space-y-2 rounded-xl border border-border bg-secondary/40 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[13px] font-bold text-foreground">
                        {hostPolicyLabel(activePolicyMeta.value)}
                      </p>
                      <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
                        {hostPolicyHelper(activePolicyMeta.value)}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[10.5px] font-bold text-muted-foreground">
                      {t('payment.legacy')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      field.setValue('non_refundable', {
                        dontValidate: true,
                      })
                    }
                    className="cursor-pointer rounded-full border border-border bg-card px-3 py-1 text-[11.5px] font-bold text-foreground transition hover:bg-secondary"
                  >
                    {t('payment.switchNonRefundable')}
                  </button>
                </div>
              ) : (
                <div className="flex items-start gap-2.5 rounded-xl border border-border bg-secondary/40 p-3.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-card text-foreground">
                    <MessageCircle size={16} aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-[13px] font-bold text-foreground">
                      {t('payment.nonRefundable')}
                    </p>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
                      {t('payment.nonRefundableBody')}
                    </p>
                  </div>
                </div>
              )}
            </div>
          );
        }}
      </form.Field>
    </section>
  );
}
