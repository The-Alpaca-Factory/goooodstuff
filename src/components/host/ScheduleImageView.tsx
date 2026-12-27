import { Suspense, useEffect, useRef, useState, type RefObject } from 'react';
import { useScheduleImages } from '../../hooks/useScheduleImages';
import { useSchedulePhoto } from '../../hooks/useSchedulePhoto';
import { lazyPage } from '../../i18n/lazyPage';
import { useScheduleStyle } from '../../hooks/useScheduleStyle';
import { useScheduleRange } from '../../hooks/useScheduleRange';
import { useHostDashboardTranslation } from '../../i18n/useHostDashboardTranslation';
import { useLanguage } from '../../i18n/useLanguage';
import { track } from '../../services/analytics';
import { triggerDownload } from '../../utils/browserActions';
import {
  periodTitle,
  type ScheduleImageInput,
} from '../../utils/scheduleImage';
import { DEFAULT_STYLE, lookOf } from '../../utils/scheduleStyle';
import {
  groupScheduleDays,
  upcomingSessions,
  type ScheduleRange,
} from '../../utils/scheduleText';
import { schedulePhotos } from '../../utils/schedulePhotos';
import { SchedulePhotoPicker } from './SchedulePhotoPicker';
import { ScheduleRangeFields } from './ScheduleRangeFields';

// Loaded only when the Host customizes
const ScheduleStyleEditor = lazyPage(() => import('./ScheduleStyleEditor'));

// Long enough to skip most steps of a slider, and short enough to feel direct
const EDIT_WAIT_MS = 120;

// Browsers can drop downloads that start in the same moment
const DOWNLOAD_GAP_MS = 250;

