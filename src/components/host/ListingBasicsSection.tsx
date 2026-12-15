import type { RefObject } from 'react';
import { ALL_CATEGORIES } from '../../data/listings';
import { CategoryIcon } from '../CategoryIcon';
import { SKILL_LEVELS } from '../../utils/listingForm';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from './useListingForm';

interface ListingBasicsSectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  customCategoryInputRef: RefObject<HTMLInputElement | null>;
  shouldFocusCustomCategoryRef: RefObject<boolean>;
  form: ListingFormApi;
}

export function ListingBasicsSection({
  sectionRef,
  customCategoryInputRef,
  shouldFocusCustomCategoryRef,
  form,
}: ListingBasicsSectionProps) {
  return (
    <section ref={sectionRef} className="space-y-4">
      <h2 className="gs-title text-[24px] text-foreground">Workshop basics</h2>

      <form.Field name="title">
        {(field) => {
          const error = fieldError(field.state.meta.errors);
          return (
            <div>
              <label
                htmlFor="host-workshop-title"
                className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
              >
                Title <span className="text-destructive">*</span>
              </label>
              <input
                id="host-workshop-title"
                type="text"
                value={field.state.value}
                onChange={(e) => {
                  field.setValue(e.target.value, { dontValidate: true });
                  if (e.target.value.trim()) clearListingErrors(form, 'title');
                }}
                placeholder="e.g. Matcha Whisking Lab"
                className={`mt-1.5 w-full rounded-2xl border bg-white px-4 py-3 text-[15px] font-semibold text-foreground placeholder:font-normal placeholder:text-muted-foreground/65 focus:outline-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
                  error
                    ? 'border-destructive focus:border-destructive'
                    : 'border-border focus:border-ink'
                }`}
              />
              {error && (
                <p className="mt-1.5 text-[12px] font-semibold text-destructive">
                  {error}
                </p>
              )}
            </div>
          );
        }}
      </form.Field>

      <form.Field name="category">
        {(categoryField) => {
          const category = categoryField.state.value;
          return (
            <div>
              <span className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                Category
              </span>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {ALL_CATEGORIES.map((cat) => {
                  const active = category === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        clearListingErrors(form, 'customCategoryLabel');
                        categoryField.setValue(cat, { dontValidate: true });
                      }}
                      aria-pressed={active}
                      className={`flex items-center justify-center gap-1.5 rounded-2xl border py-2.5 text-[13px] font-bold transition active:scale-95 ${
                        active
                          ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                          : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                      }`}
                    >
                      <CategoryIcon
                        category={cat}
                        size={15}
                        className={
                          active
                            ? 'text-[var(--brand)]'
                            : 'text-muted-foreground'
                        }
                      />
                      <span>{cat}</span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    shouldFocusCustomCategoryRef.current = true;
                    categoryField.setValue('Other', { dontValidate: true });
                    if (category === 'Other') {
                      customCategoryInputRef.current?.focus();
                    }
                  }}
                  aria-pressed={category === 'Other'}
                  className={`col-span-3 flex items-center justify-center gap-1.5 rounded-2xl border py-2.5 text-[13px] font-bold transition active:scale-95 ${
                    category === 'Other'
                      ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                      : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                  }`}
                >
                  <CategoryIcon
                    category="Other"
                    size={15}
                    className={
                      category === 'Other'
                        ? 'text-[var(--brand)]'
                        : 'text-muted-foreground'
                    }
                  />
                  <span>Other</span>
                </button>
              </div>

              {category === 'Other' && (
                <form.Field name="customCategoryLabel">
                  {(labelField) => {
                    const error = fieldError(labelField.state.meta.errors);
                    return (
                      <div className="mt-3">
                        <label
                          htmlFor="host-custom-category"
                          className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
                        >
                          Custom category{' '}
                          <span className="text-destructive">*</span>
                        </label>
                        <input
                          ref={customCategoryInputRef}
                          id="host-custom-category"
                          type="text"
                          value={labelField.state.value}
                          onChange={(e) => {
                            labelField.setValue(e.target.value, {
                              dontValidate: true,
                            });
                            if (e.target.value.trim()) {
                              clearListingErrors(form, 'customCategoryLabel');
                            }
                          }}
                          placeholder="Enter workshop category (e.g. Perfume Making, ปั้นเซรามิก)"
                          aria-invalid={Boolean(error)}
                          aria-describedby={
                            error ? 'host-custom-category-error' : undefined
                          }
                          className={`mt-1.5 w-full rounded-2xl border bg-white px-4 py-3 text-[14px] font-medium text-foreground placeholder:text-muted-foreground/65 focus:outline-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
                            error
                              ? 'border-destructive focus:border-destructive'
                              : 'border-border focus:border-ink'
                          }`}
                        />
                        {error && (
                          <p
                            id="host-custom-category-error"
                            role="alert"
                            className="mt-1.5 text-[12px] font-semibold text-destructive"
                          >
                            {error}
                          </p>
                        )}
                      </div>
                    );
                  }}
                </form.Field>
              )}
            </div>
          );
        }}
      </form.Field>

      <form.Field name="hostName">
        {(field) => (
          <div>
            <label
              htmlFor="host-studio-name"
              className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
            >
              Host / Studio name
            </label>
            <input
              id="host-studio-name"
              type="text"
              value={field.state.value}
              onChange={(e) =>
                field.setValue(e.target.value, { dontValidate: true })
              }
              placeholder="e.g. Ari Clay Studio"
              className="mt-1.5 w-full rounded-2xl border border-border bg-white px-4 py-3 text-[14px] font-medium text-foreground placeholder:text-muted-foreground/65 focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
            />
          </div>
        )}
      </form.Field>

      <form.Field name="hostBio">
        {(field) => (
          <div>
            <label
              htmlFor="host-studio-bio"
              className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
            >
              Host / Studio bio
            </label>
            <textarea
              id="host-studio-bio"
              rows={2}
              value={field.state.value}
              onChange={(e) =>
                field.setValue(e.target.value, { dontValidate: true })
              }
              placeholder="A quick intro about you or your studio shown on the workshop page."
              className="mt-1.5 w-full resize-none rounded-2xl border border-border bg-white px-4 py-3 text-[14px] leading-relaxed text-foreground placeholder:text-muted-foreground/65 focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
            />
          </div>
        )}
      </form.Field>

      <form.Field name="tagline">
        {(field) => (
          <div>
            <label
              htmlFor="host-tagline"
              className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
            >
              Short tagline
            </label>
            <textarea
              id="host-tagline"
              rows={2}
              value={field.state.value}
              onChange={(e) =>
                field.setValue(e.target.value, { dontValidate: true })
              }
              placeholder="1–2 sentences describing the vibe and what guests will make or taste."
              className="mt-1.5 w-full resize-none rounded-2xl border border-border bg-white px-4 py-3 text-[14px] leading-relaxed text-foreground placeholder:text-muted-foreground/65 focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
            />
          </div>
        )}
      </form.Field>

      <form.Field name="level">
        {(field) => (
          <div>
            <span className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
              Skill level
            </span>
            <div className="mt-2 flex flex-wrap gap-2">
              {SKILL_LEVELS.map((opt) => {
                const active = field.state.value === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => field.setValue(opt, { dontValidate: true })}
                    aria-pressed={active}
                    className={`rounded-full border px-3.5 py-2 text-[12px] font-bold transition active:scale-95 ${
                      active
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                        : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </form.Field>
    </section>
  );
}
