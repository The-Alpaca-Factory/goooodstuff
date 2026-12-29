import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import { useHostStudioTranslation } from '../../../i18n/useHostStudioTranslation';
import type { StudioVerificationStatus } from '../../../../shared/types';

export interface VerificationStatusSectionProps {
  status: StudioVerificationStatus;
  rejectionNote?: string | null;
}

const OUTLINE_PILL_CTA =
  'mt-3 inline-flex h-[44px] items-center justify-center rounded-[20px] border-[1.5px] border-border bg-background px-4 text-xs font-bold uppercase tracking-[0.08em] text-foreground transition hover:bg-card active:scale-95';

export function VerificationStatusSection({
  status,
  rejectionNote,
}: VerificationStatusSectionProps) {
  const { t } = useHostStudioTranslation();
  // The Admin's note shows as written; only the app's own text is translated
  const adminNote = status === 'rejected' ? rejectionNote?.trim() : undefined;

  if (status === 'approved') {
    return (
      <section
        aria-label={t('verification.sectionLabel')}
        className="rounded-[18px] border border-[#bbf7d0] bg-[#f0fdf4] px-[14px] py-3"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.08em] text-success-foreground">
            <CheckCircle2 size={16} className="shrink-0" aria-hidden="true" />
            <span>{t('notice.approved.title')}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#bbf7d0] bg-background px-2.5 py-0.5 text-[11px] font-bold text-success-foreground">
            <span
              className="h-[6px] w-[6px] rounded-full bg-success"
              aria-hidden="true"
            />
            <span>{t('notice.approved.badge')}</span>
          </span>
        </div>
        <p className="mt-1.5 text-[13px] leading-snug text-success-foreground/90">
          {t('notice.approved.description')}
        </p>
      </section>
    );
  }

  if (status === 'pending') {
    return (
      <section
        aria-label={t('verification.sectionLabel')}
        className="rounded-[24px] border border-[#fcd34d] bg-[#fffbeb] p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.08em] text-[#92400e]">
            <Clock size={16} className="shrink-0" aria-hidden="true" />
            <span>{t('notice.pending.title')}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#451a03] px-2.5 py-0.5 text-[11px] font-bold text-[#451a03]">
            <span
              className="h-[6px] w-[6px] rounded-full bg-[#451a03]"
              aria-hidden="true"
            />
            <span>{t('notice.pending.badge')}</span>
          </span>
        </div>
        <p className="mt-2 text-[13px] leading-relaxed text-[#78350f]">
          {t('notice.pending.description')}
        </p>
        <Link to="/host/verify" className={OUTLINE_PILL_CTA}>
          {t('notice.pending.cta')}
        </Link>
      </section>
    );
  }

  if (status === 'rejected') {
    return (
      <section
        aria-label={t('verification.sectionLabel')}
        className="rounded-[24px] border border-[#cbd5e1] bg-secondary p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.08em] text-[#475569]">
            <AlertCircle size={16} className="shrink-0" aria-hidden="true" />
            <span>{t('notice.rejected.title')}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-destructive px-2.5 py-0.5 text-[11px] font-bold text-destructive">
            <span
              className="h-[6px] w-[6px] rounded-full bg-destructive"
              aria-hidden="true"
            />
            <span>{t('notice.rejected.badge')}</span>
          </span>
        </div>
        <p className="mt-2 text-[13px] leading-relaxed text-foreground/80">
          {adminNote || t('notice.rejected.description')}
        </p>
        <Link to="/host/verify" className={OUTLINE_PILL_CTA}>
          {t('notice.rejected.cta')}
        </Link>
      </section>
    );
  }

  return (
    <section
      aria-label={t('verification.sectionLabel')}
      className="rounded-[24px] border border-[#cbd5e1] bg-secondary p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.08em] text-[#475569]">
          <AlertCircle size={16} className="shrink-0" aria-hidden="true" />
          <span>{t('notice.unverified.title')}</span>
        </span>
      </div>
      <p className="mt-2 text-[13px] leading-relaxed text-foreground/80">
        {t('notice.unverified.description')}
      </p>
      <Link to="/host/verify" className={OUTLINE_PILL_CTA}>
        {t('notice.unverified.cta')}
      </Link>
    </section>
  );
}
