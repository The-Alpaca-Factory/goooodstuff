import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Lock, Sparkles } from 'lucide-react';
import { useFeatureFlag } from '../../hooks/useFeatureFlag';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';
import { useAppStore } from '../../store/appStore';
import { useAuthSession } from '../../store/auth';
import { queryKeys } from '../../lib/queryKeys';
import { track } from '../../services/analytics';
import type { ListingScheduleConfig } from '../../types';
import { normalizeScheduleConfigForEditor } from '../../utils/scheduleGenerator';
import {
  addImportRows,
  type ImportRow,
  type LastScheduleImport,
} from '../../utils/scheduleImportReview';
import { ScheduleImportSheet, type ImportChoice } from './ScheduleImportSheet';

interface ScheduleValues {
  sessionTimes: Record<string, string[]>;
  scheduleConfig: ListingScheduleConfig;
}

export interface ImportedDatesRecord {
  keys: string[];
  // The dates this import put into the form, without the ones it already had
  added: { date: string; time: string }[];
}

interface ScheduleImportProps {
  approved: boolean;
  getSchedule: () => ScheduleValues;
  onChange: (
    sessionTimes: Record<string, string[]>,
    scheduleConfig: ListingScheduleConfig,
  ) => void;
  // For the save, which marks these titles as used
  onImported: (imported: ImportedDatesRecord) => void;
}

// What an import changes in the form; null when it adds no date
function importInto(
  { sessionTimes, scheduleConfig }: ScheduleValues,
  rows: ImportRow[],
  found: number,
  reused: boolean,
  startedFrom: 'new_workshop' | 'schedule_step',
) {
  const result = addImportRows(sessionTimes, rows);
  track('schedule_import_added', {
    reused,
    dates_found: found,
    dates_added: result.added,
    dates_skipped: result.skipped,
    started_from: startedFrom,
  });
  return {
    ...result,
    addedRows: rows.filter(
      ({ date, time }) =>
        !sessionTimes[date]?.includes(time) &&
        result.sessionTimes[date]?.includes(time),
    ),
    schedule:
      result.added > 0
        ? {
            sessionTimes: result.sessionTimes,
            scheduleConfig: {
              ...normalizeScheduleConfigForEditor(scheduleConfig),
              mode: 'fixed' as const,
            },
          }
        : null,
  };
}

export function ScheduleImport({
  approved,
  getSchedule,
  onChange,
  onImported,
}: ScheduleImportProps) {
  const enabled = useFeatureFlag('schedule-import');
  const { t } = useHostListingTranslation();
  const { showToast } = useAppStore();
  const { user } = useAuthSession();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Stable, or the sheet would move the focus on every render
  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus();
  }, []);

  if (!enabled || !user) return null;

  const add = (
    rows: ImportRow[],
    found: number,
    reused: boolean,
    { keys }: ImportChoice,
  ) => {
    const result = importInto(
      getSchedule(),
      rows,
      found,
      reused,
      'schedule_step',
    );
    if (result.schedule) {
      onChange(result.schedule.sessionTimes, result.schedule.scheduleConfig);
    }
    onImported({ keys, added: result.addedRows });
    showToast(
      t('scheduleImport.added', {
        added: result.added,
        skipped: result.skipped,
      }),
    );
    close();
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        // aria-disabled keeps a locked button in the tab order, so its reason can be heard
        aria-disabled={!approved}
        aria-describedby={approved ? undefined : 'schedule-import-locked'}
        aria-haspopup="dialog"
        onClick={() => approved && setOpen(true)}
        className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-ink bg-card px-4 py-2.5 text-[13px] font-bold text-foreground transition hover:bg-secondary active:scale-95 aria-disabled:border-border aria-disabled:text-muted-foreground aria-disabled:active:scale-100"
      >
        {approved ? (
          <Sparkles size={15} aria-hidden="true" />
        ) : (
          <Lock size={15} aria-hidden="true" />
        )}
        {t('scheduleImport.button')}
      </button>
      {!approved && (
        <p
          id="schedule-import-locked"
          className="text-[12px] text-muted-foreground"
        >
          {t('scheduleImport.locked')}
        </p>
      )}
      {open && approved && (
        <ScheduleImportSheet userId={user.id} onAdd={add} onClose={close} />
      )}
    </>
  );
}

