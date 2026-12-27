import { useId, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { useHostDashboardTranslation } from '../../i18n/useHostDashboardTranslation';
import type { SchedulePhoto } from '../../hooks/useSchedulePhoto';

const TILE =
  'relative h-[60px] w-[60px] shrink-0 overflow-hidden rounded-2xl text-[11px] font-semibold text-foreground';
const SELECTED = 'ring-2 ring-ink ring-offset-2 ring-offset-background';

export function SchedulePhotoPicker({
  action,
  photos,
  selected,
  onSelect,
  onUpload,
}: {
  // At the end of the title line
  action?: ReactNode;
  photos: SchedulePhoto[];
  selected: string | null;
  onSelect: (url: string | null) => void;
  onUpload: (file: File) => void;
}) {
  const { t } = useHostDashboardTranslation();
  const titleId = useId();
  // The uploaded photo comes first and has no number
  const firstNumber = photos[0]?.kind === 'upload' ? 0 : 1;

  return (
    <div role="group" aria-labelledby={titleId} className="mt-3">
      <div className="flex items-center justify-between gap-3">
        <h3 id={titleId} className="text-[14px] font-bold text-foreground">
          {t('scheduleShare.addPhoto')}
        </h3>
        {action}
      </div>
      <div className="-mx-1 mt-1 flex gap-1">
        {photos.length > 0 && (
          // The padding keeps the ring of a selected photo from being cut off
          <ul className="flex min-w-0 gap-2 overflow-x-auto p-1">
            {photos.map((photo, i) => (
              <li key={photo.url} className="shrink-0">
                <button
                  type="button"
                  aria-pressed={selected === photo.url}
                  aria-label={
                    photo.kind === 'upload'
                      ? t('scheduleShare.uploadedPhoto')
                      : t('scheduleShare.photo', {
                          number: i + firstNumber,
                          description: photo.alt,
                        })
                  }
                  onClick={() => onSelect(photo.url)}
                  className={`${TILE} block bg-secondary ${selected === photo.url ? SELECTED : ''}`}
                >
                  <img
                    src={photo.url}
                    alt=""
                    // An empty tile instead of the browser's broken-image icon
                    onError={(e) => {
                      e.currentTarget.style.visibility = 'hidden';
                    }}
                    onLoad={(e) => {
                      e.currentTarget.style.visibility = '';
                    }}
                    className="h-full w-full object-cover"
                  />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex shrink-0 gap-2 p-1">
          <label
            className={`${TILE} flex cursor-pointer flex-col items-center justify-center border border-dashed border-muted-foreground focus-within:ring-2 focus-within:ring-ink`}
          >
            <Plus size={18} aria-hidden="true" />
            {t('scheduleShare.uploadPhoto')}
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                // Or the same file cannot be picked again
                e.target.value = '';
                if (file) onUpload(file);
              }}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
          </label>
          <button
            type="button"
            aria-pressed={selected === null}
            onClick={() => onSelect(null)}
            className={`${TILE} border border-border bg-card ${selected === null ? SELECTED : ''}`}
          >
            {t('scheduleShare.noPhoto')}
          </button>
        </div>
      </div>
    </div>
  );
}
