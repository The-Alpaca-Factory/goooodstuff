import { useRef, useState } from 'react';
import { useScheduleRange } from '../../hooks/useScheduleRange';
import { useHostDashboardTranslation } from '../../i18n/useHostDashboardTranslation';
import { useLanguage } from '../../i18n/useLanguage';
import { track } from '../../services/analytics';
import { copyTextToClipboard } from '../../utils/browserActions';
import { getStudioSchedulePath } from '../../../shared/utils/navigation';
import {
  buildScheduleText,
  groupScheduleDays,
  type ScheduleRange,
} from '../../utils/scheduleText';
import { buildShareUrl } from '../../utils/shareLink';
import { ScheduleRangeFields } from './ScheduleRangeFields';

export function ScheduleTextView({
  slug,
  onFocusLost,
}: {
  slug: string;
  // Called before the focused button goes away or turns off
  onFocusLost: () => void;
}) {
  const { t } = useHostDashboardTranslation();
  const language = useLanguage();
  const {
    schedule,
    failed,
    retry,
    retrying,
    now,
    setNow,
    today,
    range,
    rangeAt,
    picked,
    setPicked,
  } = useScheduleRange(slug);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [copy, setCopy] = useState<(ScheduleRange & { ok: boolean }) | null>(
    null,
  );

  if (failed) {
    return (
      <div className="mt-4">
        <p role="alert" className="text-[13px] font-semibold text-destructive">
          {t('scheduleShare.loadFailed')}
        </p>
        <button
          type="button"
          onClick={() => {
            onFocusLost();
            void retry();
          }}
          disabled={retrying}
          className="gs-btn mt-4 w-full bg-ink px-6 text-ink-foreground"
        >
          {t('scheduleShare.retry')}
        </button>
      </div>
    );
  }

  if (!schedule || !range) {
    return (
      <p role="status" className="mt-4 text-[13px] text-muted-foreground">
        {t('scheduleShare.loading')}
      </p>
    );
  }

  const textFor = (dates: ScheduleRange, at: Date) => {
    const days = groupScheduleDays(schedule, dates, language, at);
    if (days.length === 0) return null;
    return buildScheduleText({
      studioName: schedule.studio.name,
      range: dates,
      days,
      url: buildShareUrl(
        getStudioSchedulePath(schedule.studio.slug),
        window.location.origin,
        import.meta.env.BASE_URL,
      ),
      language,
      labels: {
        full: t('scheduleShare.full'),
        book: t('scheduleShare.book'),
      },
    });
  };
  const text = textFor(range, now);
  const result =
    copy && copy.from === range.from && copy.to === range.to ? copy : null;

  const handleCopy = async () => {
    // A Session can have started since the last render
    const at = new Date();
    const dates = rangeAt(at)!;
    const fresh = textFor(dates, at);
    setNow(at);
    setCopy(null);
    if (!fresh) {
      onFocusLost();
      return;
    }
    // The write must start directly after the tap, or Safari refuses it
    const ok = await copyTextToClipboard(fresh);
    // The fallback copy takes the focus out of the sheet
    buttonRef.current?.focus();
    setCopy({ ...dates, ok });
    if (ok) track('schedule_text_copied', { target: 'studio' });
  };

  const handlePick = (next: Partial<ScheduleRange>) => {
    if (
      (next.from ?? range.from) !== range.from ||
      (next.to ?? range.to) !== range.to
    ) {
      setCopy(null);
    }
    setPicked(next);
  };

  return (
    <div className="mt-4">
      <ScheduleRangeFields
        today={today}
        range={range}
        picked={picked}
        onPick={handlePick}
      />
      <div
        role="region"
        aria-label={t('scheduleShare.preview')}
        tabIndex={0}
        className="mt-3 max-h-[40dvh] overflow-y-auto rounded-2xl bg-secondary p-4"
      >
        {text ? (
          <p className="select-all whitespace-pre-wrap break-words text-[13px] leading-relaxed text-foreground">
            {text}
          </p>
        ) : (
          <p role="status" className="text-[13px] text-muted-foreground">
            {t('scheduleShare.noSessions')}
          </p>
        )}
      </div>
      <p
        role="status"
        className={`mt-2 min-h-5 text-center text-[13px] font-semibold ${result && !result.ok ? 'text-destructive' : 'text-foreground'}`}
      >
        {result && t(`scheduleShare.${result.ok ? 'copied' : 'copyFailed'}`)}
      </p>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => void handleCopy()}
        disabled={!text}
        className="gs-btn mt-2 w-full bg-brand px-6 text-brand-foreground"
      >
        {t('scheduleShare.copy')}
      </button>
    </div>
  );
}
