import { useState } from 'react';
import { useScheduleImages } from '../../hooks/useScheduleImages';
import { useSchedulePhoto } from '../../hooks/useSchedulePhoto';
import { useScheduleRange } from '../../hooks/useScheduleRange';
import { useHostDashboardTranslation } from '../../i18n/useHostDashboardTranslation';
import { useLanguage } from '../../i18n/useLanguage';
import { track } from '../../services/analytics';
import { triggerDownload } from '../../utils/browserActions';
import type {
  ScheduleImageDesign,
  ScheduleImageInput,
} from '../../utils/scheduleImage';
import {
  groupScheduleDays,
  type ScheduleRange,
} from '../../utils/scheduleText';
import { schedulePhotos } from '../../utils/schedulePhotos';
import { SchedulePhotoPicker } from './SchedulePhotoPicker';
import { ScheduleRangeFields } from './ScheduleRangeFields';

// Browsers can drop downloads that start in the same moment
const DOWNLOAD_GAP_MS = 250;

export default function ScheduleImageView({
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
  const [design, setDesign] = useState<ScheduleImageDesign>('list');
  const [notice, setNotice] = useState<
    { kind: 'changed' } | { kind: 'downloaded'; key: string } | null
  >(null);

  const { photos, photo, select, addUpload } = useSchedulePhoto(
    schedule && range ? schedulePhotos(schedule, range, now) : null,
  );

  // Everything an image shows, so a change in any of it makes new images
  const keyFor = (dates: ScheduleRange, at: Date): string | null => {
    if (!schedule) return null;
    const days = groupScheduleDays(schedule, dates, language, at);
    if (days.length === 0) return null;
    const input: ScheduleImageInput = {
      design,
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
  const key = range ? keyFor(range, now) : null;
  const {
    images,
    failed: drawFailed,
    photoFailed,
    retry: redraw,
  } = useScheduleImages(key, `${slug}-schedule`);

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
              setDesign(value);
            }}
            className={`h-10 rounded-full text-[13px] font-bold text-foreground transition ${design === value ? 'bg-card shadow-sm' : ''}`}
          >
            {t(`scheduleShare.${value}`)}
          </button>
        ))}
      </div>
      <SchedulePhotoPicker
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
            {t(key ? 'scheduleShare.making' : 'scheduleShare.noSessions')}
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
