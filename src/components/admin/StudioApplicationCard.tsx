import { useAdminTranslation } from '../../i18n/useAdminTranslation';
import { useLanguage } from '../../i18n/useLanguage';
import {
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Sparkles,
  Store,
  User,
  XCircle,
} from 'lucide-react';
import type { StudioApplication } from '../../services/studioService';
import { ALL_CATEGORIES } from '../../../shared/data/listings';
import type { ListingCategory } from '../../../shared/types';
import { getStatusBadgeConfig } from '../../utils/studioApplicationDisplay';
import { formatStudioTimestamp } from '../../../shared/utils/format';
import { getSafeExternalHttpUrl } from '../../utils/studioVerification';
import { CategoryIcon } from '../CategoryIcon';
import { AdminOfflineReason } from './AdminOfflineReason';
import { useOnline } from '../../hooks/useConnectivity';

const VALID_CATEGORIES = new Set<string>(ALL_CATEGORIES);

interface StudioApplicationCardProps {
  studio: StudioApplication;
  isBusy: boolean;
  isRejectOpen: boolean;
  rejectionDraft: string;
  rejectionError: string | null;
  onApprove: () => void;
  onStartReject: () => void;
  onCancelReject: () => void;
  onConfirmReject: () => void;
  onRejectionDraftChange: (value: string) => void;
}

