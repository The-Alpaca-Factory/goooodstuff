import { useEffect } from 'react';
import { X } from 'lucide-react';
import type { Listing } from '../../../shared/types/index';
import { useListingTranslation } from '../../i18n/useListingTranslation';
import { useListingDefaults } from '../../i18n/useListingDefaults';

interface AboutListingSheetProps {
  open: boolean;
  listing: Listing;
  onClose: () => void;
}

export function AboutListingSheet({
  open,
  listing,
  onClose,
}: AboutListingSheetProps) {
  const { t } = useListingTranslation();
  const { intro } = useListingDefaults(listing);
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const { about } = listing;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={t('about.label', { title: listing.title })}
    >
      <div className="relative flex h-full w-full max-w-md flex-col justify-end overflow-hidden">
        <button
          type="button"
          aria-label={t('about.closeSheet')}
          onClick={onClose}
          className="absolute inset-0 bg-ink/45 backdrop-blur-[2px]"
        />

        <div className="relative z-10 flex max-h-[88dvh] flex-col rounded-t-[28px] bg-background pb-[env(safe-area-inset-bottom)] shadow-2xl">
          <div className="flex items-start justify-between gap-4 px-6 pb-4 pt-6">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                {t('about.eyebrow')}
              </p>
              <h2 className="gs-title mt-1 text-[28px] text-foreground">
                {listing.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('about.close')}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-background text-foreground transition hover:bg-secondary active:scale-95"
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 pb-10 [&>*+*]:mt-6 [&>*+*]:border-t [&>*+*]:border-border [&>*+*]:pt-6">
            {intro.trim() && (
              <p className="whitespace-pre-line text-[15px] leading-relaxed text-foreground">
                {intro}
              </p>
            )}

            {about.steps.length > 0 && (
              <div>
                <h3 className="gs-title text-[22px] text-foreground">
                  {t('about.steps')}
                </h3>
                <ol className="mt-4 space-y-3.5">
                  {about.steps.map((step, idx) => (
                    <li key={step.title} className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-foreground">
                        {idx + 1}
                      </span>
                      <div>
                        <p className="text-[14px] font-semibold text-foreground">
                          {step.title}
                        </p>
                        <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">
                          {step.description}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {about.included.length > 0 && (
              <div>
                <h3 className="gs-title text-[22px] text-foreground">
                  {t('about.included')}
                </h3>
                <ul className="mt-3 space-y-2 text-[14px] text-muted-foreground">
                  {about.included.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="font-bold text-foreground/60"
                      >
                        ·
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {about.takeHome?.trim() && (
              <div>
                <h3 className="gs-title text-[22px] text-foreground">
                  {t('about.takeHome')}
                </h3>
                <p className="mt-2.5 text-[14px] leading-relaxed text-muted-foreground">
                  {about.takeHome}
                </p>
              </div>
            )}

            {about.goodToKnow.length > 0 && (
              <div>
                <h3 className="gs-title text-[22px] text-foreground">
                  {t('about.goodToKnow')}
                </h3>
                <ul className="mt-3 space-y-2 text-[14px] text-muted-foreground">
                  {about.goodToKnow.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="font-bold text-foreground/60"
                      >
                        ·
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
