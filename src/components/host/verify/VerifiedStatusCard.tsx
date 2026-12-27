import { useLanguage } from '../../../i18n/useLanguage';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Globe,
  ShieldCheck,
} from 'lucide-react';
import { formatStudioTimestamp } from '../../../../shared/utils/format';
import { useHostStudioTranslation } from '../../../i18n/useHostStudioTranslation';

export function VerifiedStatusCard({
  verifiedAt,
  safeSubmittedLink,
}: {
  verifiedAt: string | null;
  safeSubmittedLink: string | null;
}) {
  const language = useLanguage();
  const { t } = useHostStudioTranslation();
  return (
    <section
      aria-label={t('verified.label')}
      className="rounded-3xl border border-success/30 bg-brand/12 p-5"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand text-brand-foreground">
          <ShieldCheck size={20} strokeWidth={2.3} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-success-foreground ring-1 ring-success/25">
            <CheckCircle2 size={12} aria-hidden="true" />
            <span>{t('verified.badge')}</span>
          </span>
          <h2 className="gs-title mt-2 text-[26px] leading-tight text-foreground">
            {t('verified.title')}
          </h2>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-foreground/85">
            {t('verified.body')}
          </p>
          {verifiedAt && (
            <p className="mt-2 text-[12px] font-semibold text-success-foreground">
              {t('verified.on', {
                date: formatStudioTimestamp(verifiedAt, language),
              })}
            </p>
          )}
        </div>
      </div>

      {safeSubmittedLink && (
        <div className="mt-4 flex min-w-0 items-center gap-2 rounded-2xl border border-border bg-white px-3.5 py-2.5 text-[12.5px]">
          <Globe
            size={14}
            className="shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <a
            href={safeSubmittedLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-w-0 flex-1 items-center gap-1 font-semibold text-foreground underline underline-offset-2"
          >
            <span className="truncate">{safeSubmittedLink}</span>
            <ExternalLink size={12} className="shrink-0" aria-hidden="true" />
          </a>
        </div>
      )}

      <Link
        to="/host/new"
        className="gs-btn mt-5 w-full bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
      >
        <span>{t('verified.create')}</span>
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </section>
  );
}
