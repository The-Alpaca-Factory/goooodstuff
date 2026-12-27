import type { RefObject } from 'react';
import { useSelector } from '@tanstack/react-form';
import { Minus, Plus } from 'lucide-react';
import {
  DURATION_OPTIONS,
  DURATION_STEP_HOURS,
  MAX_CAPACITY,
  MAX_DURATION_HOURS,
  MIN_CAPACITY,
  MIN_DURATION_HOURS,
} from '../../utils/listingForm';
import { SessionBuilder } from './SessionBuilder';
import { ScheduleImport, type ImportedDatesRecord } from './ScheduleImport';
import type {
  ListingScheduleConfig,
  StudioVerificationStatus,
} from '../../../shared/types';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from './useListingForm';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';
import { hostDurationLabel } from '../../i18n/hostText';

interface ListingScheduleSectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  form: ListingFormApi;
  bookedCountsBySessionTime: Record<string, number>;
  maxBookedSeats: number;
  lockedSessionKeys: ReadonlySet<string>;
  refusePassedTimes: boolean;
  onRemoveTimes: (keys: string[]) => void;
  onImported: (imported: ImportedDatesRecord) => void;
  isEditMode: boolean;
  upcomingSessionRequired: boolean;
  studioVerificationStatus: StudioVerificationStatus;
}

