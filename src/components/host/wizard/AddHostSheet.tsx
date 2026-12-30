import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { StudioHostMember } from '../../../../shared/types';
import { HOST_BIO_MAX_LENGTH } from '../../../utils/studioProfile';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import { PhotoUploadCard } from '../studioProfile/PhotoUploadCard';
import { useUploadTracker } from '../useUploadTracker';

export interface AddHostSheetProps {
  open: boolean;
  userId: string;
  isSubmitting?: boolean;
  onClose: () => void;
  onSubmit: (
    member: Omit<StudioHostMember, 'id' | 'isOwner'>,
  ) => Promise<{ error: string | null }>;
}

export function AddHostSheet({
  open,
  userId,
  isSubmitting = false,
  onClose,
  onSubmit,
}: AddHostSheetProps) {
  const { t } = useHostListingTranslation();
  const { isUploading, startUpload } = useUploadTracker();
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const busy = isSubmitting || submitting;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy && !isUploading) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, isUploading, onClose]);

  if (!open) return null;

  const resetAndClose = () => {
    if (busy || isUploading) return;
    setName('');
    setBio('');
    setPhotoUrl('');
    setError(null);
    onClose();
  };

  const handleSubmit = async () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setError(t('wizard.hosts.nameRequired'));
      return;
    }
    if (bio.length > HOST_BIO_MAX_LENGTH || busy || isUploading) return;

    setSubmitting(true);
    setError(null);
    try {
      const result = await onSubmit({
        name: cleanName,
        bio: bio.trim(),
        photoUrl: photoUrl.trim(),
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      setName('');
      setBio('');
      setPhotoUrl('');
      setError(null);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const bioOverLimit = bio.length > HOST_BIO_MAX_LENGTH;
  const submitDisabled = !name.trim() || bioOverLimit || busy || isUploading;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-host-sheet-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) resetAndClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40"
    >
      <div className="flex max-h-[90dvh] w-full max-w-[430px] flex-col gap-4 overflow-y-auto rounded-t-[24px] bg-background px-5 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-xl">
        <div className="flex justify-center">
          <div className="h-1 w-10 rounded-[2px] bg-slate-300" />
        </div>

        <div className="flex items-center justify-between gap-2">
          <h3
            id="add-host-sheet-title"
            className="gs-title text-[24px] leading-none text-foreground"
          >
            {t('wizard.hosts.sheetTitle')}
          </h3>
          <button
            type="button"
            onClick={resetAndClose}
            disabled={busy || isUploading}
            aria-label={t('wizard.hosts.closeSheet')}
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-slate-100 text-foreground transition hover:bg-secondary active:scale-95 disabled:pointer-events-none disabled:opacity-45"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <PhotoUploadCard
          photoUrl={photoUrl}
          ownerId={userId || undefined}
          variant="host"
          title={t('wizard.hosts.photoTitle')}
          emptyHint={t('wizard.hosts.photoSubtitle')}
          selectedHint={t('wizard.hosts.photoSubtitle')}
          uploadLabel={t('wizard.hosts.uploadPhoto')}
          changeLabel={t('wizard.hosts.changePhoto')}
          uploadingLabel={t('wizard.hosts.uploadingPhoto')}
          startUpload={startUpload}
          disabled={busy}
          onUploaded={setPhotoUrl}
        />

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="add-host-name"
              className="text-[14px] font-medium leading-[18px] text-foreground"
            >
              {t('wizard.hosts.nameLabel')}
            </label>
            <input
              id="add-host-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder={t('wizard.hosts.namePlaceholder')}
              disabled={busy}
              className="h-12 w-full rounded-[16px] border border-border bg-background px-4 text-[14px] leading-[21px] text-foreground placeholder:text-muted-foreground focus:border-ink focus:outline-none disabled:opacity-60"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="add-host-bio"
              className="text-[14px] font-medium leading-[18px] text-foreground"
            >
              {t('wizard.hosts.bioLabel')}
            </label>
            <div
              className={`flex min-h-[120px] flex-col justify-between rounded-[16px] border bg-background px-4 py-3 transition-colors ${
                bioOverLimit
                  ? 'border-destructive focus-within:border-destructive'
                  : 'border-border focus-within:border-ink'
              }`}
            >
              <textarea
                id="add-host-bio"
                maxLength={HOST_BIO_MAX_LENGTH}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder={t('wizard.hosts.bioPlaceholder')}
                disabled={busy}
                aria-invalid={bioOverLimit}
                className="min-h-[76px] w-full flex-1 resize-none bg-transparent text-[14px] leading-[21px] text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-60"
              />
              <p
                className={`pt-2 text-right text-[12px] leading-[18px] tabular-nums ${
                  bioOverLimit ? 'text-destructive' : 'text-muted-foreground'
                }`}
              >
                {bio.length}/{HOST_BIO_MAX_LENGTH}
              </p>
            </div>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-[12px] font-medium text-destructive">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={submitDisabled}
          className={`inline-flex h-[56px] w-full items-center justify-center rounded-[24px] px-6 text-[15px] font-bold uppercase tracking-[0.08em] transition ${
            submitDisabled
              ? 'cursor-not-allowed border border-slate-300 bg-border text-slate-700'
              : 'cursor-pointer bg-brand text-brand-foreground hover:brightness-[0.98] active:scale-[0.98]'
          }`}
        >
          {busy ? t('wizard.hosts.adding') : t('wizard.hosts.submitAdd')}
        </button>
      </div>
    </div>
  );
}
