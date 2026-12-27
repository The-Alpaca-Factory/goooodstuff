import { useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Plus, X } from 'lucide-react';
import type { ListingAboutStep } from '../../../../shared/types';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import type { ListingFormApi } from '../useListingForm';

export interface StepItineraryProps {
  form: ListingFormApi;
}

export function StepItinerary({ form }: StepItineraryProps) {
  const { t } = useHostListingTranslation();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftDescription, setDraftDescription] = useState('');

  const openAdd = () => {
    setEditingIndex(null);
    setDraftTitle('');
    setDraftDescription('');
    setSheetOpen(true);
  };

  const openEdit = (index: number, step: ListingAboutStep) => {
    setEditingIndex(index);
    setDraftTitle(step.title);
    setDraftDescription(step.description);
    setSheetOpen(true);
  };

  const closeSheet = () => {
    setSheetOpen(false);
    setEditingIndex(null);
  };

  return (
    <section className="space-y-5">
      <div className="rounded-xl bg-secondary px-3.5 py-3">
        <h2 className="gs-title text-[24px] text-foreground">
          {t('wizard.itinerary.title')}
        </h2>
        <p className="mt-1 text-[12px] leading-snug text-muted-foreground">
          {t('wizard.itinerary.subtitle')}
        </p>
      </div>

      <form.Field name="steps">
        {(field) => {
          const steps = field.state.value;

          const setSteps = (next: ListingAboutStep[]) => {
            field.setValue(next, { dontValidate: true });
          };

          const handleSave = () => {
            const cleanTitle = draftTitle.trim();
            const cleanDesc = draftDescription.trim();
            if (!cleanTitle) return;
            const entry: ListingAboutStep = {
              title: cleanTitle,
              description: cleanDesc,
            };
            if (editingIndex !== null && editingIndex < steps.length) {
              const next = [...steps];
              next[editingIndex] = entry;
              setSteps(next);
            } else {
              setSteps([...steps, entry]);
            }
            closeSheet();
          };

          const handleRemove = (index: number) => {
            setSteps(steps.filter((_, i) => i !== index));
          };

          const handleMove = (index: number, direction: -1 | 1) => {
            const target = index + direction;
            if (target < 0 || target >= steps.length) return;
            const next = [...steps];
            [next[index], next[target]] = [next[target], next[index]];
            setSteps(next);
          };

          return (
            <div className="space-y-4">
              {steps.length === 0 ? (
                <div className="space-y-2 rounded-xl border border-dashed border-border bg-secondary/40 px-4 py-6">
                  <p className="text-[15px] font-bold text-foreground">
                    {t('wizard.itinerary.emptyTitle')}
                  </p>
                  <p className="text-[12px] text-muted-foreground">
                    {t('wizard.itinerary.emptyBody')}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-[12px] font-semibold text-muted-foreground">
                    {t('wizard.itinerary.activityCount', {
                      count: steps.length,
                    })}
                  </p>
                  {steps.map((step, idx) => (
                    <div
                      key={`${step.title}-${idx}`}
                      className="space-y-2 rounded-xl border border-border bg-card p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-muted-foreground">
                          <GripVertical size={14} aria-hidden="true" />
                          <span className="text-[12px] font-semibold">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                        </div>
                        {steps.length > 1 && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMove(idx, -1)}
                              aria-label="Move activity up"
                              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition hover:bg-secondary disabled:pointer-events-none disabled:opacity-35"
                            >
                              <ArrowUp size={13} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === steps.length - 1}
                              onClick={() => handleMove(idx, 1)}
                              aria-label="Move activity down"
                              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition hover:bg-secondary disabled:pointer-events-none disabled:opacity-35"
                            >
                              <ArrowDown size={13} aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>

                      <p className="text-[14px] font-bold text-foreground">
                        {step.title}
                      </p>
                      {step.description && (
                        <p className="text-[12px] leading-relaxed text-muted-foreground">
                          {step.description}
                        </p>
                      )}

                      <div className="flex items-center gap-5 pt-1">
                        <button
                          type="button"
                          onClick={() => openEdit(idx, step)}
                          className="cursor-pointer py-1 text-[12px] font-bold text-success-foreground transition hover:opacity-80"
                        >
                          {t('wizard.itinerary.editActivity')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemove(idx)}
                          className="cursor-pointer py-1 text-[12px] font-bold text-destructive transition hover:opacity-80"
                        >
                          {t('wizard.itinerary.removeActivity')}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={openAdd}
                className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-[13px] font-bold text-success-foreground transition hover:opacity-80"
              >
                <Plus size={15} strokeWidth={2.5} aria-hidden="true" />
                {t('wizard.itinerary.addActivity')}
              </button>

              {sheetOpen && (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="wizard-itinerary-sheet-title"
                  className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45"
                >
                  <div className="w-full max-w-[430px] space-y-4 rounded-t-3xl bg-card px-5 pt-3 pb-6 shadow-xl">
                    <div className="mx-auto h-1 w-10 rounded-full bg-border" />
                    <div className="flex items-center justify-between gap-3">
                      <h3
                        id="wizard-itinerary-sheet-title"
                        className="gs-title text-[24px] text-foreground"
                      >
                        {editingIndex !== null
                          ? t('wizard.itinerary.sheetTitleEdit')
                          : t('wizard.itinerary.sheetTitleAdd')}
                      </h3>
                      <button
                        type="button"
                        onClick={closeSheet}
                        aria-label={t('wizard.itinerary.cancel')}
                        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-secondary/80"
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    </div>

                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="wizard-activity-title"
                          className="block text-[13px] font-semibold text-foreground"
                        >
                          {t('wizard.itinerary.activityTitleLabel')}
                        </label>
                        <input
                          id="wizard-activity-title"
                          type="text"
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          placeholder={t(
                            'wizard.itinerary.activityTitlePlaceholder',
                          )}
                          className="h-12 w-full rounded-xl border border-border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/70 focus:border-ink focus:outline-none"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="wizard-activity-desc"
                          className="block text-[13px] font-semibold text-foreground"
                        >
                          {t('wizard.itinerary.activityDescLabel')}
                        </label>
                        <textarea
                          id="wizard-activity-desc"
                          rows={3}
                          value={draftDescription}
                          onChange={(e) => setDraftDescription(e.target.value)}
                          placeholder={t(
                            'wizard.itinerary.activityDescPlaceholder',
                          )}
                          className="w-full resize-none rounded-xl border border-border bg-card px-3.5 py-2.5 text-[14px] text-foreground placeholder:text-muted-foreground/70 focus:border-ink focus:outline-none"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!draftTitle.trim()}
                      onClick={handleSave}
                      className="inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-brand px-4 text-[15px] font-bold text-brand-foreground transition hover:brightness-[0.98] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45"
                    >
                      {t('wizard.itinerary.saveActivity')}
                    </button>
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
