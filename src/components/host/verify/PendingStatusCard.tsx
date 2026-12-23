import { Link } from 'react-router-dom';
import { ArrowRight, Clock, ExternalLink } from 'lucide-react';
import { useHostStudioTranslation } from '../../../i18n/useHostStudioTranslation';

export function PendingStatusCard({
  safeSubmittedLink,
  verificationLink,
  verificationNote,
}: {
  safeSubmittedLink: string | null;
  verificationLink: string | null;
  verificationNote: string | null;
}) {
  const { t } = useHostStudioTranslation();
  return (
    <section
      aria-label={t('verify.reviewLabel')}
      className="rounded-3xl border border-amber-300/80 bg-amber-50 p-5 text-amber-950"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white text-amber-700 ring-1 ring-amber-300/70">
          <Clock size={20} strokeWidth={2.2} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="gs-title text-[26px] leading-tight text-amber-950">
            {t('verify.reviewTitle')}
          </h2>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-amber-900">
            {t('verify.reviewBody')}
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-2.5 rounded-2xl border border-amber-200 bg-white px-3.5 py-3 text-[12.5px] text-foreground">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            {t('verify.submittedLink')}
          </p>
          {safeSubmittedLink ? (
            <a
              href={safeSubmittedLink}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex w-full min-w-0 items-center gap-1 font-semibold text-foreground underline underline-offset-2"
            >
              <span className="truncate">{safeSubmittedLink}</span>
              <ExternalLink size={12} className="shrink-0" aria-hidden="true" />
            </a>
          ) : (
            <p className="mt-1 text-muted-foreground">
              {verificationLink || t('verify.submittedFallback')}
            </p>
          )}
        </div>

        {verificationNote && (
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('verify.yourNote')}
            </p>
            <p className="mt-1 whitespace-pre-line text-foreground/90">
              {verificationNote}
            </p>
          </div>
        )}
      </div>

      <Link
        to="/host"
        className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-ink px-5 text-[13px] font-extrabold uppercase tracking-wider text-ink-foreground transition hover:opacity-90"
      >
        <span>{t('backToStudio')}</span>
        <ArrowRight size={15} aria-hidden="true" />
      </Link>
    </section>
  );
}
