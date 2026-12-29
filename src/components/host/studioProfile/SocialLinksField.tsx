import type { RefObject } from 'react';
import { Plus, X } from 'lucide-react';
import { useHostStudioTranslation } from '../../../i18n/useHostStudioTranslation';

export interface SocialLinksFieldProps {
  links: string[];
  error?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  onChange: (next: string[]) => void;
}

export function SocialLinksField({
  links,
  error,
  inputRef,
  onChange,
}: SocialLinksFieldProps) {
  const { t } = useHostStudioTranslation();
  const rows = links.length > 0 ? links : [''];

  const handleRowChange = (index: number, value: string) => {
    const next = [...rows];
    next[index] = value;
    onChange(next);
  };

  const handleAddRow = () => {
    onChange([...rows, '']);
  };

  const handleRemoveRow = (index: number) => {
    if (rows.length <= 1) {
      onChange(['']);
      return;
    }
    onChange(rows.filter((_, idx) => idx !== index));
  };

  return (
    <div className="space-y-2.5">
      <label
        htmlFor="studio-profile-social-link-0"
        className="block text-[13px] font-semibold text-foreground"
      >
        {t('profile.socialLinks')}
      </label>

      <div className="space-y-2.5">
        {rows.map((link, idx) => (
          <div key={idx} className="flex items-center gap-2">
            <input
              ref={idx === 0 ? inputRef : undefined}
              id={`studio-profile-social-link-${idx}`}
              type="url"
              inputMode="url"
              autoComplete="url"
              value={link}
              onChange={(e) => handleRowChange(idx, e.target.value)}
              placeholder={t('profile.socialLinkPlaceholder')}
              aria-label={t('profile.socialLinks')}
              aria-invalid={Boolean(error)}
              aria-describedby={
                error ? 'studio-profile-social-links-error' : undefined
              }
              className={`h-[48px] min-w-0 flex-1 rounded-[16px] border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:outline-none ${
                error
                  ? 'border-destructive focus:border-destructive'
                  : 'border-border focus:border-2 focus:border-ink/60'
              }`}
            />

            {rows.length > 1 && (
              <button
                type="button"
                onClick={() => handleRemoveRow(idx)}
                aria-label={t('profile.removeLink')}
                className="flex h-[44px] w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-[16px] border border-border bg-card text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive active:scale-95"
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        ))}
      </div>

      {error && (
        <p
          id="studio-profile-social-links-error"
          role="alert"
          className="text-[12.5px] font-medium text-destructive"
        >
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={handleAddRow}
        className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 text-xs font-bold uppercase tracking-[0.08em] text-success-foreground transition hover:opacity-80 active:scale-95"
      >
        <Plus size={15} strokeWidth={2.5} aria-hidden="true" />
        <span>{t('profile.addLink')}</span>
      </button>
    </div>
  );
}
