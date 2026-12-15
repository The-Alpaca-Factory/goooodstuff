import type { RefObject } from 'react';
import { useSelector } from '@tanstack/react-form';
import { PromptPayQrUploader } from './PromptPayQrUploader';
import { derivePriceInfo } from '../../utils/listingForm';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from './useListingForm';

interface ListingPromptPaySectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  form: ListingFormApi;
  defaultStudioName: string;
}

export function ListingPromptPaySection({
  sectionRef,
  form,
  defaultStudioName,
}: ListingPromptPaySectionProps) {
  const hostName = useSelector(form.store, (state) => state.values.hostName);
  const priceStr = useSelector(form.store, (state) => state.values.priceStr);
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

      <form.Field name="promptPayQr">
        {(field) => (
          <PromptPayQrUploader
            value={field.state.value}
            onChange={(next) => {
              field.setValue(next, { dontValidate: true });
              if (next?.qrImageUrl) clearListingErrors(form, 'promptPayQr');
            }}
            accountNamePlaceholder={hostName.trim() || defaultStudioName}
            idPrefix="workshop-promptpay-qr"
            error={fieldError(field.state.meta.errors)}
            hintText={
              isFreeListing
                ? 'Not required for free (฿0) workshops — guests confirm immediately without a PromptPay transfer.'
                : 'Shown as a Static PromptPay QR on checkout — guests scan and transfer directly to your account.'
            }
          />
        )}
      </form.Field>
    </section>
  );
}
