import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import {
  DEFAULT_INCLUDED,
  formatIncludedItem,
  type WizardIncludedItem,
} from '../../../utils/listingForm';
import type { ListingFormApi } from '../useListingForm';

export interface StepIncludedProps {
  form: ListingFormApi;
}

export function StepIncluded({ form }: StepIncludedProps) {
  const { t } = useHostListingTranslation();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftDescription, setDraftDescription] = useState('');

  const openAdd = () => {
    setEditingIndex(null);
    setDraftName('');
    setDraftDescription('');
    setSheetOpen(true);
  };

  const openEdit = (index: number, item: WizardIncludedItem) => {
    setEditingIndex(index);
    setDraftName(item.name);
    setDraftDescription(item.description);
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
          {t('wizard.included.title')}
        </h2>
        <p className="mt-1 text-[12px] leading-snug text-muted-foreground">
          {t('wizard.included.subtitle')}
        </p>
      </div>

      <form.Field name="includedItems">
        {(field) => {
          const items = field.state.value ?? [];

          const syncItems = (next: WizardIncludedItem[]) => {
            field.setValue(next, { dontValidate: true });
            form.setFieldValue(
              'included',
              next.map(formatIncludedItem).filter(Boolean),
              { dontValidate: true },
            );
          };

          const handleSave = () => {
            const cleanName = draftName.trim();
            const cleanDesc = draftDescription.trim();
            if (!cleanName) return;
            const entry: WizardIncludedItem = {
              name: cleanName,
              description: cleanDesc,
            };
            if (editingIndex !== null && editingIndex < items.length) {
              const next = [...items];
              next[editingIndex] = entry;
              syncItems(next);
            } else {
              syncItems([...items, entry]);
            }
            closeSheet();
          };

          const handleRemove = (index: number) => {
            syncItems(items.filter((_, i) => i !== index));
          };

          const handleAddPreset = (preset: string) => {
            const exists = items.some(
              (item) => item.name.toLowerCase() === preset.toLowerCase(),
            );
            if (exists) return;
            syncItems([...items, { name: preset, description: '' }]);
          };

          return (
            <div className="space-y-4">
              {items.length === 0 ? (
                <div className="space-y-2 rounded-xl border border-dashed border-border bg-secondary/40 px-4 py-6">
                  <p className="text-[15px] font-bold text-foreground">
                    {t('wizard.included.emptyTitle')}
                  </p>
                  <p className="text-[12px] text-muted-foreground">
                    {t('wizard.included.emptyBody')}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {items.map((item, idx) => (
                    <div
                      key={`${item.name}-${idx}`}
                      className="flex items-center gap-3 rounded-xl border border-border bg-card py-3 pr-2.5 pl-3.5"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-[14px] font-bold text-foreground">
                          {item.name}
                        </p>
                        {item.description && (
                          <p className="text-[12px] leading-snug text-muted-foreground">
                            {item.description}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(idx, item)}
                          className="inline-flex h-10 cursor-pointer items-center justify-center rounded-lg px-2 text-[13px] font-semibold text-success-foreground transition hover:bg-secondary"
                        >
                          {t('wizard.included.editItem')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemove(idx)}
                          className="inline-flex h-10 cursor-pointer items-center justify-center rounded-lg px-2 text-[13px] font-semibold text-destructive transition hover:bg-destructive/10"
                        >
                          {t('wizard.included.removeItem')}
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
                {t('wizard.included.addItem')}
              </button>

              <div className="space-y-2 pt-1">
                <p className="text-[12px] font-semibold text-muted-foreground">
                  {t('wizard.included.presetsTitle')}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {DEFAULT_INCLUDED.map((preset) => {
                    const added = items.some(
                      (item) =>
                        item.name.toLowerCase() === preset.toLowerCase(),
                    );
                    return (
                      <button
                        key={preset}
                        type="button"
                        disabled={added}
                        onClick={() => handleAddPreset(preset)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-secondary px-3 py-1.5 text-[12px] font-medium text-foreground transition hover:bg-secondary/80 disabled:pointer-events-none disabled:opacity-45"
                      >
                        <Plus size={12} aria-hidden="true" />
                        <span>{preset}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {sheetOpen && (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="wizard-included-sheet-title"
                  className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45"
                >
                  <div className="w-full max-w-[430px] space-y-4 rounded-t-3xl bg-card px-5 pt-3 pb-6 shadow-xl">
                    <div className="mx-auto h-1 w-10 rounded-full bg-border" />
                    <div className="flex items-center justify-between gap-3">
                      <h3
                        id="wizard-included-sheet-title"
                        className="gs-title text-[24px] text-foreground"
                      >
                        {editingIndex !== null
                          ? t('wizard.included.sheetTitleEdit')
                          : t('wizard.included.sheetTitleAdd')}
                      </h3>
                      <button
                        type="button"
                        onClick={closeSheet}
                        aria-label={t('wizard.included.cancel')}
                        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-secondary/80"
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    </div>

                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="wizard-included-name"
                          className="block text-[13px] font-semibold text-foreground"
                        >
                          {t('wizard.included.itemNameLabel')}
                        </label>
                        <input
                          id="wizard-included-name"
                          type="text"
                          value={draftName}
                          onChange={(e) => setDraftName(e.target.value)}
                          placeholder={t('wizard.included.itemNamePlaceholder')}
                          className="h-12 w-full rounded-xl border border-border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/70 focus:border-ink focus:outline-none"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="wizard-included-desc"
                          className="block text-[13px] font-semibold text-foreground"
                        >
                          {t('wizard.included.itemDescLabel')}
                        </label>
                        <textarea
                          id="wizard-included-desc"
                          rows={3}
                          value={draftDescription}
                          onChange={(e) => setDraftDescription(e.target.value)}
                          placeholder={t('wizard.included.itemDescPlaceholder')}
                          className="w-full resize-none rounded-xl border border-border bg-card px-3.5 py-2.5 text-[14px] text-foreground placeholder:text-muted-foreground/70 focus:border-ink focus:outline-none"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!draftName.trim()}
                      onClick={handleSave}
                      className="inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-brand px-4 text-[15px] font-bold text-brand-foreground transition hover:brightness-[0.98] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45"
                    >
                      {t('wizard.included.saveItem')}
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
