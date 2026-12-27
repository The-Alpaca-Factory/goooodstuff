import { useCallback, useRef, useState } from 'react';
import { Lock, Sparkles } from 'lucide-react';
import { useFeatureFlag } from '../../hooks/useFeatureFlag';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';
import { useAppStore } from '../../store/appStore';
import { useAuthSession } from '../../store/auth';
import { track } from '../../services/analytics';
import type { ListingScheduleConfig } from '../../types';
import { normalizeScheduleConfigForEditor } from '../../utils/scheduleGenerator';
import {
  addImportRows,
  type ImportRow,
} from '../../utils/scheduleImportReview';
import { ScheduleImportSheet } from './ScheduleImportSheet';

interface ScheduleImportProps {
  approved: boolean;
  getSchedule: () => {
    sessionTimes: Record<string, string[]>;
    scheduleConfig: ListingScheduleConfig;
  };
  onChange: (
    sessionTimes: Record<string, string[]>,
    scheduleConfig: ListingScheduleConfig,
  ) => void;
}

export function ScheduleImport({
  approved,
  getSchedule,
  onChange,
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

  const add = (rows: ImportRow[], found: number, reused: boolean) => {
    const { sessionTimes, scheduleConfig } = getSchedule();
    const result = addImportRows(sessionTimes, rows);
    if (result.added > 0) {
      onChange(result.sessionTimes, {
        ...normalizeScheduleConfigForEditor(scheduleConfig),
        mode: 'fixed',
      });
    }
    track('schedule_import_added', {
      reused,
      dates_found: found,
      dates_added: result.added,
      dates_skipped: result.skipped,
    });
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
