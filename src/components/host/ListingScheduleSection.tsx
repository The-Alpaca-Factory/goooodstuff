import type { RefObject } from 'react';
import { Minus, Plus } from 'lucide-react';
import { DURATION_OPTIONS } from '../../utils/listingForm';
import { SessionBuilder } from './SessionBuilder';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from './useListingForm';

interface ListingScheduleSectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  form: ListingFormApi;
  bookedCountsBySessionTime: Record<string, number>;
  maxBookedSeats: number;
}

export function ListingScheduleSection({
  sectionRef,
  form,
  bookedCountsBySessionTime,
  maxBookedSeats,
}: ListingScheduleSectionProps) {
  const minAllowedGroupSize = Math.max(1, maxBookedSeats);

  return (
    <section ref={sectionRef} className="space-y-5">
      <h2 className="gs-title text-[24px] text-foreground">
        Schedule &amp; capacity
      </h2>

      <form.Field name="durationHours">
        {(field) => {
          const error = fieldError(field.state.meta.errors);
          return (
            <div>
              <span className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                Duration
              </span>
              <div className="mt-2 flex flex-wrap gap-2">
                {DURATION_OPTIONS.map((opt) => {
                  const active = field.state.value === opt.hours;
                  return (
                    <button
                      key={opt.hours}
                      type="button"
                      onClick={() => {
                        field.setValue(opt.hours, { dontValidate: true });
                        clearListingErrors(form, 'durationHours');
                      }}
                      aria-pressed={active}
                      className={`rounded-full border px-3.5 py-2 text-[13px] font-bold transition active:scale-95 ${
                        active
                          ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                          : 'border-border bg-card text-foreground hover:border-[var(--ink)]/40'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {error && (
                <p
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

      <form.Field name="maxGroupSize">
        {(field) => {
          const error = fieldError(field.state.meta.errors);
          return (
            <div>
              <div className="flex items-center justify-between rounded-3xl border border-border bg-card px-4 py-3">
                <div>
                  <p className="text-[13px] font-bold text-foreground">
                    Capacity
                  </p>
                  <p className="text-[12px] text-muted-foreground">
                    {maxBookedSeats > 0
                      ? `Min ${maxBookedSeats} (booked seats) · up to 30`
                      : 'Seats per session (1–30)'}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      field.setValue(
                        Math.max(minAllowedGroupSize, field.state.value - 1),
                        { dontValidate: true },
                      );
                      clearListingErrors(form, 'maxGroupSize');
                    }}
                    disabled={field.state.value <= minAllowedGroupSize}
                    aria-label="Decrease capacity"
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-secondary text-foreground transition hover:bg-border/70 active:scale-95 disabled:opacity-40"
                  >
                    <Minus size={15} />
                  </button>
                  <span className="min-w-[2rem] text-center text-[16px] font-extrabold text-foreground">
                    {field.state.value}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      field.setValue(Math.min(30, field.state.value + 1), {
                        dontValidate: true,
                      });
                      clearListingErrors(form, 'maxGroupSize');
                    }}
                    disabled={field.state.value >= 30}
                    aria-label="Increase capacity"
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-ink bg-ink text-ink-foreground transition hover:opacity-90 active:scale-95 disabled:opacity-40"
                  >
                    <Plus size={15} />
                  </button>
                </div>
              </div>
              {error && (
                <p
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

      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
            Sessions <span className="text-destructive">*</span>
          </span>
          <span className="text-[11px] font-medium text-muted-foreground">
            Required to publish
          </span>
        </div>
        <form.Field name="sessionTimes">
          {(field) => (
            <SessionBuilder
              sessionTimes={field.state.value}
              bookedCountsBySessionTime={bookedCountsBySessionTime}
              onChange={(next) => {
                field.setValue(next, { dontValidate: true });
                if (Object.values(next).some((t) => t.length > 0)) {
                  clearListingErrors(form, 'sessionTimes');
                }
              }}
              error={fieldError(field.state.meta.errors)}
            />
          )}
        </form.Field>
      </div>
    </section>
  );
}
