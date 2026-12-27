import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Lock, Sparkles } from 'lucide-react';
import { useFeatureFlag } from '../../hooks/useFeatureFlag';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';
import { useAppStore } from '../../store/appStore';
import { useAuthSession } from '../../store/auth';
import { queryKeys } from '../../lib/queryKeys';
import { track } from '../../services/analytics';
import type { ListingScheduleConfig } from '../../../shared/types';
import { normalizeScheduleConfigForEditor } from '../../utils/scheduleGenerator';
import {
  addImportRows,
  dropPastSessions,
  importTitles,
  removeImportRows,
  type ImportRow,
  type LastScheduleImport,
} from '../../utils/scheduleImportReview';
import { ImportedNote } from './ImportedNotes';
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
  const enabled = useFeatureFlag('ai-schedule-import');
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
  // Swaps out what the earlier import added
  replaces: boolean;
}

interface ScheduleImportRowProps {
  approved: boolean;
  // False while the form is hidden behind its loading screen
  ready: boolean;
  getTitle: () => string;
  getSchedule: () => ScheduleValues;
  // The dates the form still holds that an import added
  getAdded: () => ImportedDatesRecord['added'];
  onUse: (imported: WorkshopImport) => void;
}

// The note takes the row's place; this stays mounted, so "Create" opens the sheet once per new form
export function ScheduleImportRow({
  approved,
  ready,
  imported,
  getTitle,
  getSchedule,
  getAdded,
  onUse,
}: ScheduleImportRowProps & { imported: { date: string; time: string }[] }) {
  const enabled = useFeatureFlag('ai-schedule-import');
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
  const [swapping, setSwapping] = useState(false);
  const [swaps, setSwaps] = useState(0);
  // The row, or the link in the note that took its place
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

  const hasNote = imported.length > 0;
  // A new key focuses the note again after a swap
  const note = (onChooseAnother?: () => void) => (
    <ImportedNote
      key={swaps}
      rows={imported}
      linkRef={buttonRef}
      onChooseAnother={onChooseAnother}
    />
  );
  if (!enabled || !user) return hasNote ? note() : null;

  const hasOthers = () => {
    const last = client.getQueryData<LastScheduleImport>(key);
    return (
      last !== undefined &&
      importTitles(dropPastSessions(last).sessions).length > 1
    );
  };
  // Where the dates have started there is nothing to swap to; the note takes the focus
  const refuseSwap = () => {
    showToast(t('scheduleImport.swapPast'));
    setOpen(false);
    setSwaps((count) => count + 1);
  };
  const openSheet = (swap: boolean) => {
    setSwapping(swap);
    setOpen(true);
  };

  const use = (
    rows: ImportRow[],
    found: number,
    reused: boolean,
    { keys, title, fromSchedule }: ImportChoice,
  ) => {
    // Keeps the earlier dates when not one of the new ones can be added
    if (swapping && addImportRows({}, rows).added === 0) {
      refuseSwap();
      return;
    }
    const current = getSchedule();
    const replaced = swapping ? getAdded() : [];
    const result = importInto(
      {
        ...current,
        sessionTimes: removeImportRows(current.sessionTimes, replaced),
      },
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
      // Removing alone changes the schedule too
      schedule:
        result.schedule ??
        (replaced.length > 0
          ? {
              sessionTimes: result.sessionTimes,
              scheduleConfig: {
                ...normalizeScheduleConfigForEditor(current.scheduleConfig),
                mode: 'fixed' as const,
              },
            }
          : null),
      replaces: swapping,
    });
    if (swapping) setSwaps((count) => count + 1);
  };

  return (
    <>
      {hasNote ? (
        note(
          approved && hasOthers()
            ? // Time can pass with the link on the screen
              () => (hasOthers() ? openSheet(true) : refuseSwap())
            : undefined,
        )
      ) : (
        <button
          ref={buttonRef}
          type="button"
          // aria-disabled keeps a locked row in the tab order, so its reason can be heard
          aria-disabled={!approved}
          aria-haspopup="dialog"
          onClick={() => approved && openSheet(false)}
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
          newWorkshop={{
            currentTitle: getTitle(),
            pick: initialPick,
            swap: swapping,
          }}
          onAdd={use}
          onClose={close}
        />
      )}
    </>
  );
}
