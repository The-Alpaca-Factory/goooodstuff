import { useEffect, useRef, useState, type RefObject } from 'react';
import { useSelector } from '@tanstack/react-form';
import {
  CircleCheck,
  CirclePlay,
  Link2,
  LoaderCircle,
  Trash2,
} from 'lucide-react';
import { resolveTikTokShortLink } from '../../services/listingVideoService';
import type { ListingVideo } from '../../../shared/types';
import {
  LISTING_VIDEO_ERROR,
  listingVideoPlatformName,
  parseListingVideoUrl,
} from '../../../shared/utils/listingVideo';
import { ListingVideoPlayer } from '../listing/ListingVideoPlayer';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from './useListingForm';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';
import { hostErrorText } from '../../i18n/hostText';

interface ListingVideoSectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  form: ListingFormApi;
  variant?: 'default' | 'wizard';
}

type LinkStatus =
  | { kind: 'idle' }
  | { kind: 'resolving' }
  | { kind: 'error'; message: string };

export function ListingVideoSection({
  sectionRef,
  form,
  variant = 'default',
}: ListingVideoSectionProps) {
  const { t } = useHostListingTranslation();
  const video = useSelector(form.store, (state) => state.values.video);
  const [status, setStatus] = useState<LinkStatus>({ kind: 'idle' });
  const [previewing, setPreviewing] = useState<string | null>(null);
  // Only the newest link may set the video: an older short-link check can finish later
  const latestUrl = useRef('');
  const resolveTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(resolveTimer.current), []);

  const setVideo = (next: ListingVideo | null) =>
    form.setFieldValue('video', next, { dontValidate: true });

  const applyUrl = (url: string, showInvalid: boolean) => {
    latestUrl.current = url;
    window.clearTimeout(resolveTimer.current);
    setPreviewing(null);
    const parsed = parseListingVideoUrl(url);
    if (parsed.kind !== 'invalid') clearListingErrors(form, 'videoUrl');

    if (parsed.kind === 'empty') {
      setVideo(null);
      setStatus({ kind: 'idle' });
    } else if (parsed.kind === 'video') {
      setVideo(parsed.video);
      setStatus({ kind: 'idle' });
    } else if (parsed.kind === 'tiktokShortLink') {
      setVideo(null);
      setStatus({ kind: 'resolving' });
      resolveTimer.current = window.setTimeout(async () => {
        const result = await resolveTikTokShortLink(parsed.url);
        if (latestUrl.current !== url) return;
        if (result.video) {
          setVideo(result.video);
          setStatus({ kind: 'idle' });
        } else {
          setStatus({ kind: 'error', message: result.error });
        }
      }, 400);
    } else {
      setVideo(null);
      setStatus(
        showInvalid
          ? { kind: 'error', message: LISTING_VIDEO_ERROR }
          : { kind: 'idle' },
      );
    }
  };

  const videoKey = video ? `${video.platform}:${video.id}` : null;
  const isWizard = variant === 'wizard';

  return (
    <section ref={sectionRef} className={isWizard ? 'space-y-4' : 'space-y-3'}>
      {!isWizard && (
        <>
          <div className="flex items-baseline justify-between">
            <h2 className="gs-title text-[24px] text-foreground">
              {t('video.title')}
            </h2>
            <span className="text-[11px] font-semibold text-muted-foreground">
              {t('optional')}
            </span>
          </div>
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            {t('video.intro')}
          </p>
        </>
      )}

      <form.Field name="videoUrl">
        {(field) => {
          const submitError = fieldError(field.state.meta.errors);
          const message =
            status.kind === 'error'
              ? hostErrorText(status.message)
              : submitError;
          return (
            <div className={isWizard ? 'space-y-1' : undefined}>
              <label
                htmlFor="host-listing-video"
                className={
                  isWizard
                    ? 'block text-[14px] font-medium leading-[18px] text-foreground'
                    : 'text-[13px] font-semibold text-foreground'
                }
              >
                {isWizard ? t('wizard.photos.videoLabel') : t('video.link')}
              </label>
              <div className={isWizard ? 'relative' : 'relative mt-1.5'}>
                {!isWizard && (
                  <Link2
                    size={16}
                    className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                )}
                <input
                  id="host-listing-video"
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  value={field.state.value}
                  onChange={(e) => {
                    const next = e.target.value;
                    // A paste arrives in one change, so its result shows at once; typing waits for blur
                    const pasted =
                      Math.abs(next.length - field.state.value.length) > 1;
                    field.setValue(next, { dontValidate: true });
                    applyUrl(next, pasted);
                  }}
                  onBlur={() => applyUrl(field.state.value, true)}
                  placeholder={
                    isWizard
                      ? t('wizard.photos.videoPlaceholder')
                      : t('video.placeholder')
                  }
                  aria-invalid={Boolean(message)}
                  aria-describedby="host-listing-video-status"
                  className={
                    isWizard
                      ? `h-12 w-full rounded-[16px] border bg-background px-4 text-[14px] leading-[21px] text-foreground placeholder:text-muted-foreground focus:outline-none ${
                          message
                            ? 'border-destructive focus:border-destructive'
                            : 'border-border focus:border-ink'
                        }`
                      : `w-full rounded-2xl border bg-background py-3 pr-4 pl-10 text-[14px] font-medium text-foreground placeholder:text-muted-foreground/65 focus:outline-none ${
                          message
                            ? 'border-destructive focus:border-destructive'
                            : 'border-border focus:border-ink'
                        }`
                  }
                />
              </div>
              <div
                id="host-listing-video-status"
                aria-live="polite"
                className={
                  isWizard
                    ? 'min-h-[18px] text-[12px] leading-[18px]'
                    : 'mt-1.5 min-h-[18px] text-[12px] font-semibold'
                }
              >
                {message ? (
                  <p
                    role="alert"
                    data-field-error
                    className="font-semibold text-destructive"
                  >
                    {message}
                  </p>
                ) : status.kind === 'resolving' ? (
                  <p className="flex items-center gap-1.5 font-semibold text-muted-foreground">
                    <LoaderCircle
                      size={14}
                      className="animate-spin"
                      aria-hidden="true"
                    />
                    {t('video.checking')}
                  </p>
                ) : video && field.state.value.trim() ? (
                  <p className="flex items-center gap-1.5 font-semibold text-success-foreground">
                    <CircleCheck size={14} aria-hidden="true" />
                    {video.platform === 'tiktok'
                      ? t('video.foundTikTok')
                      : t('video.foundReel')}
                  </p>
                ) : isWizard ? (
                  <p className="text-muted-foreground">
                    {t('wizard.photos.videoHelper')}
                  </p>
                ) : null}
              </div>
            </div>
          );
        }}
      </form.Field>

      {video && videoKey && (
        <div className="flex flex-col items-center gap-2.5">
          <div className="aspect-[9/16] w-[200px] overflow-hidden rounded-[20px] bg-ink">
            {previewing === videoKey ? (
              <ListingVideoPlayer video={video} />
            ) : (
              <button
                type="button"
                onClick={() => setPreviewing(videoKey)}
                className="flex h-full w-full flex-col items-center justify-center gap-3 text-ink-foreground"
              >
                <CirclePlay
                  size={52}
                  strokeWidth={1.6}
                  className="text-brand"
                  aria-hidden="true"
                />
                <span className="text-[16px] font-bold">
                  {t('video.watchOn', {
                    platform: listingVideoPlatformName(video.platform),
                  })}
                </span>
                <span className="text-[12px] text-ink-foreground/70">
                  {t('video.tapPreview')}
                </span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              form.setFieldValue('videoUrl', '', { dontValidate: true });
              applyUrl('', false);
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-background px-4 text-[14px] font-semibold text-foreground transition hover:bg-secondary active:scale-[0.98]"
          >
            <Trash2 size={16} aria-hidden="true" />
            {t('video.remove')}
          </button>
        </div>
      )}
    </section>
  );
}
