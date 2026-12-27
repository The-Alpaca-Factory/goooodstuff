import { Link } from 'react-router-dom';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import type { getStudioVerificationNotice } from '../../../utils/studioProfile';
import { useHostStudioTranslation } from '../../../i18n/useHostStudioTranslation';
import type { StudioVerificationStatus } from '../../../../shared/types';

export function VerificationStatusSection({
  status,
  rejectionNote,
  statusBadge,
  verificationNotice,
}: {
  status: StudioVerificationStatus;
  rejectionNote: string | null | undefined;
  statusBadge: { label: string; className: string };
  verificationNotice: ReturnType<typeof getStudioVerificationNotice>;
}) {
  const { t } = useHostStudioTranslation();
  // The Admin's note shows as written; only the app's own text is translated
  const note = status === 'rejected' ? rejectionNote?.trim() : undefined;

  return (
    <section
      aria-label={t('verification.sectionLabel')}
      className="rounded-3xl border border-border bg-secondary/45 p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
          <ShieldCheck size={14} aria-hidden="true" />
          <span>{t('verification.title')}</span>
        </span>
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusBadge.className}`}
        >
          {statusBadge.label}
        </span>
      </div>

      <p className="mt-2.5 text-[14px] font-bold text-foreground">
        {t(`notice.${status}.title`)}
      </p>
      <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
        {note
          ? verificationNotice.description
          : t(`notice.${status}.description`)}
      </p>

      {status !== 'approved' && verificationNotice.showVerifyLink && (
        <Link
          to="/host/verify"
          className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] px-3.5 py-2 text-[12px] font-bold text-[var(--ink-foreground)] transition hover:opacity-90 active:scale-95"
        >
          <span>{t(`notice.${status}.cta`)}</span>
          <ArrowRight size={13} aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}
