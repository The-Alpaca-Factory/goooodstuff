import type { RefObject } from 'react';
import { Link2, MapPin, Repeat } from 'lucide-react';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';
import { useNeighborhoodLabel } from '../../i18n/useLabels';

interface LocationFieldsProps {
  googleMapsInputRef?: RefObject<HTMLInputElement | null>;
  studioHasDefault: boolean;
  studioName?: string;
  studioNeighborhood?: string;
  studioMeetingPoint?: string | null;
  studioGoogleMapsUrl?: string | null;
  studioMeetingNote?: string | null;
  useStudioLocation: boolean;
  googleMapsUrl: string;
  meetingNote: string;
  saveAsStudioDefault: boolean;
  googleMapsUrlError?: string;
  onToggleUseStudioLocation: (useStudio: boolean) => void;
  onChangeGoogleMapsUrl: (value: string) => void;
  onChangeMeetingNote: (value: string) => void;
  onToggleSaveAsStudioDefault: (save: boolean) => void;
}

export function LocationFields({
  googleMapsInputRef,
  studioHasDefault,
  studioName,
  studioNeighborhood,
  studioMeetingPoint,
  studioGoogleMapsUrl,
  studioMeetingNote,
  useStudioLocation,
  googleMapsUrl,
  meetingNote,
  saveAsStudioDefault,
  googleMapsUrlError,
  onToggleUseStudioLocation,
  onChangeGoogleMapsUrl,
  onChangeMeetingNote,
  onToggleSaveAsStudioDefault,
}: LocationFieldsProps) {
  const { t } = useHostListingTranslation();
  const neighborhoodName = useNeighborhoodLabel();
  const showingStudioCard = studioHasDefault && useStudioLocation;

  if (showingStudioCard) {
    return (
      <div className="space-y-3">
        <div className="rounded-3xl border border-border bg-secondary/45 p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-brand/20 px-2.5 py-0.5 text-[11px] font-extrabold text-brand-foreground">
                <MapPin size={12} aria-hidden="true" />
                <span>{t('location.atStudio')}</span>
              </div>
              <p className="mt-2 text-[14px] font-bold text-foreground">
                {studioName || t('location.yourStudio')}
                {studioNeighborhood
                  ? ` · ${neighborhoodName(studioNeighborhood)}`
                  : ''}
              </p>
              {studioMeetingPoint && (
                <p className="mt-0.5 text-[13px] text-foreground/85">
                  {studioMeetingPoint}
                </p>
              )}
              {studioGoogleMapsUrl && (
                <p className="mt-1 truncate text-[12px] text-muted-foreground">
                  {studioGoogleMapsUrl}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => onToggleUseStudioLocation(false)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-[11.5px] font-bold text-foreground transition hover:border-[var(--ink)]/40 active:scale-95"
            >
              <Repeat size={12} aria-hidden="true" />
              <span>{t('location.different')}</span>
            </button>
          </div>
        </div>

        <div>
          <label
            htmlFor="host-arrival-directions"
            className="mb-1.5 block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
          >
            {t('location.arrival')}
          </label>
          <input
            id="host-arrival-directions"
            type="text"
            value={meetingNote}
            onChange={(e) => onChangeMeetingNote(e.target.value)}
            placeholder={
              studioMeetingNote?.trim()
                ? t('location.studioDefault', { note: studioMeetingNote })
                : t('location.arrivalPlaceholder')
            }
            aria-label={t('location.arrivalLabel')}
            className="h-12 w-full rounded-2xl border border-border bg-card px-4 text-[13.5px] text-foreground placeholder:text-muted-foreground/70 focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {studioHasDefault && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-secondary/45 px-3.5 py-2.5">
          <span className="text-[12.5px] font-semibold text-foreground">
            {t('location.different')}
          </span>
          <button
            type="button"
            onClick={() => onToggleUseStudioLocation(true)}
            className="rounded-full border border-border bg-card px-3 py-1 text-[11.5px] font-bold text-foreground transition hover:border-[var(--ink)]/40 active:scale-95"
          >
            {t('location.useStudio')}
          </button>
        </div>
      )}

      <div>
        <div className="flex items-baseline justify-between gap-2">
          <label
            htmlFor="host-google-maps-url"
            className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
          >
            {t('location.mapsLink')} <span className="text-destructive">*</span>
          </label>
          <span className="text-[11px] font-medium text-muted-foreground">
            {t('requiredToPublish')}
          </span>
        </div>
        <div className="relative mt-1.5">
          <Link2
            size={16}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            ref={googleMapsInputRef}
            id="host-google-maps-url"
            type="url"
            inputMode="url"
            value={googleMapsUrl}
            onChange={(e) => onChangeGoogleMapsUrl(e.target.value)}
            placeholder="https://maps.app.goo.gl/..."
            aria-invalid={Boolean(googleMapsUrlError)}
            aria-describedby={
              googleMapsUrlError
                ? 'host-google-maps-url-error'
                : 'host-google-maps-url-hint'
            }
            className={`h-13 w-full rounded-2xl border bg-card pl-10 pr-4 text-[14px] text-foreground placeholder:text-muted-foreground/70 focus:outline-none ${
              googleMapsUrlError
                ? 'border-destructive focus:border-destructive'
                : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
            }`}
          />
        </div>
        {googleMapsUrlError ? (
          <p
            id="host-google-maps-url-error"
            role="alert"
            className="mt-1.5 text-[12px] font-semibold text-destructive"
          >
            {googleMapsUrlError}
          </p>
        ) : (
          <p
            id="host-google-maps-url-hint"
            className="mt-1.5 text-[12px] text-muted-foreground"
          >
            {t('location.mapsHint')}
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor="host-arrival-directions"
          className="mb-1.5 block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
        >
          {t('location.arrival')}
        </label>
        <input
          id="host-arrival-directions"
          type="text"
          value={meetingNote}
          onChange={(e) => onChangeMeetingNote(e.target.value)}
          placeholder={t('location.arrivalPlaceholder')}
          aria-label={t('location.arrivalLabel')}
          className="h-12 w-full rounded-2xl border border-border bg-card px-4 text-[13.5px] text-foreground placeholder:text-muted-foreground/70 focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
        />
      </div>

      {!studioHasDefault && (
        <label
          htmlFor="host-save-studio-default"
          className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-border bg-secondary/40 px-3.5 py-3 text-[13px] font-semibold text-foreground"
        >
          <input
            id="host-save-studio-default"
            type="checkbox"
            checked={saveAsStudioDefault}
            onChange={(e) => onToggleSaveAsStudioDefault(e.target.checked)}
            className="h-4 w-4 rounded border-border accent-[var(--ink)]"
          />
          <span>{t('location.saveDefault')}</span>
        </label>
      )}
    </div>
  );
}
