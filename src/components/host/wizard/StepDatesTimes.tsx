import { useMemo, useState, type ReactNode } from 'react';
import { useSelector } from '@tanstack/react-form';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Lock,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import { getBangkokDateIso } from '../../../../shared/data/listings';
import type { Session } from '../../../../shared/types';
import {
  formatDateShort,
  formatMonthTitle,
  formatWeekday,
  toIsoDate,
} from '../../../../shared/utils/format';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import { useLanguage } from '../../../i18n/useLanguage';
import {
  getBookedCountsBySessionTime,
  isUpcomingSession,
} from '../../../utils/listingForm';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from '../useListingForm';

const POPULAR_TIMES = [
  '09:00',
  '10:00',
  '10:30',
  '11:30',
  '13:00',
  '14:00',
  '15:00',
  '16:30',
  '18:00',
] as const;

const MINUTE_OPTIONS = [0, 15, 30, 45] as const;

export interface StepDatesTimesProps {
  form: ListingFormApi;
  existingSessions?: Session[];
  isEditMode?: boolean;
  importSlot?: ReactNode;
  onRemoveSessionTime?: (key: string) => void;
}

function format12Hour(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

function formatSessionWindow(hhmm: string, durationMinutes: number): string {
  const [hStr, mStr] = hhmm.split(':');
  const startTotal = Number(hStr) * 60 + Number(mStr);
  if (!Number.isFinite(startTotal)) return hhmm;
  const endTotal = (startTotal + durationMinutes) % (24 * 60);
  const endH = Math.floor(endTotal / 60);
  const endM = endTotal % 60;
  const endHhmm = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
  return `${format12Hour(hhmm)} – ${format12Hour(endHhmm)} (${durationMinutes} min)`;
}

function to24Hour(hour12: number, period: 'AM' | 'PM', minute: number): string {
  let h24 = hour12 % 12;
  if (period === 'PM') h24 += 12;
  return `${String(h24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function StepDatesTimes({
  form,
  existingSessions = [],
  isEditMode = false,
  importSlot,
  onRemoveSessionTime,
}: StepDatesTimesProps) {
  const { t } = useHostListingTranslation();
  const language = useLanguage();

  const todayIso = useMemo(() => getBangkokDateIso(), []);
  const [todayYear, todayMonth] = useMemo(() => {
    const [y, m] = todayIso.split('-').map(Number);
    return [y, m - 1];
  }, [todayIso]);

  const [viewYear, setViewYear] = useState(todayYear);
  const [viewMonth, setViewMonth] = useState(todayMonth);
  const [selectedDateIso, setSelectedDateIso] = useState(todayIso);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [timeMode, setTimeMode] = useState<'popular' | 'custom'>('popular');
  const [pickedPopular, setPickedPopular] = useState<string>('11:30');
  const [customHour, setCustomHour] = useState(11);
  const [customPeriod, setCustomPeriod] = useState<'AM' | 'PM'>('AM');
  const [customMinute, setCustomMinute] =
    useState<(typeof MINUTE_OPTIONS)[number]>(30);

  const datesFlexible = useSelector(form.store, (state) =>
    Boolean(state.values.datesFlexible),
  );
  const durationHours = useSelector(
    form.store,
    (state) => state.values.durationHours,
  );
  const durationMinutes = Math.max(
    30,
    Math.round((Number.isFinite(durationHours) ? durationHours : 2) * 60),
  );

  const bookedBySlot = useMemo(
    () => getBookedCountsBySessionTime(existingSessions),
    [existingSessions],
  );
  const startedKeys = useMemo(() => {
    const keys = new Set<string>();
    if (!isEditMode) return keys;
    for (const s of existingSessions) {
      if (s.status !== 'cancelled' && !isUpcomingSession(s)) {
        keys.add(`${s.dateIso}|${s.startTime}`);
      }
    }
    return keys;
  }, [existingSessions, isEditMode]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<string | null> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push(toIsoDate(viewYear, viewMonth, day));
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: -1 | 1) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const toggleFlexible = () => {
    const next = !datesFlexible;
    form.setFieldValue('datesFlexible', next, { dontValidate: true });
    if (next) {
      clearListingErrors(form, 'sessionTimes');
    }
  };

  const candidateTime =
    timeMode === 'popular'
      ? pickedPopular
      : to24Hour(customHour, customPeriod, customMinute);

  return (
    <section className="space-y-5">
      <div className="rounded-xl bg-secondary px-3.5 py-3">
        <h2 className="gs-title text-[24px] text-foreground">
          {t('wizard.dates.title')}
        </h2>
        <p className="mt-1 text-[12px] leading-snug text-muted-foreground">
          {t('wizard.dates.subtitle')}
        </p>
      </div>

      {/* Keep field mounted when flexible is toggled so TanStack Form preserves values and errors */}
      <form.Field name="sessionTimes">
        {(field) => {
          const sessionTimes = field.state.value;
          const error = fieldError(field.state.meta.errors);
          const selectedDaySlots = sessionTimes[selectedDateIso] ?? [];
          const scheduledDates = Object.keys(sessionTimes)
            .filter((d) => (sessionTimes[d]?.length ?? 0) > 0)
            .sort();

          const addTimeSlot = (dateIso: string, hhmm: string) => {
            const existing = sessionTimes[dateIso] ?? [];
            if (existing.includes(hhmm)) return;
            const nextTimes = [...existing, hhmm].sort();
            field.setValue(
              { ...sessionTimes, [dateIso]: nextTimes },
              { dontValidate: true },
            );
            clearListingErrors(form, 'sessionTimes');
          };

          const removeTimeSlot = (dateIso: string, hhmm: string) => {
            const key = `${dateIso}|${hhmm}`;
            if ((bookedBySlot[key] ?? 0) > 0 || startedKeys.has(key)) return;
            const remaining = (sessionTimes[dateIso] ?? []).filter(
              (tVal) => tVal !== hhmm,
            );
            const next = { ...sessionTimes };
            if (remaining.length === 0) {
              delete next[dateIso];
            } else {
              next[dateIso] = remaining;
            }
            field.setValue(next, { dontValidate: true });
            onRemoveSessionTime?.(key);
            clearListingErrors(form, 'sessionTimes');
          };

          return (
            <div hidden={datesFlexible} className="space-y-5">
              {importSlot && <div className="space-y-2">{importSlot}</div>}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => shiftMonth(-1)}
                    aria-label={t('sb.prevMonth')}
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-foreground transition hover:bg-secondary active:scale-95"
                  >
                    <ChevronLeft size={18} aria-hidden="true" />
                  </button>
                  <p className="text-[15px] font-bold text-foreground">
                    {formatMonthTitle(viewYear, viewMonth, language)}
                  </p>
                  <button
                    type="button"
                    onClick={() => shiftMonth(1)}
                    aria-label={t('sb.nextMonth')}
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-foreground transition hover:bg-secondary active:scale-95"
                  >
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                </div>

                <div
                  role="grid"
                  aria-label={t('sb.calendar')}
                  className="grid grid-cols-7 gap-y-1 text-center"
                >
                  {[0, 1, 2, 3, 4, 5, 6].map((dayIdx) => (
                    <div
                      key={dayIdx}
                      className="py-1 text-[12px] font-semibold text-muted-foreground"
                    >
                      {formatWeekday(dayIdx, language).slice(0, 1)}
                    </div>
                  ))}

                  {calendarCells.map((iso, idx) => {
                    if (!iso) {
                      return <div key={`empty-${idx}`} className="h-10" />;
                    }
                    const dayNum = Number(iso.slice(8, 10));
                    const isPast = iso < todayIso;
                    const isSelected = iso === selectedDateIso;
                    const hasSlots = (sessionTimes[iso]?.length ?? 0) > 0;

                    return (
                      <div
                        key={iso}
                        className="flex h-10 flex-col items-center justify-center"
                      >
                        <button
                          type="button"
                          disabled={isPast && !hasSlots}
                          onClick={() => setSelectedDateIso(iso)}
                          aria-pressed={isSelected}
                          className={`relative flex h-9 w-9 cursor-pointer flex-col items-center justify-center rounded-full text-[13px] font-medium transition active:scale-95 disabled:pointer-events-none disabled:opacity-35 ${
                            isSelected
                              ? 'bg-ink font-bold text-ink-foreground'
                              : hasSlots
                                ? 'bg-brand/25 font-bold text-foreground hover:bg-brand/35'
                                : 'text-foreground hover:bg-secondary'
                          }`}
                        >
                          <span>{dayNum}</span>
                          {hasSlots && (
                            <span
                              aria-hidden="true"
                              className={`h-1 w-1 rounded-full ${
                                isSelected
                                  ? 'bg-brand'
                                  : 'bg-success-foreground'
                              }`}
                            />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[13px] font-bold text-foreground">
                    {formatDateShort(selectedDateIso, language)}
                  </p>
                  {selectedDaySlots.length > 0 && (
                    <span className="text-[12px] font-semibold text-success-foreground">
                      {t('sb.sessions', { count: selectedDaySlots.length })}
                    </span>
                  )}
                </div>

                {selectedDaySlots.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => setSheetOpen(true)}
                    className="flex h-12 w-full cursor-pointer items-center justify-between rounded-xl border border-border bg-card px-4 text-left text-[14px] text-muted-foreground transition hover:bg-secondary/50"
                  >
                    <span>{t('wizard.dates.addStartTime')}</span>
                    <Clock size={18} aria-hidden="true" />
                  </button>
                ) : (
                  <div className="space-y-2">
                    {selectedDaySlots.map((slot) => {
                      const key = `${selectedDateIso}|${slot}`;
                      const bookedCount = bookedBySlot[key] ?? 0;
                      const isLocked = bookedCount > 0 || startedKeys.has(key);
                      return (
                        <div
                          key={key}
                          className="flex min-h-12 items-center gap-2.5 rounded-xl border border-border bg-card px-3.5 py-2"
                        >
                          <span className="min-w-0 flex-1 text-[14px] font-medium text-foreground">
                            {formatSessionWindow(slot, durationMinutes)}
                          </span>
                          <Clock
                            size={16}
                            className="shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                          {isLocked ? (
                            <span
                              title={t('sb.pastTitle')}
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground"
                            >
                              <Lock size={13} aria-hidden="true" />
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                removeTimeSlot(selectedDateIso, slot)
                              }
                              aria-label={t('sb.removeRound', {
                                time: slot,
                                date: formatDateShort(
                                  selectedDateIso,
                                  language,
                                ),
                              })}
                              className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-destructive/10 text-destructive transition hover:bg-destructive/20 active:scale-95"
                            >
                              <X
                                size={14}
                                strokeWidth={2.5}
                                aria-hidden="true"
                              />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setSheetOpen(true)}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-[13px] font-bold text-success-foreground transition hover:opacity-80"
                >
                  <Plus size={15} strokeWidth={2.5} aria-hidden="true" />
                  {t('wizard.dates.addTime')}
                </button>
              </div>

              {scheduledDates.length > 0 && (
                <div className="space-y-2 rounded-xl border border-border bg-secondary/50 p-3">
                  <p className="text-[12px] font-bold text-foreground">
                    {t('wizard.dates.selectedDatesTitle')}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {scheduledDates.map((d) => {
                      const active = d === selectedDateIso;
                      const count = sessionTimes[d]?.length ?? 0;
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => {
                            setSelectedDateIso(d);
                            const [y, m] = d.split('-').map(Number);
                            setViewYear(y);
                            setViewMonth(m - 1);
                          }}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-semibold transition ${
                            active
                              ? 'border-ink bg-ink text-ink-foreground'
                              : 'border-border bg-card text-foreground hover:bg-secondary'
                          }`}
                        >
                          <span>{formatDateShort(d, language)}</span>
                          <span className="opacity-75">({count})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {error && (
                <p
                  role="alert"
                  className="text-[12px] font-semibold text-destructive"
                >
                  {error}
                </p>
              )}

              {sheetOpen && (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="wizard-time-sheet-title"
                  className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45"
                >
                  <div className="w-full max-w-[430px] space-y-4 rounded-t-3xl bg-card px-5 pt-3 pb-6 shadow-xl">
                    <div className="mx-auto h-1 w-10 rounded-full bg-border" />
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <h3
                          id="wizard-time-sheet-title"
                          className="gs-title text-[26px] text-foreground"
                        >
                          {t('wizard.dates.startTimeSheetTitle')}
                        </h3>
                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                          {formatDateShort(selectedDateIso, language)} ·{' '}
                          {durationMinutes} {t('wizard.duration.minutesUnit')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSheetOpen(false)}
                        aria-label={t('wizard.itinerary.cancel')}
                        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-secondary/80"
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex h-12 items-center gap-1 rounded-full border border-border bg-card p-1">
                      <button
                        type="button"
                        onClick={() => setTimeMode('popular')}
                        className={`flex h-10 flex-1 cursor-pointer items-center justify-center rounded-full text-[13px] font-semibold transition ${
                          timeMode === 'popular'
                            ? 'bg-ink text-ink-foreground'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {t('wizard.dates.popularTimes')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setTimeMode('custom')}
                        className={`flex h-10 flex-1 cursor-pointer items-center justify-center rounded-full text-[13px] font-semibold transition ${
                          timeMode === 'custom'
                            ? 'bg-ink text-ink-foreground'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {t('wizard.dates.customTime')}
                      </button>
                    </div>

                    {timeMode === 'popular' ? (
                      <div className="grid grid-cols-3 gap-2">
                        {POPULAR_TIMES.map((preset) => {
                          const selected = pickedPopular === preset;
                          return (
                            <button
                              key={preset}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => setPickedPopular(preset)}
                              className={`flex h-11 cursor-pointer items-center justify-center rounded-xl border text-[13px] font-semibold transition active:scale-[0.98] ${
                                selected
                                  ? 'border-ink bg-ink text-ink-foreground'
                                  : 'border-border bg-card text-foreground hover:bg-secondary'
                              }`}
                            >
                              {format12Hour(preset)}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="space-y-4 rounded-2xl border border-border bg-secondary p-4">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                setCustomHour((h) => (h <= 1 ? 12 : h - 1))
                              }
                              aria-label="Decrease hour"
                              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-muted-foreground/60 bg-card text-foreground transition hover:bg-secondary active:scale-95"
                            >
                              <Minus size={18} aria-hidden="true" />
                            </button>
                            <div className="w-12 text-center">
                              <p className="text-[28px] leading-none font-bold text-foreground">
                                {customHour}
                              </p>
                              <p className="mt-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                                HR
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setCustomHour((h) => (h >= 12 ? 1 : h + 1))
                              }
                              aria-label="Increase hour"
                              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-muted-foreground/60 bg-card text-foreground transition hover:bg-secondary active:scale-95"
                            >
                              <Plus size={18} aria-hidden="true" />
                            </button>
                          </div>

                          <div className="flex h-11 w-[108px] items-center gap-0.5 rounded-full border border-border bg-card p-1">
                            {(['AM', 'PM'] as const).map((period) => (
                              <button
                                key={period}
                                type="button"
                                onClick={() => setCustomPeriod(period)}
                                className={`flex h-9 flex-1 cursor-pointer items-center justify-center rounded-full text-[13px] font-semibold transition ${
                                  customPeriod === period
                                    ? 'bg-ink text-ink-foreground'
                                    : 'text-muted-foreground hover:text-foreground'
                                }`}
                              >
                                {period}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-4 gap-2">
                          {MINUTE_OPTIONS.map((min) => {
                            const active = customMinute === min;
                            return (
                              <button
                                key={min}
                                type="button"
                                aria-pressed={active}
                                onClick={() => setCustomMinute(min)}
                                className={`flex h-11 cursor-pointer items-center justify-center rounded-xl border text-[14px] font-semibold transition ${
                                  active
                                    ? 'border-ink bg-ink text-ink-foreground'
                                    : 'border-border bg-card text-foreground hover:bg-card/80'
                                }`}
                              >
                                :{String(min).padStart(2, '0')}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 rounded-xl border border-success/40 bg-success/10 px-3.5 py-2.5">
                      <span className="text-[12px] font-semibold text-success-foreground">
                        {t('wizard.dates.selectedDatesTitle')}
                      </span>
                      <span className="text-[13px] font-bold text-foreground">
                        {formatSessionWindow(candidateTime, durationMinutes)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        addTimeSlot(selectedDateIso, candidateTime);
                        setSheetOpen(false);
                      }}
                      className="inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-brand px-4 text-[15px] font-bold text-brand-foreground transition hover:brightness-[0.98] active:scale-[0.98]"
                    >
                      {t('wizard.dates.applyTime')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        }}
      </form.Field>

      <button
        type="button"
        role="checkbox"
        aria-checked={datesFlexible}
        onClick={toggleFlexible}
        className="flex min-h-11 w-full cursor-pointer items-center gap-3 text-left"
      >
        <span
          aria-hidden="true"
          className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md border-[1.5px] transition ${
            datesFlexible
              ? 'border-brand bg-brand text-brand-foreground'
              : 'border-muted-foreground/50 bg-card'
          }`}
        >
          {datesFlexible && <Check size={14} strokeWidth={3} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold text-foreground">
            {t('wizard.dates.flexibleToggle')}
          </span>
          <span className="block text-[12px] text-muted-foreground">
            {t('wizard.dates.flexibleHint')}
          </span>
        </span>
      </button>

      {datesFlexible && (
        <div className="rounded-xl border border-border bg-secondary px-4 py-3.5">
          <p className="text-[13px] font-semibold text-foreground">
            {t('wizard.preview.scheduleTbd')}
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
            {t('wizard.dates.flexibleHint')}
          </p>
        </div>
      )}
    </section>
  );
}
