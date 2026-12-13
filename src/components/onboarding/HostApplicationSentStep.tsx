import { ArrowRight, Clock, MapPin, ShieldCheck, Sparkles } from 'lucide-react';
import type { SummaryPill } from '../../utils/hostOnboardingSummary';
import { GooodStuffLogo } from '../Brand';
import { CatOnHillIllustration } from '../BrandIllustrations';
import { CategoryIcon } from '../CategoryIcon';

interface HostApplicationSentStepProps {
  cleanStudio: string;
  isApproved: boolean;
  visiblePills: SummaryPill[];
  remainingCount: number;
  onCreateFirstWorkshop: () => void;
  onGoToHostStudio: () => void;
}

export function HostApplicationSentStep({
  cleanStudio,
  isApproved,
  visiblePills,
  remainingCount,
  onCreateFirstWorkshop,
  onGoToHostStudio,
}: HostApplicationSentStepProps) {
  return (
    <main className="flex min-h-0 flex-1 flex-col items-center justify-between overflow-y-auto bg-[var(--brand)] px-6 pb-8 pt-8 text-[var(--brand-foreground)]">
      <div className="mt-1 flex shrink-0 flex-col items-center">
        <GooodStuffLogo color="white" size="md" showTagline />
      </div>

      <div className="my-auto flex flex-col items-center py-2">
        <CatOnHillIllustration className="h-auto w-[224px] max-w-full" />

        <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] px-3.5 py-1.5 text-[11.5px] font-extrabold uppercase tracking-[0.08em] text-[var(--brand)] shadow-xs">
          {isApproved ? (
            <ShieldCheck size={13} strokeWidth={2.5} aria-hidden="true" />
          ) : (
            <Clock size={13} strokeWidth={2.5} aria-hidden="true" />
          )}
          <span>
            {isApproved
              ? 'Host Verification · Approved'
              : 'Host Verification · Submitted'}
          </span>
        </span>

        <h1 className="gs-title mt-3 text-center text-[36px] leading-[1.02] text-[var(--brand-foreground)]">
          {isApproved
            ? `Ready to host, ${cleanStudio}!`
            : `Application sent, ${cleanStudio}!`}
        </h1>

        <p className="mt-2.5 max-w-[320px] text-center text-[14px] font-bold leading-[1.48] tracking-[-0.01em] text-[var(--brand-foreground)]">
          {isApproved
            ? 'Your Studio is verified. Create your next workshop, add your PromptPay QR, and go live on Discover.'
            : 'Your Studio is submitted for one-time Host Verification. You can draft your first workshop right away — it will be ready to publish once approved!'}
        </p>

        {visiblePills.length > 0 && (
          <div
            aria-label="Your studio summary"
            className="mt-4 flex max-w-[340px] flex-wrap items-center justify-center gap-1.5"
          >
            {visiblePills.map((pill) => (
              <span
                key={`${pill.kind}-${pill.label}`}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)]/14 px-3 py-1 text-[12px] font-bold text-[var(--brand-foreground)] ring-1 ring-[var(--ink)]/10"
              >
                {pill.kind === 'interest' ? (
                  <CategoryIcon
                    category={pill.label}
                    size={12}
                    strokeWidth={2.3}
                  />
                ) : pill.kind === 'custom' ? (
                  <Sparkles size={11} strokeWidth={2.4} aria-hidden="true" />
                ) : (
                  <MapPin size={11} strokeWidth={2.4} aria-hidden="true" />
                )}
                <span>{pill.label}</span>
              </span>
            ))}

            {remainingCount > 0 && (
              <span className="inline-flex items-center rounded-full bg-[var(--ink)]/20 px-2.5 py-1 text-[12px] font-bold text-[var(--brand-foreground)]">
                +{remainingCount} more
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex w-full shrink-0 flex-col items-center gap-3 pt-4">
        <button
          type="button"
          onClick={onCreateFirstWorkshop}
          className="gs-btn w-full bg-[var(--ink)] text-[var(--ink-foreground)] shadow-lg hover:opacity-95"
        >
          <span>
            {isApproved ? 'Create First Workshop' : 'Draft First Workshop'}
          </span>
          <ArrowRight size={17} strokeWidth={2.4} aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onGoToHostStudio}
          className="py-1 text-[13.5px] font-bold text-[var(--brand-foreground)] underline decoration-[var(--brand-foreground)]/60 decoration-2 underline-offset-4 transition hover:opacity-80"
        >
          Go to Host Studio
        </button>
      </div>
    </main>
  );
}
