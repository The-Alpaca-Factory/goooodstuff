import type { RefObject } from 'react';
import { PromptPayQrUploader } from './PromptPayQrUploader';
import { derivePriceInfo } from '../../utils/listingForm';
import type { ListingFormState } from './useListingFormState';
import type { FormErrors } from '../../utils/listingForm';
type ClearError = (...keys: Array<keyof FormErrors>) => void;

interface ListingPromptPaySectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  form: ListingFormState;
  clearError: ClearError;
  defaultStudioName: string;
}

export function ListingPromptPaySection({
  sectionRef,
  form,
  clearError,
  defaultStudioName,
}: ListingPromptPaySectionProps) {
  const { promptPayQr, setPromptPayQr, hostName, priceStr, errors } = form;
  const { isFreeListing, isPaidListing } = derivePriceInfo(priceStr);
  return (
    <section
      ref={sectionRef}
      className="space-y-3"
      aria-label="Static PromptPay Checkout QR"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="gs-title text-[24px] text-foreground">
          PromptPay checkout QR
        </h2>
        <span
          className={`text-[11px] font-semibold ${
            isPaidListing ? 'text-foreground' : 'text-emerald-700'
          }`}
        >
          {isPaidListing
            ? 'Required to publish · Optional for drafts'
            : 'Optional · Free listing'}
        </span>
      </div>

      <PromptPayQrUploader
        value={promptPayQr}
        onChange={(next) => {
          setPromptPayQr(next);
          if (next?.qrImageUrl && errors.promptPayQr) {
            clearError('promptPayQr');
          }
        }}
        accountNamePlaceholder={hostName.trim() || defaultStudioName}
        idPrefix="workshop-promptpay-qr"
        error={errors.promptPayQr}
        hintText={
          isFreeListing
            ? 'Not required for free (฿0) workshops — guests confirm immediately without a PromptPay transfer.'
            : 'Shown as a Static PromptPay QR on checkout — guests scan and transfer directly to your account.'
        }
      />
    </section>
  );
}
