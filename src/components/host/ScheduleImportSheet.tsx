import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ImageUp, LoaderCircle, X } from 'lucide-react';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';
import { useLanguage } from '../../i18n/useLanguage';
import { ownRead } from '../../lib/ownRead';
import { queryKeys } from '../../lib/queryKeys';
import { track } from '../../services/analytics';
import {
  fetchAiCredits,
  requestScheduleImport,
  type ScheduleImportError,
  type ScheduleImportResult,
} from '../../services/scheduleImportService';
import { useAuthSession } from '../../store/auth';
import { formatDateShort } from '../../../shared/utils/format';
import { SCHEDULE_MAX_TEXT_LENGTH } from '../../../shared/utils/scheduleImport';
import type { ScheduleImportPayload } from '../../../worker/routes/scheduleImport';
import {
  ImageTooLarge,
  prepareScheduleImage,
} from '../../utils/scheduleImportImage';
import {
  checkImportFile,
  dropPastSessions,
  IMPORT_FILE_TYPES,
  importRows,
  importTitles,
  type ImportRow,
  type LastScheduleImport,
} from '../../utils/scheduleImportReview';

const FOCUSABLE =
  'button:not(:disabled), input:not([type="file"]), textarea, a[href]';

// The Worker waits up to 100 s for the model, and holds the AI Credit until it settles
const SETTLE_MS = 110_000;
const SETTLE_POLL_MS = 5_000;

type Source = 'image' | 'text';
// The Worker's answers, and what the phone refuses before it sends
interface SheetError {
  error:
    | ScheduleImportError
    | 'file_too_large'
    | 'picture_too_large'
    | 'unreadable'
    | 'text_too_long';
  creditsLeft?: number | null;
  resetDate?: string;
  titlesWithoutTime?: string[];
}

export interface ImportChoice {
  // Normalized titles the Host picked
  keys: string[];
  // Only from New Workshop, where the Host can edit it
  title: string;
  // False for a title the Host typed, in the form or in the check step
  fromSchedule: boolean;
}

interface ScheduleImportSheetProps {
  userId: string;
  // Set on New Workshop: the Host picks a workshop, then checks its title and dates
  // `swap` opens at the pick step with the last result, and reads no other schedule
  newWorkshop?: { currentTitle: string; pick?: string; swap?: boolean };
  onAdd: (
    rows: ImportRow[],
    found: number,
    reused: boolean,
    choice: ImportChoice,
  ) => void;
  // Must be stable, or the focus moves on every render
  onClose: () => void;
}

interface Review {
  result: ScheduleImportResult;
  reused: boolean;
}

// Null when no date is left to show
function openResult(
  found: ScheduleImportResult,
  reused: boolean,
  pick?: string,
) {
  const result = reused ? dropPastSessions(found) : found;
  if (result.sessions.length === 0) return null;
  const titles = importTitles(result.sessions);
  const only = titles.length === 1 ? titles[0].key : undefined;
  const picked = titles.some((title) => title.key === pick) ? pick : only;
  return {
    review: { result, reused } satisfies Review,
    picked: new Set(picked ? [picked] : []),
    stage: picked ? ('check' as const) : ('pick' as const),
  };
}