export function ListingScheduleSection({
  sectionRef,
  form,
  bookedCountsBySessionTime,
  maxBookedSeats,
  lockedSessionKeys,
  refusePassedTimes,
  onRemoveTimes,
  onImported,
  isEditMode,
  upcomingSessionRequired,
  studioVerificationStatus,
}: ListingScheduleSectionProps) {
  const minAllowedGroupSize = Math.max(MIN_CAPACITY, maxBookedSeats);
  const { t } = useHostListingTranslation();
  const scheduleConfig = useSelector(
    form.store,
    (state) => state.values.scheduleConfig,
  );

  // The one way the schedule changes, for the builder and for Import
  const changeSchedule = (
    nextTimes: Record<string, string[]>,
    nextConfig: ListingScheduleConfig,
  ) => {
    onRemoveTimes(
      Object.entries(form.state.values.sessionTimes).flatMap(
        ([dateIso, times]) =>
          times
            .filter((time) => !nextTimes[dateIso]?.includes(time))
            .map((time) => `${dateIso}|${time}`),
      ),
    );
    form.setFieldValue('sessionTimes', nextTimes, { dontValidate: true });
    form.setFieldValue('scheduleConfig', nextConfig, { dontValidate: true });
    if (Object.values(nextTimes).some((times) => times.length > 0)) {
      clearListingErrors(form, 'sessionTimes');
    }
  };

  return (
    <section ref={sectionRef} className="space-y-5">
      <h2 className="gs-title text-[24px] text-foreground">
        {t('schedule.title')}
      </h2>

      <form.Field name="durationHours">
        {(field) => {
          const error = fieldError(field.state.meta.errors);
          const currentHours = field.state.value;
          const setHours = (next: number) => {
            const snapped = Math.round(next * 2) / 2;
            const bounded = Math.min(
              MAX_DURATION_HOURS,
              Math.max(MIN_DURATION_HOURS, snapped),
            );
            field.setValue(bounded, { dontValidate: true });
            clearListingErrors(form, 'durationHours');
          };

          return (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                  {t('schedule.duration')}
                </span>
                <span className="text-[12px] font-bold text-foreground">
                  {hostDurationLabel(currentHours)}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {DURATION_OPTIONS.map((opt) => {
                  const active = currentHours === opt.hours;
                  return (
                    <button
                      key={opt.hours}
                      type="button"
                      onClick={() => setHours(opt.hours)}
                      aria-pressed={active}
                      className={`rounded-full border px-3.5 py-2 text-[13px] font-bold transition active:scale-95 ${
                        active
                          ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                          : 'border-border bg-card text-foreground hover:border-[var(--ink)]/40'
                      }`}
                    >
                      {hostDurationLabel(opt.hours)}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2 rounded-3xl border border-border bg-card px-4 py-2.5">
                <label
                  htmlFor="host-custom-duration"
                  className="text-[12.5px] font-semibold text-muted-foreground"
                >
                  {t('schedule.custom')}
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setHours(currentHours - DURATION_STEP_HOURS)}
                    disabled={currentHours <= MIN_DURATION_HOURS}
                    aria-label={t('schedule.lessDuration')}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-secondary text-foreground transition hover:bg-border/70 active:scale-95 disabled:opacity-40"
                  >
                    <Minus size={14} />
                  </button>
                  <input
                    id="host-custom-duration"
                    type="number"
                    min={MIN_DURATION_HOURS}
                    max={MAX_DURATION_HOURS}
                    step={DURATION_STEP_HOURS}
                    value={Number.isFinite(currentHours) ? currentHours : ''}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!Number.isNaN(val)) {
                        field.setValue(val, { dontValidate: true });
                        if (
                          val >= MIN_DURATION_HOURS &&
                          val <= MAX_DURATION_HOURS &&
                          Math.round(val * 2) === val * 2
                        ) {
                          clearListingErrors(form, 'durationHours');
                        }
                      }
                    }}
                    aria-label={t('schedule.customLabel')}
                    className="w-16 appearance-none rounded-xl border border-border bg-secondary/40 px-2 py-1 text-center text-[14px] font-extrabold text-foreground focus:border-ink focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  <button
                    type="button"
                    onClick={() => setHours(currentHours + DURATION_STEP_HOURS)}
                    disabled={currentHours >= MAX_DURATION_HOURS}
                    aria-label={t('schedule.moreDuration')}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-ink bg-ink text-ink-foreground transition hover:opacity-90 active:scale-95 disabled:opacity-40"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>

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

      <form.Field name="maxGroupSize">
        {(field) => {
          const error = fieldError(field.state.meta.errors);
          return (
            <div>
              <div className="flex items-center justify-between rounded-3xl border border-border bg-card px-4 py-3">
                <div>
                  <p className="text-[13px] font-bold text-foreground">
                    {t('schedule.capacity')}
                  </p>
                  <p className="text-[12px] text-muted-foreground">
                    {maxBookedSeats > 0
                      ? t('schedule.capacityMin', {
                          min: maxBookedSeats,
                          max: MAX_CAPACITY,
                        })
                      : field.state.value === 1
                        ? t('schedule.oneOnOne')
                        : t('schedule.perRound')}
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
                    aria-label={t('schedule.lessCapacity')}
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
                      field.setValue(
                        Math.min(MAX_CAPACITY, field.state.value + 1),
                        { dontValidate: true },
                      );
                      clearListingErrors(form, 'maxGroupSize');
                    }}
                    disabled={field.state.value >= MAX_CAPACITY}
                    aria-label={t('schedule.moreCapacity')}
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
            {t('schedule.sessions')}
            {upcomingSessionRequired && (
              <span className="text-destructive"> *</span>
            )}
          </span>
          {upcomingSessionRequired && (
            <span className="text-[11px] font-medium text-muted-foreground">
              {t('requiredToPublish')}
            </span>
          )}
        </div>
        {/* A new Listing imports from the row in step 1 */}
        {isEditMode && (
          <ScheduleImport
            approved={studioVerificationStatus === 'approved'}
            getSchedule={() => form.state.values}
            onChange={changeSchedule}
            onImported={onImported}
          />
        )}
        <form.Field name="sessionTimes">
          {(field) => (
            <SessionBuilder
              sessionTimes={field.state.value}
              scheduleConfig={scheduleConfig}
              bookedCountsBySessionTime={bookedCountsBySessionTime}
              lockedSessionKeys={lockedSessionKeys}
              refusePassedTimes={refusePassedTimes}
              onChange={changeSchedule}
              error={fieldError(field.state.meta.errors)}
            />
          )}
        </form.Field>
      </div>
    </section>
  );
}