export interface WorkshopImport extends ImportedDatesRecord {
  title: string;
  fromSchedule: boolean;
  // The dates the form now holds from this import
  rows: { date: string; time: string }[];
  schedule: ScheduleValues | null;
}

interface ScheduleImportRowProps {
  approved: boolean;
  // False while the form is hidden behind its loading screen
  ready: boolean;
  getTitle: () => string;
  getSchedule: () => ScheduleValues;
  onUse: (imported: WorkshopImport) => void;
}

// Stays mounted while `hidden`, so that "Create" can open the sheet once per new form
export function ScheduleImportRow({
  approved,
  ready,
  hidden,
  getTitle,
  getSchedule,
  onUse,
}: ScheduleImportRowProps & { hidden: boolean }) {
  const enabled = useFeatureFlag('schedule-import');
  const { t } = useHostListingTranslation();
  const { showToast } = useAppStore();
  const { user } = useAuthSession();
  const client = useQueryClient();
  const key = queryKeys.lastScheduleImport(user?.id ?? '');
  const [pick] = useState(
    () => client.getQueryData<LastScheduleImport>(key)?.createNext,
  );
  const [initialPick, setInitialPick] = useState(pick);
  const [open, setOpen] = useState(Boolean(pick));
  const buttonRef = useRef<HTMLButtonElement>(null);
  const focusRowRef = useRef(false);
  const close = useCallback(() => {
    focusRowRef.current = true;
    setOpen(false);
    setInitialPick(undefined);
  }, []);
  // A hidden button cannot take the focus, so it waits for the form to show
  useEffect(() => {
    if (!focusRowRef.current || open || !ready) return;
    focusRowRef.current = false;
    buttonRef.current?.focus();
  }, [open, ready]);
  // Asked for once: a later new form must not open the sheet by itself
  useEffect(() => {
    client.setQueryData<LastScheduleImport>(
      queryKeys.lastScheduleImport(user?.id ?? ''),
      (last) => (last?.createNext ? { ...last, createNext: undefined } : last),
    );
  }, [client, user?.id]);

  if (!enabled || !user) return null;

  const use = (
    rows: ImportRow[],
    found: number,
    reused: boolean,
    { keys, title, fromSchedule }: ImportChoice,
  ) => {
    const result = importInto(
      getSchedule(),
      rows,
      found,
      reused,
      'new_workshop',
    );
    if (result.skipped > 0) {
      showToast(
        t('scheduleImport.added', {
          added: result.added,
          skipped: result.skipped,
        }),
      );
    }
    const held = rows.filter((row) =>
      result.sessionTimes[row.date]?.includes(row.time),
    );
    // With no date there is no note to take the focus
    if (held.length === 0) close();
    setOpen(false);
    setInitialPick(undefined);
    onUse({
      title,
      fromSchedule,
      keys,
      added: result.addedRows,
      rows: held,
      schedule: result.schedule,
    });
  };

  return (
    <>
      {!hidden && (
        <button
          ref={buttonRef}
          type="button"
          // aria-disabled keeps a locked row in the tab order, so its reason can be heard
          aria-disabled={!approved}
          aria-haspopup="dialog"
          onClick={() => approved && setOpen(true)}
          className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left transition hover:bg-secondary/50 active:scale-[0.99] aria-disabled:active:scale-100"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground">
            {approved ? (
              <Sparkles size={17} aria-hidden="true" />
            ) : (
              <Lock size={17} aria-hidden="true" />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-bold text-foreground">
              {t('scheduleImport.newTitle')}
            </span>
            <span className="block text-[12px] leading-snug text-muted-foreground">
              {t(approved ? 'scheduleImport.rowHint' : 'scheduleImport.locked')}
            </span>
          </span>
          {approved && (
            <ChevronRight
              size={18}
              aria-hidden="true"
              className="shrink-0 text-muted-foreground"
            />
          )}
        </button>
      )}
      {open && approved && (
        <ScheduleImportSheet
          userId={user.id}
          newWorkshop={{ currentTitle: getTitle(), pick: initialPick }}
          onAdd={use}
          onClose={close}
        />
      )}
    </>
  );
}
