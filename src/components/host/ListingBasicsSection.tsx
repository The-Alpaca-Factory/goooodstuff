import type { RefObject } from 'react';
import { useSelector } from '@tanstack/react-form';
import { Check, Sparkles } from 'lucide-react';
import { ALL_CATEGORIES } from '../../data/listings';
import type { StudioRow } from '../../lib/supabase';
import {
  HIGHLIGHT_PRESETS,
  SKILL_LEVELS,
  formatYouthNote,
  normalizeListingCategories,
} from '../../utils/listingForm';
import { parseCustomCategories } from '../../utils/personalization';
import { CategoryIcon } from '../CategoryIcon';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from './useListingForm';

interface ListingBasicsSectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  titleInputRef: RefObject<HTMLInputElement | null>;
  descriptionInputRef: RefObject<HTMLTextAreaElement | null>;
  form: ListingFormApi;
  activeStudio: StudioRow | null | undefined;
}

export function ListingBasicsSection({
  sectionRef,
  titleInputRef,
  descriptionInputRef,
  form,
  activeStudio,
}: ListingBasicsSectionProps) {
  const customCategoriesText = useSelector(
    form.store,
    (state) => state.values.customCategoriesText,
  );
  const youthMinAgeStr = useSelector(
    form.store,
    (state) => state.values.youthMinAgeStr,
  );
  const youthMaxAgeStr = useSelector(
    form.store,
    (state) => state.values.youthMaxAgeStr,
  );

  const studioTeachingSet = new Set(
    normalizeListingCategories(activeStudio?.teaching_categories),
  );
  const studioCustomChips = parseCustomCategories(
    (activeStudio?.custom_categories ?? []).join(', '),
  );
  const parsedCustom = parseCustomCategories(customCategoriesText);

  const toggleStudioCustomChip = (chip: string) => {
    const exists = parsedCustom.some(
      (item) => item.toLowerCase() === chip.toLowerCase(),
    );
    const nextList = exists
      ? parsedCustom.filter((item) => item.toLowerCase() !== chip.toLowerCase())
      : [...parsedCustom, chip];
    const nextText = nextList.join(', ');
    form.setFieldValue('customCategoriesText', nextText);
    if (nextList.length > 0) {
      clearListingErrors(form, 'categories');
    }
  };

  return (
    <section ref={sectionRef} className="space-y-5">
      <h2 className="gs-title text-[24px] text-foreground">Workshop details</h2>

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
                ref={titleInputRef}
                id="host-workshop-title"
                type="text"
                value={field.state.value}
                onChange={(e) => {
                  field.setValue(e.target.value, { dontValidate: true });
                  if (e.target.value.trim()) clearListingErrors(form, 'title');
                }}
                placeholder="e.g. Matcha Whisking Lab"
                aria-invalid={Boolean(error)}
                aria-describedby={
                  error ? 'host-workshop-title-error' : undefined
                }
                className={`mt-1.5 h-13 w-full rounded-2xl border bg-card px-4 text-[15px] font-semibold text-foreground placeholder:font-normal placeholder:text-muted-foreground/70 focus:outline-none ${
                  error
                    ? 'border-destructive focus:border-destructive'
                    : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
                }`}
              />
              {error && (
                <p
                  id="host-workshop-title-error"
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

      <form.Field name="categories">
        {(field) => {
          const error = fieldError(field.state.meta.errors);
          const selected = field.state.value;
          return (
            <div className="space-y-3">
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                    Categories <span className="text-destructive">*</span>
                  </span>
                  <span className="text-[11px] font-medium text-muted-foreground">
                    Select one or more
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {ALL_CATEGORIES.map((category) => {
                    const active = selected.includes(category);
                    const isStudioCategory = studioTeachingSet.has(category);
                    return (
                      <button
                        key={category}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          const next = active
                            ? selected.filter((item) => item !== category)
                            : [...selected, category];
                          field.setValue(next, { dontValidate: true });
                          if (next.length > 0 || parsedCustom.length > 0) {
                            clearListingErrors(form, 'categories');
                          }
                        }}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 text-left transition active:scale-[0.98] ${
                          active
                            ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)]'
                            : 'border-border bg-card text-foreground hover:border-[var(--ink)]/40'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2 text-[13px] font-bold">
                          <CategoryIcon
                            category={category}
                            size={15}
                            strokeWidth={2}
                            className={
                              active
                                ? 'shrink-0 text-[var(--brand)]'
                                : 'shrink-0 text-muted-foreground'
                            }
                          />
                          <span className="truncate">{category}</span>
                          {isStudioCategory && !active && (
                            <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[9.5px] font-bold text-muted-foreground">
                              Studio
                            </span>
                          )}
                        </span>
                        <span
                          aria-hidden="true"
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                            active
                              ? 'bg-[var(--brand)] text-[var(--brand-foreground)]'
                              : 'border border-border bg-card'
                          }`}
                        >
                          {active && <Check size={10} strokeWidth={3} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <form.Field name="customCategoriesText">
                {(customField) => (
                  <div>
                    <label
                      htmlFor="host-custom-categories"
                      className="mb-1.5 block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
                    >
                      Custom specialties
                    </label>
                    <input
                      id="host-custom-categories"
                      type="text"
                      value={customField.state.value}
                      onChange={(e) => {
                        const next = e.target.value;
                        customField.setValue(next, { dontValidate: true });
                        if (
                          parseCustomCategories(next).length > 0 ||
                          selected.length > 0
                        ) {
                          clearListingErrors(form, 'categories');
                        }
                      }}
                      placeholder="e.g. Wheel Throwing, Glazing, Matcha"
                      className="h-13 w-full rounded-2xl border border-border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/75 transition focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
                    />
                    <p className="mt-1.5 text-[12px] text-muted-foreground">
                      Separate multiple specialties with commas.
                    </p>

                    {studioCustomChips.length > 0 && (
                      <div className="mt-2.5">
                        <span className="block text-[11px] font-semibold text-muted-foreground">
                          Quick-tap from your Studio
                        </span>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {studioCustomChips.map((chip) => {
                            const active = parsedCustom.some(
                              (item) =>
                                item.toLowerCase() === chip.toLowerCase(),
                            );
                            return (
                              <button
                                key={chip}
                                type="button"
                                aria-pressed={active}
                                onClick={() => toggleStudioCustomChip(chip)}
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition active:scale-95 ${
                                  active
                                    ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)]'
                                    : 'border-border bg-secondary text-foreground hover:border-[var(--ink)]/40'
                                }`}
                              >
                                <Sparkles
                                  size={11}
                                  className={
                                    active
                                      ? 'text-[var(--brand)]'
                                      : 'text-muted-foreground'
                                  }
                                  aria-hidden="true"
                                />
                                <span>{chip}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {parsedCustom.length > 0 &&
                      studioCustomChips.length === 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {parsedCustom.map((item) => (
                            <span
                              key={item}
                              className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-[11.5px] font-semibold text-foreground"
                            >
                              <Sparkles
                                size={11}
                                className="text-muted-foreground"
                                aria-hidden="true"
                              />
                              <span>{item}</span>
                            </span>
                          ))}
                        </div>
                      )}
                  </div>
                )}
              </form.Field>

              {error && (
                <p
                  role="alert"
                  className="text-[12px] font-semibold text-destructive"
                >
                  {error}
                </p>
              )}
            </div>
          );
        }}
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
                        : 'border-border bg-card text-foreground hover:border-[var(--ink)]/40'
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

      <form.Field name="description">
        {(field) => {
          const error = fieldError(field.state.meta.errors);
          return (
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <label
                  htmlFor="host-description"
                  className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
                >
                  Description <span className="text-destructive">*</span>
                </label>
                <span className="text-[11px] font-medium text-muted-foreground">
                  Required to publish
                </span>
              </div>
              <textarea
                ref={descriptionInputRef}
                id="host-description"
                rows={5}
                value={field.state.value}
                onChange={(e) => {
                  field.setValue(e.target.value, { dontValidate: true });
                  if (e.target.value.trim()) {
                    clearListingErrors(form, 'description');
                  }
                }}
                placeholder="Paste your IG or Facebook caption — tell guests what you'll make, who it's for, and the vibe ✨"
                aria-invalid={Boolean(error)}
                aria-describedby={
                  error ? 'host-description-error' : 'host-description-hint'
                }
                className={`mt-1.5 w-full rounded-2xl border bg-card px-4 py-3 text-[14px] leading-relaxed text-foreground placeholder:text-muted-foreground/70 focus:outline-none ${
                  error
                    ? 'border-destructive focus:border-destructive'
                    : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
                }`}
              />
              {error ? (
                <p
                  id="host-description-error"
                  role="alert"
                  className="mt-1.5 text-[12px] font-semibold text-destructive"
                >
                  {error}
                </p>
              ) : (
                <p
                  id="host-description-hint"
                  className="mt-1.5 text-[12px] text-muted-foreground"
                >
                  Line breaks &amp; emojis are preserved. The first 140
                  characters become your card tagline.
                </p>
              )}
            </div>
          );
        }}
      </form.Field>

      <form.Field name="takeHome">
        {(field) => (
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="host-take-home"
                className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
              >
                What will you take home?
              </label>
              <span className="text-[11px] font-medium text-muted-foreground">
                Optional
              </span>
            </div>
            <input
              id="host-take-home"
              type="text"
              value={field.state.value}
              onChange={(e) =>
                field.setValue(e.target.value, { dontValidate: true })
              }
              placeholder="e.g. Two handmade bowls or printed recipe cards"
              className="mt-1.5 h-13 w-full rounded-2xl border border-border bg-card px-4 text-[14px] text-foreground placeholder:text-muted-foreground/70 focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
            />
          </div>
        )}
      </form.Field>

      <form.Field name="youthAllowed">
        {(field) => {
          const allowed = field.state.value;
          return (
            <div className="space-y-3 rounded-3xl border border-border bg-secondary/45 p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-bold text-foreground">
                    Kids workshop
                  </p>
                  <p className="mt-0.5 text-[12px] text-muted-foreground">
                    {allowed
                      ? `${formatYouthNote(true, youthMinAgeStr, youthMaxAgeStr)} · Same ticket price as adults`
                      : 'Intended for adults · 18+'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={allowed}
                  aria-label="Kids workshop"
                  onClick={() => {
                    const next = !allowed;
                    field.setValue(next, { dontValidate: true });
                    if (!next) {
                      clearListingErrors(
                        form,
                        'youthMinAgeStr',
                        'youthMaxAgeStr',
                      );
                    }
                  }}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                    allowed ? 'bg-brand' : 'bg-border'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                      allowed ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {allowed && (
                <div className="grid grid-cols-2 gap-3 border-t border-border/70 pt-3">
                  <form.Field name="youthMinAgeStr">
                    {(minField) => {
                      const error = fieldError(minField.state.meta.errors);
                      return (
                        <div>
                          <label
                            htmlFor="host-youth-min-age"
                            className="block text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground"
                          >
                            Min age <span className="text-destructive">*</span>
                          </label>
                          <input
                            id="host-youth-min-age"
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={17}
                            value={minField.state.value}
                            onChange={(e) => {
                              minField.setValue(e.target.value, {
                                dontValidate: true,
                              });
                              clearListingErrors(
                                form,
                                'youthMinAgeStr',
                                'youthMaxAgeStr',
                              );
                            }}
                            placeholder="e.g. 6"
                            aria-invalid={Boolean(error)}
                            className={`mt-1 h-11 w-full rounded-2xl border bg-card px-3 text-[14px] font-semibold text-foreground focus:outline-none ${
                              error
                                ? 'border-destructive focus:border-destructive'
                                : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
                            }`}
                          />
                          {error && (
                            <p
                              role="alert"
                              className="mt-1 text-[11.5px] font-semibold text-destructive"
                            >
                              {error}
                            </p>
                          )}
                        </div>
                      );
                    }}
                  </form.Field>

                  <form.Field name="youthMaxAgeStr">
                    {(maxField) => {
                      const error = fieldError(maxField.state.meta.errors);
                      return (
                        <div>
                          <label
                            htmlFor="host-youth-max-age"
                            className="block text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground"
                          >
                            Max age (opt.)
                          </label>
                          <input
                            id="host-youth-max-age"
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={17}
                            value={maxField.state.value}
                            onChange={(e) => {
                              maxField.setValue(e.target.value, {
                                dontValidate: true,
                              });
                              clearListingErrors(form, 'youthMaxAgeStr');
                            }}
                            placeholder="e.g. 12"
                            aria-invalid={Boolean(error)}
                            className={`mt-1 h-11 w-full rounded-2xl border bg-card px-3 text-[14px] font-semibold text-foreground focus:outline-none ${
                              error
                                ? 'border-destructive focus:border-destructive'
                                : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
                            }`}
                          />
                          {error && (
                            <p
                              role="alert"
                              className="mt-1 text-[11.5px] font-semibold text-destructive"
                            >
                              {error}
                            </p>
                          )}
                        </div>
                      );
                    }}
                  </form.Field>
                </div>
              )}
            </div>
          );
        }}
      </form.Field>

      <form.Field name="highlights">
        {(field) => {
          const selected = field.state.value;
          return (
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                  Highlights
                </span>
                <span className="text-[11px] font-medium text-muted-foreground">
                  Optional
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {HIGHLIGHT_PRESETS.map((preset) => {
                  const active = selected.includes(preset);
                  return (
                    <button
                      key={preset}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        const next = active
                          ? selected.filter((item) => item !== preset)
                          : [...selected, preset];
                        field.setValue(next, { dontValidate: true });
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[12.5px] font-bold transition active:scale-95 ${
                        active
                          ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                          : 'border-border bg-card text-foreground hover:border-[var(--ink)]/40'
                      }`}
                    >
                      {active && (
                        <Check
                          size={12}
                          strokeWidth={3}
                          className="text-[var(--brand)]"
                          aria-hidden="true"
                        />
                      )}
                      <span>{preset}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        }}
      </form.Field>
    </section>
  );
}
