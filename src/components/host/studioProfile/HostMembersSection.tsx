import { Plus } from 'lucide-react';
import type { StudioHostMember } from '../../../../shared/types';
import { HOST_BIO_MAX_LENGTH } from '../../../utils/studioProfile';
import { useHostStudioTranslation } from '../../../i18n/useHostStudioTranslation';
import type { StartUpload } from '../useUploadTracker';
import { PhotoUploadCard } from './PhotoUploadCard';

export interface HostMembersSectionProps {
  hosts: StudioHostMember[];
  ownerId: string | undefined;
  startUpload: StartUpload;
  disabled?: boolean;
  error?: string;
  onChange: (next: StudioHostMember[]) => void;
}

export function HostMembersSection({
  hosts,
  ownerId,
  startUpload,
  disabled = false,
  error,
  onChange,
}: HostMembersSectionProps) {
  const { t } = useHostStudioTranslation();

  const updateHost = (index: number, patch: Partial<StudioHostMember>) => {
    const next = hosts.map((item, idx) =>
      idx === index ? { ...item, ...patch } : item,
    );
    onChange(next);
  };

  const addHost = () => {
    const nextHost: StudioHostMember = {
      id: `host-${Date.now()}-${hosts.length}`,
      name: '',
      bio: '',
      photoUrl: '',
      isOwner: false,
    };
    onChange([...hosts, nextHost]);
  };

  const removeHost = (index: number) => {
    onChange(hosts.filter((_, idx) => idx !== index));
  };

  return (
    <div className="space-y-4">
      {hosts.map((host, idx) => {
        const isOwnerCard = Boolean(host.isOwner) || idx === 0;
        const bioLength = host.bio.length;
        const bioOverLimit = bioLength > HOST_BIO_MAX_LENGTH;

        return (
          <div
            key={host.id || idx}
            className="flex flex-col gap-3 rounded-[24px] border border-border bg-card p-4"
          >
            <PhotoUploadCard
              photoUrl={host.photoUrl ?? ''}
              ownerId={ownerId}
              variant="host"
              title={t('profile.hostSection.photoTitle')}
              emptyHint={t('profile.hostSection.photoEmptyHint')}
              selectedHint={t('profile.hostSection.photoSelectedHint')}
              uploadLabel={t('profile.studioPhoto.upload')}
              changeLabel={t('profile.studioPhoto.change')}
              uploadingLabel={t('profile.studioPhoto.uploading')}
              startUpload={startUpload}
              disabled={disabled}
              onUploaded={(url) => updateHost(idx, { photoUrl: url })}
            />

            <div>
              <label
                htmlFor={`studio-host-name-${idx}`}
                className="mb-1.5 block text-[13px] font-semibold text-foreground"
              >
                {isOwnerCard
                  ? t('profile.hostSection.ownerNameLabel')
                  : t('profile.hostSection.hostNameLabel')}
              </label>
              <input
                id={`studio-host-name-${idx}`}
                type="text"
                value={host.name}
                onChange={(e) => updateHost(idx, { name: e.target.value })}
                placeholder={t('profile.hostSection.namePlaceholder')}
                className="h-[48px] w-full rounded-[16px] border border-border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:border-2 focus:border-ink/60 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor={`studio-host-bio-${idx}`}
                className="mb-1.5 block text-[13px] font-semibold text-foreground"
              >
                {isOwnerCard
                  ? t('profile.hostSection.aboutLabel')
                  : t('profile.hostSection.aboutShortLabel')}
              </label>
              <div className="relative">
                <textarea
                  id={`studio-host-bio-${idx}`}
                  value={host.bio}
                  onChange={(e) => updateHost(idx, { bio: e.target.value })}
                  placeholder={t('profile.hostSection.aboutPlaceholder')}
                  aria-invalid={bioOverLimit}
                  className={`min-h-[120px] w-full resize-none rounded-[16px] border bg-card px-3.5 pb-7 pt-3 text-[14px] leading-relaxed text-foreground placeholder:text-muted-foreground/80 transition focus:outline-none ${
                    bioOverLimit
                      ? 'border-destructive focus:border-destructive'
                      : 'border-border focus:border-2 focus:border-ink/60'
                  }`}
                />
                <span
                  className={`pointer-events-none absolute bottom-2.5 right-3.5 text-[11px] font-medium tabular-nums ${
                    bioOverLimit ? 'text-destructive' : 'text-muted-foreground'
                  }`}
                >
                  {bioLength}/{HOST_BIO_MAX_LENGTH}
                </span>
              </div>
            </div>

            {!isOwnerCard && (
              <button
                type="button"
                onClick={() => removeHost(idx)}
                disabled={disabled}
                className="cursor-pointer self-end py-1 text-sm font-bold uppercase tracking-[0.08em] text-destructive transition hover:opacity-75 active:scale-95 disabled:opacity-50"
              >
                {t('profile.hostSection.removeHost')}
              </button>
            )}
          </div>
        );
      })}

      {error && (
        <p role="alert" className="text-[12.5px] font-medium text-destructive">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={addHost}
        disabled={disabled}
        className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 text-xs font-bold uppercase tracking-[0.08em] text-success-foreground transition hover:opacity-80 active:scale-95 disabled:opacity-50"
      >
        <Plus size={15} strokeWidth={2.5} aria-hidden="true" />
        <span>{t('profile.hostSection.addHost')}</span>
      </button>
    </div>
  );
}