export function ScheduleImportSheet({
  userId,
  newWorkshop,
  onAdd,
  onClose,
}: ScheduleImportSheetProps) {
  const { t } = useHostListingTranslation();
  const language = useLanguage();
  const client = useQueryClient();
  const { getUserId } = useAuthSession();
  const panelRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  // Set while an import is waiting; `sent` once the Worker may hold a credit for it
  const pendingRef = useRef<{ input: Source; sent: boolean } | null>(null);

  const [source, setSource] = useState<Source>('image');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<SheetError | null>(null);
  const [last] = useState(() =>
    client.getQueryData<LastScheduleImport>(
      queryKeys.lastScheduleImport(userId),
    ),
  );
  // "Create" on the screen after a save opens at the check step
  const [first] = useState(() =>
    last && (newWorkshop?.pick || newWorkshop?.swap)
      ? openResult(last, true, newWorkshop.pick)
      : null,
  );
  const [review, setReview] = useState<Review | null>(first?.review ?? null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(
    first?.picked ?? new Set(),
  );
  const [stage, setStage] = useState<'pick' | 'check'>(first?.stage ?? 'pick');
  const [editedTitle, setEditedTitle] = useState<string | null>(null);
  const [ticks, setTicks] = useState<Record<string, boolean>>({});

  const settledBy = () =>
    (client.getQueryData<number>(queryKeys.scheduleImportLeft(userId)) ??
      -SETTLE_MS) + SETTLE_MS;
  const credits = useQuery({
    queryKey: queryKeys.aiCredits(userId),
    queryFn: (context) => ownRead(context, fetchAiCredits),
    staleTime: 0,
    // Reads again until one is made after the left request must have settled
    refetchInterval: (query) =>
      query.state.dataUpdatedAt < settledBy() ? SETTLE_POLL_MS : false,
  });
  const unsettled = credits.dataUpdatedAt < settledBy();
  // A 0 read while a credit may still be held is not yet "no credits"
  const checking = unsettled && credits.data?.left === 0;
  const noCredits = !unsettled && credits.data?.left === 0;
  const resetDate = credits.data
    ? formatDateShort(credits.data.resetDate, language)
    : null;

  const step = review
    ? newWorkshop
      ? stage
      : 'review'
    : waiting
      ? 'waiting'
      : 'input';
  const reviewing = review !== null;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const items = [
        ...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE),
      ];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      // The title has the focus first, and it is not one of the items
      const outside = !items.includes(active as HTMLElement);
      if (e.shiftKey && (active === first || outside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  useEffect(() => {
    titleRef.current?.focus();
  }, [step]);

  const markUnsettled = useCallback(() => {
    if (getUserId() !== userId) return;
    const key = queryKeys.scheduleImportLeft(userId);
    client.setQueryDefaults(key, { gcTime: Infinity });
    client.setQueryData(key, Date.now());
    void client.invalidateQueries({ queryKey: queryKeys.aiCredits(userId) });
  }, [client, getUserId, userId]);

  const abandon = useCallback(() => {
    requestRef.current?.abort();
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;
    track('schedule_import_failed', {
      input: pending.input,
      reason: 'cancelled',
    });
    if (pending.sent) markUnsettled();
  }, [markUnsettled]);

  // Closing the sheet, or leaving the form, cancels the request. Only on unmount, not on each render
  const abandonRef = useRef(abandon);
  useEffect(() => {
    abandonRef.current = abandon;
  }, [abandon]);
  useEffect(() => () => abandonRef.current(), []);

  const showResult = (found: ScheduleImportResult, reused: boolean) => {
    const opened = openResult(found, reused);
    if (!opened) {
      setError({ error: 'only_past' });
      return;
    }
    setPicked(opened.picked);
    setStage(opened.stage);
    setEditedTitle(null);
    setTicks({});
    setError(null);
    setReview(opened.review);
  };

  const send = async () => {
    if (source === 'text' && text.length > SCHEDULE_MAX_TEXT_LENGTH) {
      setError({ error: 'text_too_long' });
      return;
    }
    const controller = new AbortController();
    requestRef.current = controller;
    const pending = { input: source, sent: false };
    pendingRef.current = pending;
    setError(null);
    setWaiting(true);
    track('schedule_import_started', { input: source });

    const fail = (failure: SheetError) => {
      pendingRef.current = null;
      track('schedule_import_failed', {
        input: source,
        reason: failure.error,
      });
      setError(failure);
      setWaiting(false);
    };

    let input: ScheduleImportPayload;
    try {
      input =
        source === 'text'
          ? { kind: 'text', text }
          : { kind: 'image', ...(await prepareScheduleImage(file!)) };
    } catch (cause) {
      if (controller.signal.aborted) return;
      fail({
        error:
          cause instanceof ImageTooLarge ? 'picture_too_large' : 'unreadable',
      });
      return;
    }
    if (controller.signal.aborted) return;

    pending.sent = true;
    const answer = await requestScheduleImport(input, controller.signal);
    void client.invalidateQueries({ queryKey: queryKeys.aiCredits(userId) });
    if (controller.signal.aborted || getUserId() !== userId) return;
    if (!answer.ok) {
      // Without the Worker's word on the credit, it may still be held
      if (
        answer.creditsLeft === undefined &&
        ['connection', 'interrupted', 'import_failed'].includes(answer.error)
      ) {
        markUnsettled();
      }
      fail(answer);
      return;
    }
    const key = queryKeys.lastScheduleImport(userId);
    client.setQueryDefaults(key, { gcTime: Infinity });
    client.setQueryData(key, answer.result);
    pendingRef.current = null;
    track('schedule_import_succeeded', {
      input: source,
      dates_found: answer.result.sessions.length,
    });
    setWaiting(false);
    showResult(answer.result, false);
  };

  const cancel = () => {
    abandon();
    setWaiting(false);
  };

  const chooseFile = (next: File | undefined) => {
    if (!next) return;
    const problem = checkImportFile(next);
    setError(problem ? { error: problem } : null);
    setFile(problem ? null : next);
  };

  const titles = useMemo(
    () => importTitles(review?.result.sessions ?? []),
    [review],
  );
  const rows = useMemo(
    () => importRows(review?.result.sessions ?? [], picked),
    [review, picked],
  );
  const isTicked = (row: ImportRow) => ticks[row.key] ?? !row.reasons.length;
  const ticked = rows.filter(isTicked);
  const workshopTitle =
    editedTitle ??
    (newWorkshop?.currentTitle.trim() ||
      titles.find((title) => title.key === [...picked][0])?.label ||
      '');

  const errorText = (failure: SheetError) => {
    if (failure.error === 'no_ai_credits' && Date.now() < settledBy()) {
      return t('scheduleImport.checking');
    }
    if (failure.error === 'no_ai_credits') {
      const date = failure.resetDate
        ? formatDateShort(failure.resetDate, language)
        : resetDate;
      return date
        ? t('scheduleImport.error.no_ai_credits', { date })
        : t('scheduleImport.error.no_ai_credits_noDate');
    }
    return t(`scheduleImport.error.${failure.error}`);
  };

  const noTimeNote = (names: string[] | undefined) =>
    names?.length ? (
      <p className="mt-2">
        {t('scheduleImport.noTime', { titles: names.join(', ') })}
      </p>
    ) : null;

  const canSend =
    !noCredits &&
    !checking &&
    (source === 'image' ? Boolean(file) : Boolean(text.trim()));

  const primary =
    'w-full rounded-2xl bg-ink px-4 py-3 text-[14px] font-bold text-ink-foreground transition active:scale-[0.99] disabled:opacity-40';
  const secondary =
    'w-full rounded-2xl border border-ink bg-card px-4 py-2.5 text-[13px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.99]';

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-import-title"
    >
      <div className="relative flex h-full w-full max-w-md items-end">
        <button
          type="button"
          tabIndex={-1}
          aria-label={t('common:close')}
          onClick={onClose}
          className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]"
        />
        <div
          ref={panelRef}
          // In review the sticky bar is the bottom edge, and focus must scroll clear of it
          className={`relative z-10 max-h-[90dvh] w-full overflow-y-auto rounded-t-[28px] bg-background px-6 pt-6 shadow-2xl ${
            reviewing
              ? 'scroll-pb-40'
              : 'pb-[max(1.5rem,env(safe-area-inset-bottom))]'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label={t('scheduleImport.close')}
            className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground transition active:scale-95"
          >
            <X size={17} aria-hidden="true" />
          </button>
          <h2
            id="schedule-import-title"
            ref={titleRef}
            tabIndex={-1}
            className="gs-title pr-10 text-[26px] text-foreground outline-none"
          >
            {t(
              step === 'review'
                ? 'scheduleImport.reviewTitle'
                : step === 'check'
                  ? 'scheduleImport.checkTitle'
                  : step === 'pick'
                    ? 'scheduleImport.pickHeading'
                    : newWorkshop
                      ? 'scheduleImport.newTitle'
                      : 'scheduleImport.title',
            )}
          </h2>

          {/* Always mounted: a live region that arrives with its text is often not read out */}
          <p role="status" className="sr-only">
            {step === 'waiting' &&
              `${t('scheduleImport.waiting')} ${t('scheduleImport.waitingHint')} ${t('scheduleImport.cancelNote')}`}
          </p>

          {step === 'input' && (
            <div className="mt-3 space-y-3">
              <div className="rounded-2xl bg-secondary/60 px-4 py-3 text-[13px]">
                {credits.data && !checking ? (
                  <p className="flex flex-wrap justify-between gap-x-3">
                    <span className="font-bold text-foreground">
                      {t('scheduleImport.creditsLeft', {
                        count: credits.data.left,
                      })}
                    </span>
                    <span className="text-muted-foreground">
                      {t('scheduleImport.creditsReset', { date: resetDate! })}
                    </span>
                  </p>
                ) : (
                  <p className="text-muted-foreground">
                    {t(
                      checking
                        ? 'scheduleImport.checking'
                        : credits.isPending
                          ? 'scheduleImport.creditsLoading'
                          : 'scheduleImport.creditsFailed',
                    )}
                  </p>
                )}
              </div>
              <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                {t(
                  newWorkshop
                    ? 'scheduleImport.privacyNew'
                    : 'scheduleImport.privacy',
                )}
              </p>

              <div
                role="group"
                aria-label={t('scheduleImport.source')}
                className="grid grid-cols-2 gap-1 rounded-2xl border border-border bg-secondary/60 p-1"
              >
                {(['image', 'text'] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={source === value}
                    onClick={() => {
                      setSource(value);
                      setError(null);
                    }}
                    className={`rounded-xl px-2 py-2 text-[12px] font-bold transition ${
                      source === value
                        ? 'bg-ink text-ink-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {t(
                      value === 'image'
                        ? 'scheduleImport.picture'
                        : 'scheduleImport.text',
                    )}
                  </button>
                ))}
              </div>

              {source === 'image' ? (
                <div>
                  <input
                    ref={fileRef}
                    type="file"
                    accept={IMPORT_FILE_TYPES.join(',')}
                    className="hidden"
                    onChange={(e) => {
                      chooseFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="flex w-full flex-col items-center gap-1 rounded-3xl border border-dashed border-ink/40 bg-card px-4 py-5 transition hover:bg-secondary active:scale-[0.99]"
                  >
                    <ImageUp size={22} aria-hidden="true" />
                    <span className="text-[13px] font-bold text-foreground">
                      {t(
                        file
                          ? 'scheduleImport.change'
                          : 'scheduleImport.choose',
                      )}
                    </span>
                    <span className="max-w-full break-all text-[12px] text-muted-foreground">
                      {file ? file.name : t('scheduleImport.pictureHint')}
                    </span>
                  </button>
                </div>
              ) : (
                <div>
                  <label htmlFor="schedule-import-text" className="sr-only">
                    {t('scheduleImport.textLabel')}
                  </label>
                  <textarea
                    id="schedule-import-text"
                    rows={6}
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value);
                      setError(null);
                    }}
                    placeholder={t('scheduleImport.textPlaceholder')}
                    className="w-full rounded-2xl border border-border bg-white px-3.5 py-3 text-[14px] text-foreground focus:border-ink focus:outline-none"
                  />
                  <p
                    className={`text-right text-[11px] ${
                      text.length > SCHEDULE_MAX_TEXT_LENGTH
                        ? 'font-bold text-destructive'
                        : 'text-muted-foreground'
                    }`}
                  >
                    {t('scheduleImport.textCount', {
                      count: text.length,
                      max: SCHEDULE_MAX_TEXT_LENGTH,
                    })}
                  </p>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-2xl border border-destructive/40 px-4 py-3 text-[13px] font-semibold text-destructive"
                >
                  <p>{errorText(error)}</p>
                  {noTimeNote(error.titlesWithoutTime)}
                  {error.creditsLeft !== undefined &&
                    error.error !== 'no_ai_credits' && (
                      <p className="mt-2 text-foreground">
                        {t(
                          error.creditsLeft === null
                            ? 'scheduleImport.checkCredits'
                            : 'scheduleImport.notUsed',
                        )}
                      </p>
                    )}
                </div>
              )}
              {noCredits && error?.error !== 'no_ai_credits' && (
                <p
                  id="schedule-import-no-credits"
                  className="text-[13px] font-semibold text-destructive"
                >
                  {t('scheduleImport.error.no_ai_credits', {
                    date: resetDate!,
                  })}
                </p>
              )}

              <button
                type="button"
                onClick={() => void send()}
                disabled={!canSend}
                aria-describedby={
                  noCredits ? 'schedule-import-no-credits' : undefined
                }
                className={primary}
              >
                {t('scheduleImport.read')}
              </button>
              {last && (
                <button
                  type="button"
                  onClick={() => showResult(last, true)}
                  className={secondary}
                >
                  {t('scheduleImport.useLast')}
                  <span className="block text-[11px] font-medium text-muted-foreground">
                    {t('scheduleImport.useLastHint')}
                  </span>
                </button>
              )}
            </div>
          )}

          {step === 'waiting' && (
            <div className="mt-6 space-y-5 text-center">
              <LoaderCircle
                size={34}
                aria-hidden="true"
                className="mx-auto animate-spin text-foreground motion-reduce:animate-none"
              />
              <div>
                <p className="text-[15px] font-bold text-foreground">
                  {t('scheduleImport.waiting')}
                </p>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  {t('scheduleImport.waitingHint')}
                </p>
              </div>
              <p
                id="schedule-import-cancel-note"
                className="text-[13px] text-muted-foreground"
              >
                {t('scheduleImport.cancelNote')}
              </p>
              <button
                type="button"
                onClick={cancel}
                aria-describedby="schedule-import-cancel-note"
                className={secondary}
              >
                {t('scheduleImport.cancel')}
              </button>
            </div>
          )}

          {review && (
            <div className="mt-3 space-y-4">
              {step === 'pick' && (
                <p className="text-[13px] text-muted-foreground">
                  {t('scheduleImport.pickIntro', { count: titles.length })}
                </p>
              )}
              {step !== 'check' && (
                <fieldset className="min-w-0">
                  <legend
                    className={
                      step === 'pick'
                        ? 'sr-only'
                        : 'text-[13px] font-bold text-foreground'
                    }
                  >
                    {t('scheduleImport.titles')}
                  </legend>
                  {titles.length > 1 && (
                    <p className="text-[12px] text-muted-foreground">
                      {t(
                        step === 'pick'
                          ? 'scheduleImport.pickHint'
                          : 'scheduleImport.titlesHint',
                      )}
                    </p>
                  )}
                  <div className="mt-2 space-y-1.5">
                    {titles.map((title) => (
                      <label
                        key={title.key}
                        className="flex cursor-pointer items-center gap-3 rounded-2xl border border-border bg-card px-4 py-2.5 text-[14px] font-semibold text-foreground"
                      >
                        <input
                          type="checkbox"
                          checked={picked.has(title.key)}
                          onChange={() => {
                            const next = new Set(picked);
                            if (!next.delete(title.key)) next.add(title.key);
                            setPicked(next);
                            // An edited title belongs to the workshop picked before
                            setEditedTitle(null);
                          }}
                          className="h-5 w-5 shrink-0 accent-ink"
                        />
                        <span className="min-w-0 flex-1 break-words">
                          {title.label}
                        </span>
                        {step === 'pick' && (
                          <span className="shrink-0 text-[12px] font-medium text-muted-foreground">
                            {t('scheduleImport.dateCount', {
                              count: importRows(
                                review.result.sessions,
                                new Set([title.key]),
                              ).length,
                            })}
                          </span>
                        )}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}

              {step === 'check' && (
                <div>
                  <label
                    htmlFor="schedule-import-workshop"
                    className="text-[13px] font-bold text-foreground"
                  >
                    {t('basics.title')}
                  </label>
                  <input
                    id="schedule-import-workshop"
                    type="text"
                    value={workshopTitle}
                    onChange={(e) => setEditedTitle(e.target.value)}
                    className="mt-1.5 w-full rounded-2xl border border-border bg-white px-3.5 py-3 text-[15px] font-semibold text-foreground focus:border-ink focus:outline-none"
                  />
                </div>
              )}

              {step !== 'pick' &&
                (rows.length > 0 ? (
                  <fieldset className="min-w-0">
                    <legend className="text-[13px] font-bold text-foreground">
                      {t('scheduleImport.dates')}
                    </legend>
                    <ul className="mt-2 space-y-1.5">
                      {rows.map((row) => (
                        <li key={row.key}>
                          <label
                            className={`flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-2.5 ${
                              row.reasons.length
                                ? 'border-brand bg-brand/20'
                                : 'border-border bg-card'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isTicked(row)}
                              onChange={() =>
                                setTicks({
                                  ...ticks,
                                  [row.key]: !isTicked(row),
                                })
                              }
                              className="mt-0.5 h-5 w-5 shrink-0 accent-ink"
                            />
                            <span className="min-w-0 text-[14px] font-semibold text-foreground">
                              {formatDateShort(row.date, language)} · {row.time}
                              {row.reasons.length > 0 && (
                                <span className="block text-[12px] font-medium">
                                  <strong>
                                    {t('scheduleImport.needsCheck')}:
                                  </strong>{' '}
                                  {row.reasons
                                    .map((reason) =>
                                      t(`scheduleImport.reason.${reason}`),
                                    )
                                    .join(', ')}
                                </span>
                              )}
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </fieldset>
                ) : (
                  <p className="text-[13px] text-muted-foreground">
                    {t('scheduleImport.pickTitle')}
                  </p>
                ))}

              <div className="text-[12.5px] text-muted-foreground">
                {noTimeNote(review.result.titlesWithoutTime)}
                {review.result.pastDropped > 0 && (
                  <p className="mt-2">
                    {t('scheduleImport.pastDropped', {
                      count: review.result.pastDropped,
                    })}
                  </p>
                )}
              </div>

              <div className="sticky bottom-0 -mx-6 space-y-2 bg-background px-6 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
                {step === 'pick' ? (
                  <button
                    type="button"
                    disabled={picked.size === 0}
                    onClick={() => setStage('check')}
                    className={primary}
                  >
                    {t('scheduleImport.pickNext')}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={
                      ticked.length === 0 ||
                      (step === 'check' && !workshopTitle.trim())
                    }
                    onClick={() =>
                      onAdd(ticked, rows.length, review.reused, {
                        keys: [...picked],
                        title: workshopTitle.trim(),
                        fromSchedule:
                          editedTitle === null &&
                          !newWorkshop?.currentTitle.trim(),
                      })
                    }
                    className={primary}
                  >
                    {t(
                      step === 'check'
                        ? 'scheduleImport.use'
                        : 'scheduleImport.add',
                      { count: ticked.length },
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (step === 'check' && titles.length > 1) setStage('pick');
                    else if (newWorkshop?.swap) onClose();
                    else setReview(null);
                  }}
                  className={secondary}
                >
                  {t('scheduleImport.back')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