export default function ScheduleImageView({
  slug,
  studioId,
  userId,
  editing,
  onEditing,
  cancelEditor,
  onFocusLost,
}: {
  slug: string;
  studioId: string;
  userId: string;
  // The sheet around this view makes room for the editor, and asks it before it closes
  editing: boolean;
  onEditing: (editing: boolean) => void;
  cancelEditor: RefObject<(() => void) | null>;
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
  const saved = useScheduleStyle(userId, studioId, editing);
  const { style, setStyle } = saved;
  const { design } = style;
  const [title, setTitle] = useState('');
  const [hidden, setHidden] = useState<string[]>([]);
  // How everything was when the editor opened
  const before = useRef<{ choices: string; restore: () => void } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<
    { kind: 'changed' } | { kind: 'downloaded'; key: string } | null
  >(null);

  const { photos, photo, select, addUpload, snapshot } = useSchedulePhoto(
    schedule && range && !saved.loading
      ? schedulePhotos(schedule, range, now)
      : null,
    style.noPhoto,
  );

  // Everything an image shows, so a change in any of it makes new images
  const keyFor = (dates: ScheduleRange, at: Date): string | null => {
    if (!schedule) return null;
    const shown = {
      ...schedule,
      listings: schedule.listings.filter(
        ({ slug: own }) => !hidden.includes(own),
      ),
    };
    const days = groupScheduleDays(shown, dates, language, at)
      .map((day) => ({
        ...day,
        sessions: day.sessions
          .filter(({ full }) => style.showFull || !full)
          // A ฿ that is not shown would still load the Thai fonts
          .map((session) =>
            style.showPrices ? session : { ...session, price: '' },
          ),
      }))
      .filter((day) => day.sessions.length > 0);
    if (days.length === 0) return null;
    const input: ScheduleImageInput = {
      design,
      style,
      title,
      studioName: schedule.studio.name,
      neighborhood: schedule.studio.neighborhood,
      photo: photo?.url ?? null,
      range: dates,
      days,
      language,
      labels: {
        full: t('scheduleShare.full'),
        more: t('scheduleShare.more', { n: '#' }),
      },
    };
    return JSON.stringify(input);
  };
  const key = range && !saved.loading ? keyFor(range, now) : null;
  const {
    images,
    latest,
    failed: drawFailed,
    photoFailed,
    retry: redraw,
  } = useScheduleImages(key, `${slug}-schedule`, editing ? EDIT_WAIT_MS : 0);

  const choices = JSON.stringify([style, title, hidden, photo?.url ?? null]);
  const closeEditor = () => {
    before.current = null;
    setConfirming(false);
    onEditing(false);
  };
  const drop = () => {
    before.current?.restore();
    closeEditor();
  };
  const cancel = () => {
    if (confirming) setConfirming(false);
    else if (before.current?.choices === choices) drop();
    else setConfirming(true);
  };
  useEffect(() => {
    cancelEditor.current = editing ? cancel : null;
    return () => {
      cancelEditor.current = null;
    };
  });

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

  if (!schedule || !range || saved.loading) {
    return (
      <p role="status" className="mt-4 text-[13px] text-muted-foreground">
        {t('scheduleShare.loading')}
      </p>
    );
  }

  if (editing) {
    const inRange = new Set(
      upcomingSessions(schedule, now)
        .filter(
          ({ session }) =>
            session.dateIso >= range.from && session.dateIso <= range.to,
        )
        .map(({ listing }) => listing.slug),
    );
    return (
      <Suspense
        fallback={
          <p role="status" className="m-auto text-[13px] text-muted-foreground">
            {t('scheduleShare.loading')}
          </p>
        }
      >
        <ScheduleStyleEditor
          style={style}
          onStyle={setStyle}
          title={title}
          period={periodTitle(range.from, range.to, language)}
          onTitle={setTitle}
          listings={schedule.listings.filter(({ slug: own }) =>
            inRange.has(own),
          )}
          hidden={hidden}
          onHidden={setHidden}
          photos={photos}
          photo={photo?.url ?? null}
          onPhoto={select}
          onUpload={addUpload}
          images={latest}
          making={key !== null && !images && !drawFailed}
          failed={drawFailed ? (photoFailed ? 'photo' : 'image') : null}
          onRetry={redraw}
          canSave={saved.canSave}
          onSave={async () => {
            // With no photo to choose, "No photo" was not a choice
            const noPhoto = photos.length > 0 ? !photo : style.noPhoto;
            await saved.save({ ...style, note: style.note.trim(), noPhoto });
            closeEditor();
          }}
          onReset={() => {
            setStyle(DEFAULT_STYLE);
            setTitle('');
            setHidden([]);
          }}
          onCancel={cancel}
          confirming={confirming}
          onKeepEditing={() => setConfirming(false)}
          onDrop={drop}
        />
      </Suspense>
    );
  }

  const openEditor = () => {
    setNotice(null);
    const restorePhoto = snapshot();
    before.current = {
      choices,
      restore: () => {
        setStyle(style);
        setTitle(title);
        setHidden(hidden);
        restorePhoto();
      },
    };
    // Marks this style as the one to edit, not an older one from before a retry
    setStyle(style);
    onEditing(true);
  };

  const download = (made: NonNullable<typeof images>, madeKey: string) => {
    made.forEach(({ url, file }, i) => {
      if (i === 0) triggerDownload(url, file.name);
      else {
        setTimeout(() => triggerDownload(url, file.name), i * DOWNLOAD_GAP_MS);
      }
    });
    setNotice({ kind: 'downloaded', key: madeKey });
    track('schedule_image_shared', {
      design,
      photo: photo?.kind ?? 'none',
      look: lookOf(style),
      images: made.length,
      result: 'downloaded',
    });
  };

  const handleShare = () => {
    if (!key || !images) return;
    // A Session can have started since the images were made
    const at = new Date();
    if (keyFor(rangeAt(at)!, at) !== key) {
      onFocusLost();
      setNow(at);
      setNotice({ kind: 'changed' });
      return;
    }
    setNotice(null);
    const files = images.map((image) => image.file);
    if (!navigator.share || !navigator.canShare?.({ files })) {
      download(images, key);
      return;
    }
    // Nothing may run before this call, or Safari refuses it
    navigator.share({ files }).then(
      () =>
        track('schedule_image_shared', {
          design,
          photo: photo?.kind ?? 'none',
          look: lookOf(style),
          images: files.length,
          result: 'shared',
        }),
      (error: unknown) => {
        const { name } = error as DOMException;
        // The Host closed the share menu, or one is already open
        if (name === 'AbortError' || name === 'InvalidStateError') return;
        download(images, key);
      },
    );
  };

  const downloaded = notice?.kind === 'downloaded' && notice.key === key;

  return (
    <div className="mt-4">
      <ScheduleRangeFields
        today={today}
        range={range}
        picked={picked}
        onPick={(next) => {
          setNotice(null);
          setPicked(next);
        }}
      />
      <div
        role="group"
        aria-label={t('scheduleShare.design')}
        className="mt-3 grid grid-cols-2 gap-1 rounded-full bg-secondary p-1"
      >
        {(['list', 'calendar'] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={design === value}
            onClick={() => {
              setNotice(null);
              setStyle({ ...style, design: value });
            }}
            className={`h-10 rounded-full text-[13px] font-bold text-foreground transition ${design === value ? 'bg-card shadow-sm' : ''}`}
          >
            {t(`scheduleShare.${value}`)}
          </button>
        ))}
      </div>
      {saved.failed && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-secondary py-1 pr-1 pl-3">
          <p role="alert" className="text-[13px] font-semibold text-foreground">
            {t('scheduleShare.styleFailed')}
          </p>
          <button
            type="button"
            disabled={saved.retrying}
            onClick={() => {
              onFocusLost();
              setNotice(null);
              void saved.retry().then(({ data }) => {
                if (data?.noPhoto) select(null);
              });
            }}
            className="h-11 shrink-0 rounded-xl px-3 text-[13px] font-bold text-foreground underline"
          >
            {t('scheduleShare.retry')}
          </button>
        </div>
      )}
      <SchedulePhotoPicker
        action={
          <button
            type="button"
            onClick={openEditor}
            className="-my-3 h-11 shrink-0 text-[13px] font-bold text-foreground underline"
          >
            {t('scheduleShare.customize')}
          </button>
        }
        photos={photos}
        selected={photo?.url ?? null}
        onSelect={(url) => {
          setNotice(null);
          select(url);
        }}
        onUpload={(file) => {
          setNotice(null);
          addUpload(file);
        }}
      />
      <div
        role="region"
        aria-label={t('scheduleShare.imagePreview')}
        tabIndex={0}
        className="mt-3 flex h-[312px] overflow-x-auto rounded-2xl bg-secondary p-3"
      >
        {images ? (
          <ul className="mx-auto flex w-max gap-3">
            {images.map((image) => (
              <li key={image.url} className="shrink-0">
                <img
                  src={image.url}
                  alt={image.alt}
                  // A full image takes about 8 MB of memory once decoded
                  loading="lazy"
                  width={162}
                  height={288}
                  className="h-[288px] w-[162px] rounded-lg border border-border"
                />
              </li>
            ))}
          </ul>
        ) : drawFailed ? (
          <div className="m-auto text-center">
            <p
              role="alert"
              className="text-[13px] font-semibold text-destructive"
            >
              {t(
                photoFailed
                  ? 'scheduleShare.photoFailed'
                  : 'scheduleShare.imageFailed',
              )}
            </p>
            <button
              type="button"
              onClick={() => {
                onFocusLost();
                redraw();
              }}
              className="gs-btn mt-3 bg-ink px-6 text-ink-foreground"
            >
              {t('scheduleShare.retry')}
            </button>
          </div>
        ) : (
          <p role="status" className="m-auto text-[13px] text-muted-foreground">
            {t(
              key
                ? 'scheduleShare.making'
                : hidden.length > 0 || !style.showFull
                  ? 'scheduleShare.nothingToShow'
                  : 'scheduleShare.noSessions',
            )}
          </p>
        )}
      </div>
      <p
        role="status"
        className="mt-2 min-h-5 text-center text-[13px] font-semibold text-foreground"
      >
        {notice?.kind === 'changed' && key && t('scheduleShare.changed')}
        {downloaded && t('scheduleShare.downloaded')}
      </p>
      {downloaded && images && images.length > 1 && (
        <div className="mb-2 text-center">
          <p className="text-[12px] text-muted-foreground">
            {t('scheduleShare.missing')}
          </p>
          <ul className="flex flex-wrap justify-center gap-x-4">
            {images.map((image, i) => (
              <li key={image.url}>
                <a
                  href={image.url}
                  download={image.file.name}
                  className="inline-flex h-10 items-center text-[13px] font-bold text-foreground underline"
                >
                  {t('scheduleShare.saveImage', { number: i + 1 })}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      <button
        type="button"
        onClick={handleShare}
        disabled={!images}
        className="gs-btn mt-2 w-full bg-brand px-6 text-brand-foreground"
      >
        {t('scheduleShare.shareImage')}
      </button>
    </div>
  );
}
