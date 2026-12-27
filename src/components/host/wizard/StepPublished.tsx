import { useEffect, useState } from 'react';
import { Check, Image as ImageIcon, Link2 } from 'lucide-react';
import type { Listing } from '../../../../shared/types';
import {
  formatDateShort,
  formatFreeWithZero,
  formatPrice,
} from '../../../../shared/utils/format';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import { useLanguage } from '../../../i18n/useLanguage';

export interface StepPublishedProps {
  listing: Listing;
  onCopyLink: () => void | Promise<void>;
  onViewLive: () => void;
  onGoToStudio: () => void;
}

function getFirstSessionLabel(
  listing: Listing,
  language: ReturnType<typeof useLanguage>,
): string | null {
  const upcoming = (listing.sessions ?? [])
    .filter((s) => s.status !== 'cancelled')
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  if (upcoming.length > 0) {
    return `${formatDateShort(upcoming[0].dateIso, language)} · ${upcoming[0].startTime}`;
  }
  const slotEntries = Object.entries(listing.slots ?? {})
    .filter(([, times]) => Array.isArray(times) && times.length > 0)
    .sort(([a], [b]) => a.localeCompare(b));
  if (slotEntries.length > 0) {
    const [dateIso, times] = slotEntries[0];
    const firstTime = [...times].sort()[0];
    return `${formatDateShort(dateIso, language)} · ${firstTime}`;
  }
  return null;
}

export function StepPublished({
  listing,
  onCopyLink,
  onViewLive,
  onGoToStudio,
}: StepPublishedProps) {
  const { t } = useHostListingTranslation();
  const language = useLanguage();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const handleCopy = async () => {
    await onCopyLink();
    setCopied(true);
  };

  const cover = listing.images[0];
  const sessionLabel = getFirstSessionLabel(listing, language);
  const priceLabel =
    listing.price > 0
      ? formatPrice(listing.price, language)
      : formatFreeWithZero(language);
  const metaParts = [sessionLabel, priceLabel].filter(Boolean);

  return (
    <section
      aria-label={t('wizard.published.title')}
      className="flex min-h-0 flex-1 flex-col bg-background"
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-5 overflow-y-auto px-6 pt-10 pb-6">
        <div className="flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-success/40 bg-success/15 text-success-foreground">
          <Check size={36} strokeWidth={2.5} aria-hidden="true" />
        </div>

        <div className="space-y-2 text-center">
          <h1 className="gs-title text-[32px] leading-9 text-foreground">
            {t('wizard.published.title')}
          </h1>
          <p className="mx-auto max-w-[310px] text-[14px] leading-5 text-muted-foreground">
            {t('wizard.published.subtitle')}
          </p>
        </div>

        <div className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-3">
          <div className="flex h-[68px] w-[68px] shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-secondary">
            {cover ? (
              <img
                src={cover.url}
                alt={cover.alt}
                className="h-full w-full object-cover"
              />
            ) : (
              <ImageIcon
                size={22}
                className="text-muted-foreground/60"
                aria-hidden="true"
              />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <span className="inline-flex rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-bold text-success-foreground">
              {t('wizard.published.badge')}
            </span>
            <p className="truncate text-[14px] font-bold text-foreground">
              {listing.title}
            </p>
            <p className="truncate text-[12px] text-muted-foreground">
              {metaParts.join(' · ')}
            </p>
          </div>
        </div>

        <div className="w-full space-y-2.5 rounded-[14px] border border-border bg-secondary/60 px-4 py-3.5">
          <p className="text-[14px] font-semibold text-foreground">
            {t('wizard.published.shareTitle')}
          </p>
          <p className="text-[13px] leading-[19px] text-muted-foreground">
            {t('wizard.published.shareBody')}
          </p>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full border-[1.5px] border-muted-foreground/60 bg-card text-[14px] font-semibold text-foreground transition hover:bg-secondary active:scale-[0.98]"
          >
            {copied ? (
              <Check
                size={16}
                className="text-success-foreground"
                aria-hidden="true"
              />
            ) : (
              <Link2 size={16} aria-hidden="true" />
            )}
            <span>
              {copied
                ? t('wizard.published.linkCopied')
                : t('wizard.published.copyLink')}
            </span>
          </button>
        </div>
      </div>

      <div className="flex shrink-0 flex-col gap-2.5 bg-background px-6 pt-3 pb-6">
        <button
          type="button"
          onClick={onViewLive}
          className="flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-brand text-[15px] font-bold text-brand-foreground shadow-xs transition hover:brightness-[0.98] active:scale-[0.98]"
        >
          {t('wizard.published.viewLive')}
        </button>
        <button
          type="button"
          onClick={onGoToStudio}
          className="flex h-12 w-full cursor-pointer items-center justify-center rounded-full border-[1.5px] border-muted-foreground/60 bg-background text-[15px] font-semibold text-foreground transition hover:bg-secondary active:scale-[0.98]"
        >
          {t('wizard.published.goToStudio')}
        </button>
      </div>
    </section>
  );
}
