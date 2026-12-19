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
import type { ListingVideo } from '../../types';
import {
  LISTING_VIDEO_ERROR,
  listingVideoPlatformName,
  parseListingVideoUrl,
} from '../../utils/listingVideo';
import { ListingVideoPlayer } from '../listing/ListingVideoPlayer';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from './useListingForm';

interface ListingVideoSectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  form: ListingFormApi;
}

type LinkStatus =
  | { kind: 'idle' }
  | { kind: 'resolving' }
  | { kind: 'error'; message: string };

export function ListingVideoSection({
  sectionRef,
  form,
}: ListingVideoSectionProps) {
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

  return (
    <section ref={sectionRef} className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="gs-title text-[24px] text-foreground">Listing video</h2>
        <span className="text-[11px] font-semibold text-muted-foreground">
          Optional
        </span>
      </div>
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Paste a public TikTok video or Instagram Reel link. It must be about
        this Listing.
      </p>
      <form.Field name="videoUrl">
        {(field) => {
          const submitError = fieldError(field.state.meta.errors);
          const message =
            status.kind === 'error' ? status.message : submitError;
          return (
            <div>
              <label
                htmlFor="host-listing-video"
                className="text-[13px] font-semibold text-foreground"
              >
                Video link
              </label>
              <div className="relative mt-1.5">
                <Link2
                  size={16}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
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
                  placeholder="https://www.tiktok.com/@… or instagram.com/reel/…"
                  aria-invalid={Boolean(message)}
                  aria-describedby="host-listing-video-status"
                  className={`w-full rounded-2xl border bg-white py-3 pl-10 pr-4 text-[14px] font-medium text-foreground placeholder:text-muted-foreground/65 focus:outline-none ${
                    message
                      ? 'border-destructive focus:border-destructive'
                      : 'border-border focus:border-[var(--ink)]'
                  }`}
                />
              </div>
              <div
                id="host-listing-video-status"
                aria-live="polite"
                className="mt-1.5 min-h-[18px] text-[12px] font-semibold"
              >
                {message ? (
                  <p className="text-destructive">{message}</p>
                ) : status.kind === 'resolving' ? (
                  <p className="flex items-center gap-1.5 text-muted-foreground">
                    <LoaderCircle
                      size={14}
                      className="animate-spin"
                      aria-hidden="true"
                    />
                    Checking the TikTok link…
                  </p>
                ) : video && field.state.value.trim() ? (
                  <p className="flex items-center gap-1.5 text-success-foreground">
                    <CircleCheck size={14} aria-hidden="true" />
                    {video.platform === 'tiktok'
                      ? 'TikTok video'
                      : 'Instagram Reel'}{' '}
                    found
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
                  Watch on {listingVideoPlatformName(video.platform)}
                </span>
                <span className="text-[12px] text-ink-foreground/70">
                  Tap to preview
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
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-white px-4 text-[14px] font-semibold text-foreground transition hover:bg-secondary active:scale-[0.98]"
          >
            <Trash2 size={16} aria-hidden="true" />
            Remove video
          </button>
        </div>
      )}
    </section>
  );
}
