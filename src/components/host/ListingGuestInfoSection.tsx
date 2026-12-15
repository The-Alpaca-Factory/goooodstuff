import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import type { ListingFormApi } from './useListingForm';

interface ListingGuestInfoSectionProps {
  form: ListingFormApi;
  expanded: boolean;
  onToggle: () => void;
}

export function ListingGuestInfoSection({
  form,
  expanded,
  onToggle,
}: ListingGuestInfoSectionProps) {
  return (
    <section className="rounded-3xl border border-border bg-secondary/40 p-4">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between text-left"
      >
        <div>
          <h2 className="gs-title text-[22px] text-foreground">
            What guests should know
          </h2>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            Pre-filled with editable steps, inclusions &amp; tips
          </p>
        </div>
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-card text-foreground shadow-xs">
          {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </span>
      </button>

      {expanded && (
        <div className="mt-4 space-y-5 border-t border-border/70 pt-4">
          <form.Field name="steps" mode="array">
            {(field) => (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                    What will I do?
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void field.pushValue(
                        { title: '', description: '' },
                        { dontValidate: true },
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-full bg-card px-2.5 py-1 text-[11px] font-bold text-foreground shadow-xs hover:bg-secondary"
                  >
                    <Plus size={12} />
                    Add step
                  </button>
                </div>

                {field.state.value.map((step, idx) => (
                  <div
                    key={`step-${idx}`}
                    className="space-y-2 rounded-2xl border border-border bg-card p-3"
                  >
                    <div className="flex items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/25 text-[11px] font-extrabold text-brand-foreground">
                        {idx + 1}
                      </span>
                      <input
                        type="text"
                        value={step.title}
                        onChange={(e) =>
                          void field.replaceValue(
                            idx,
                            { ...step, title: e.target.value },
                            { dontValidate: true },
                          )
                        }
                        placeholder="Step title"
                        className="min-w-0 flex-1 rounded-xl border border-border bg-white px-2.5 py-1.5 text-[13px] font-semibold text-foreground focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
                      />
                      {field.state.value.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            void field.removeValue(idx, { dontValidate: true })
                          }
                          aria-label={`Remove step ${idx + 1}`}
                          className="p-1 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={step.description}
                      onChange={(e) =>
                        void field.replaceValue(
                          idx,
                          { ...step, description: e.target.value },
                          { dontValidate: true },
                        )
                      }
                      placeholder="Short description of this step"
                      className="w-full rounded-xl border border-border bg-white px-3 py-1.5 text-[12px] text-foreground focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
                    />
                  </div>
                ))}
              </div>
            )}
          </form.Field>

          <form.Field name="included" mode="array">
            {(field) => (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                    What&apos;s included?
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void field.pushValue('', { dontValidate: true })
                    }
                    className="inline-flex items-center gap-1 rounded-full bg-card px-2.5 py-1 text-[11px] font-bold text-foreground shadow-xs hover:bg-secondary"
                  >
                    <Plus size={12} />
                    Add item
                  </button>
                </div>
                {field.state.value.map((item, idx) => (
                  <div key={`inc-${idx}`} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={item}
                      onChange={(e) =>
                        void field.replaceValue(idx, e.target.value, {
                          dontValidate: true,
                        })
                      }
                      placeholder="Included item"
                      className="min-w-0 flex-1 rounded-2xl border border-border bg-white px-3.5 py-2 text-[13px] text-foreground focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
                    />
                    {field.state.value.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          void field.removeValue(idx, { dontValidate: true })
                        }
                        aria-label={`Remove included item ${idx + 1}`}
                        className="p-1.5 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </form.Field>

          <form.Field name="takeHome">
            {(field) => (
              <div>
                <label
                  htmlFor="host-take-home"
                  className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
                >
                  What will I take home?
                </label>
                <input
                  id="host-take-home"
                  type="text"
                  value={field.state.value}
                  onChange={(e) =>
                    field.setValue(e.target.value, { dontValidate: true })
                  }
                  placeholder="e.g. Two handmade bowls or printed recipe cards"
                  className="mt-1.5 w-full rounded-2xl border border-border bg-white px-3.5 py-2.5 text-[13px] text-foreground focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
                />
              </div>
            )}
          </form.Field>

          <form.Field name="goodToKnow" mode="array">
            {(field) => (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                    Good to know
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void field.pushValue('', { dontValidate: true })
                    }
                    className="inline-flex items-center gap-1 rounded-full bg-card px-2.5 py-1 text-[11px] font-bold text-foreground shadow-xs hover:bg-secondary"
                  >
                    <Plus size={12} />
                    Add tip
                  </button>
                </div>
                {field.state.value.map((item, idx) => (
                  <div key={`gtk-${idx}`} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={item}
                      onChange={(e) =>
                        void field.replaceValue(idx, e.target.value, {
                          dontValidate: true,
                        })
                      }
                      placeholder="Helpful note for guests"
                      className="min-w-0 flex-1 rounded-2xl border border-border bg-white px-3.5 py-2 text-[13px] text-foreground focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
                    />
                    {field.state.value.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          void field.removeValue(idx, { dontValidate: true })
                        }
                        aria-label={`Remove note ${idx + 1}`}
                        className="p-1.5 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </form.Field>
        </div>
      )}
    </section>
  );
}