export function StudioApplicationCard({
  studio,
  isBusy,
  isRejectOpen,
  rejectionDraft,
  rejectionError,
  onApprove,
  onStartReject,
  onCancelReject,
  onConfirmReject,
  onRejectionDraftChange,
}: StudioApplicationCardProps) {
  const { t } = useAdminTranslation();
  const language = useLanguage();
  const offline = !useOnline();
  const statusBadge = getStatusBadgeConfig(studio.verification_status);
  const contact = studio.owner.contact_phone_or_line?.trim();
  const contactLooksLikePhone =
    Boolean(contact) && /^[+\d]/.test(contact ?? '');
  const safeVerificationLink = getSafeExternalHttpUrl(studio.verification_link);
  const verificationNote = studio.verification_note?.trim() ?? '';

  return (
    <article className="rounded-3xl border border-border bg-white p-4 shadow-xs">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-ink text-brand">
              <Store size={15} strokeWidth={2.2} aria-hidden="true" />
            </span>
            <h2 className="truncate text-[16px] font-extrabold leading-tight text-foreground">
              {studio.name}
            </h2>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px] font-semibold text-muted-foreground">
            <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-foreground">
              <MapPin size={11} strokeWidth={2.3} aria-hidden="true" />
              {studio.primary_neighborhood}
            </span>

            <span className="inline-flex items-center gap-1">
              <Clock size={11} strokeWidth={2.2} aria-hidden="true" />
              {formatStudioTimestamp(studio.created_at, language)}
            </span>

            {studio.draftListingCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-foreground">
                <FileText size={11} strokeWidth={2.2} aria-hidden="true" />
                {t('card.drafts', { count: studio.draftListingCount })}
              </span>
            )}
          </div>
        </div>

        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider ${statusBadge.className}`}
        >
          {t(`status.${studio.verification_status}`)}
        </span>
      </div>

      <div className="mt-3.5 space-y-1.5 rounded-2xl bg-secondary/55 px-3.5 py-3 text-[12.5px]">
        <div className="flex items-center gap-2 text-foreground">
          <User
            size={13}
            strokeWidth={2.2}
            className="shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span className="font-bold">
            {studio.owner.display_name.trim() || t('card.unnamedHost')}
          </span>
        </div>

        <div className="flex items-center gap-2 text-muted-foreground">
          <Mail
            size={13}
            strokeWidth={2.2}
            className="shrink-0"
            aria-hidden="true"
          />
          <span className="truncate">
            {studio.owner.email || t('card.noEmail')}
          </span>
        </div>

        <div className="flex items-center gap-2 text-muted-foreground">
          {contactLooksLikePhone ? (
            <Phone
              size={13}
              strokeWidth={2.2}
              className="shrink-0"
              aria-hidden="true"
            />
          ) : (
            <MessageCircle
              size={13}
              strokeWidth={2.2}
              className="shrink-0"
              aria-hidden="true"
            />
          )}
          <span className="truncate">{contact || t('card.noContact')}</span>
        </div>
      </div>

      {(studio.teaching_categories.length > 0 ||
        studio.custom_categories.length > 0) && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {studio.teaching_categories.map((cat) => (
            <span
              key={`cat-${studio.id}-${cat}`}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-white px-2.5 py-1 text-[11.5px] font-bold text-foreground"
            >
              {VALID_CATEGORIES.has(cat) && (
                <CategoryIcon
                  category={cat as ListingCategory}
                  size={11}
                  strokeWidth={2.3}
                />
              )}
              <span>
                {VALID_CATEGORIES.has(cat)
                  ? t(`common:category.${cat as ListingCategory}`)
                  : cat}
              </span>
            </span>
          ))}

          {studio.custom_categories.map((custom) => (
            <span
              key={`custom-${studio.id}-${custom}`}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--ink)]/15 bg-secondary px-2.5 py-1 text-[11.5px] font-bold text-foreground"
            >
              <Sparkles
                size={11}
                strokeWidth={2.3}
                className="text-success"
                aria-hidden="true"
              />
              <span>{custom}</span>
            </span>
          ))}
        </div>
      )}

      <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
        {studio.bio.trim() || t('card.noBio')}
      </p>

      {(safeVerificationLink ||
        studio.verification_link ||
        verificationNote) && (
        <div className="mt-3 space-y-2 rounded-2xl border border-border bg-secondary/45 px-3.5 py-2.5 text-[12.5px]">
          {safeVerificationLink ? (
            <div className="flex min-w-0 items-center gap-2">
              <Globe
                size={13}
                strokeWidth={2.2}
                className="shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <a
                href={safeVerificationLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-w-0 flex-1 items-center gap-1 font-semibold text-foreground underline underline-offset-2 transition hover:text-ink/75"
              >
                <span className="truncate">{safeVerificationLink}</span>
                <ExternalLink
                  size={12}
                  strokeWidth={2.2}
                  className="shrink-0"
                  aria-hidden="true"
                />
              </a>
            </div>
          ) : studio.verification_link ? (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Globe size={13} strokeWidth={2.2} aria-hidden="true" />
              <span>{t('card.invalidLink')}</span>
            </div>
          ) : null}

          {verificationNote && (
            <div className="text-[12.5px] leading-snug text-foreground">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                {t('card.hostNote')}
              </p>
              <p className="mt-0.5 text-foreground/90">{verificationNote}</p>
            </div>
          )}
        </div>
      )}

      {studio.verification_status === 'rejected' && studio.rejection_note && (
        <div className="mt-3 rounded-2xl border border-destructive/20 bg-destructive/5 px-3.5 py-2.5 text-[12.5px] leading-snug">
          <p className="font-bold text-destructive">
            {t('card.rejectionNote')}
          </p>
          <p className="mt-0.5 text-foreground">{studio.rejection_note}</p>
        </div>
      )}

      {studio.verification_status === 'approved' && studio.verified_at && (
        <div className="mt-3 inline-flex items-center gap-1.5 text-[12px] font-semibold text-success-foreground">
          <CheckCircle2 size={14} className="text-success" aria-hidden="true" />
          <span>
            {t('card.verified', {
              date: formatStudioTimestamp(studio.verified_at, language),
            })}
          </span>
        </div>
      )}

      {studio.verification_status === 'pending' && (
        <div className="mt-4">
          {offline && <AdminOfflineReason />}
          {!isRejectOpen ? (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isBusy || offline}
                onClick={onApprove}
                className="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-2xl bg-[var(--brand)] px-4 text-[13px] font-extrabold uppercase tracking-wider text-[var(--brand-foreground)] shadow-xs transition hover:brightness-95 active:scale-[0.98] disabled:opacity-50"
              >
                {isBusy ? (
                  <Loader2
                    size={15}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Check size={15} strokeWidth={2.8} aria-hidden="true" />
                )}
                <span>{t('card.approve')}</span>
              </button>

              <button
                type="button"
                disabled={isBusy || offline}
                onClick={onStartReject}
                className="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-border bg-white px-4 text-[13px] font-extrabold uppercase tracking-wider text-foreground transition hover:border-destructive/50 hover:text-destructive active:scale-[0.98] disabled:opacity-50"
              >
                <XCircle size={15} strokeWidth={2.2} aria-hidden="true" />
                <span>{t('card.reject')}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5 rounded-2xl border border-border bg-secondary/45 p-3">
              <label
                htmlFor={`reject-note-${studio.id}`}
                className="block text-[12px] font-bold text-foreground"
              >
                {t('card.rejectionNote')}{' '}
                <span className="text-destructive">*</span>
              </label>
              <textarea
                id={`reject-note-${studio.id}`}
                rows={3}
                value={rejectionDraft}
                onChange={(e) => onRejectionDraftChange(e.target.value)}
                placeholder={t('card.rejectionPlaceholder')}
                autoFocus
                className="w-full resize-none rounded-2xl border border-border bg-white px-3.5 py-2.5 text-[13.5px] leading-relaxed text-foreground placeholder:text-muted-foreground/75 transition focus:border-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/10"
              />
              {rejectionError && (
                <p
                  role="alert"
                  className="text-[12px] font-medium text-destructive"
                >
                  {rejectionError}
                </p>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isBusy || offline}
                  onClick={onCancelReject}
                  className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-border bg-white px-3 text-[12.5px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98] disabled:opacity-50"
                >
                  {t('card.cancel')}
                </button>
                <button
                  type="button"
                  disabled={isBusy || offline}
                  onClick={onConfirmReject}
                  className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-destructive px-3 text-[12.5px] font-extrabold uppercase tracking-wider text-white transition hover:opacity-95 active:scale-[0.98] disabled:opacity-50"
                >
                  {isBusy ? (
                    <Loader2
                      size={14}
                      className="animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <span>{t('card.confirmReject')}</span>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {studio.verification_status === 'rejected' && (
        <div className="mt-4">
          <button
            type="button"
            disabled={isBusy || offline}
            onClick={onApprove}
            className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-2xl bg-[var(--brand)] px-4 text-[13px] font-extrabold uppercase tracking-wider text-[var(--brand-foreground)] shadow-xs transition hover:brightness-95 active:scale-[0.98] disabled:opacity-50"
          >
            {isBusy ? (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            ) : (
              <Check size={15} strokeWidth={2.8} aria-hidden="true" />
            )}
            <span>{t('card.approve')}</span>
          </button>
        </div>
      )}
    </article>
  );
}
