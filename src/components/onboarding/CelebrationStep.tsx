import { ArrowRight, MapPin, Sparkles } from 'lucide-react';
import { GooodStuffLogo } from '../Brand';
import { CatOnHillIllustration } from '../BrandIllustrations';
import { CategoryIcon } from '../CategoryIcon';
import type { ListingCategory, UserRole } from '../../types';

export interface CelebrationStepProps {
  name: string;
  role: UserRole;
  studioName?: string;
  interests: ListingCategory[];
  customCategories?: string[];
  savedAreas: string[];
  onPrimaryAction: () => void;
  primaryActionLabel?: string;
  onSecondaryAction?: () => void;
  onExploreDiscover?: () => void;
}

type SummaryPill =
  | { kind: 'interest'; label: ListingCategory }
  | { kind: 'custom'; label: string }
  | { kind: 'area'; label: string };

export function CelebrationStep({
  name,
  role,
  studioName,
  interests,
  customCategories = [],
  savedAreas,
  onPrimaryAction,
  primaryActionLabel,
  onSecondaryAction,
  onExploreDiscover,
}: CelebrationStepProps) {
  const firstName = name.trim().split(/\s+/)[0] || 'Explorer';
  const isHost = role === 'host';
  const displayStudio = studioName?.trim() || `${firstName}'s Studio`;
  const cleanCustomCategories = customCategories
    .map((item) => item.trim())
    .filter(Boolean);

  const allPills: SummaryPill[] = isHost
    ? [
        ...interests.map((label): SummaryPill => ({ kind: 'interest', label })),
        ...cleanCustomCategories.map((label): SummaryPill => ({
          kind: 'custom',
          label,
        })),
      ]
    : [
        ...interests.map((label): SummaryPill => ({ kind: 'interest', label })),
        ...cleanCustomCategories.map((label): SummaryPill => ({
          kind: 'custom',
          label,
        })),
        ...savedAreas.map((label): SummaryPill => ({ kind: 'area', label })),
      ];
  const visiblePills = allPills.slice(0, 5);
  const remainingCount = Math.max(0, allPills.length - visiblePills.length);

  const secondaryHandler = onSecondaryAction ?? onExploreDiscover;

  return (
    <main className="flex min-h-0 flex-1 flex-col items-center justify-between overflow-y-auto bg-[var(--brand)] px-6 pb-10 pt-11 text-[var(--brand-foreground)]">
      <div className="flex shrink-0 flex-col items-center">
        <GooodStuffLogo color="white" size="md" showTagline />
      </div>

      <div className="my-auto flex flex-col items-center py-4">
        <CatOnHillIllustration className="h-auto w-[210px] max-w-full" />

        <h1 className="gs-title mt-3 text-center text-[40px] leading-[1.05] text-[var(--brand-foreground)]">
          You&apos;re in, {firstName}!
        </h1>

        {isHost ? (
          <p className="mt-3 max-w-[310px] text-center text-[14px] font-bold leading-[1.45] text-[var(--brand-foreground)]">
            {displayStudio}
            <br />
            is up and running on Goooodstuff
          </p>
        ) : (
          <p className="mt-3 text-center text-[14px] font-bold leading-[1.45] text-[var(--brand-foreground)]">
            Follow your curiosity.
            <br />
            See where it takes you.
          </p>
        )}

        {visiblePills.length > 0 && (
          <div
            aria-label={
              isHost ? 'Your studio summary' : 'Your selected preferences'
            }
            className="mt-3.5 flex max-w-[340px] flex-wrap items-center justify-center gap-2"
          >
            {visiblePills.map((pill) => (
              <span
                key={`${pill.kind}-${pill.label}`}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)]/12 px-3 py-1 text-[11px] font-semibold text-success-foreground"
              >
                {pill.kind === 'interest' ? (
                  <CategoryIcon
                    category={pill.label}
                    size={11}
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
              <span className="inline-flex items-center rounded-full bg-[var(--ink)]/16 px-2.5 py-1 text-[11px] font-semibold text-success-foreground">
                +{remainingCount} more
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex w-full shrink-0 flex-col items-center gap-3 pt-4">
        <button
          type="button"
          onClick={onPrimaryAction}
          className="gs-btn w-full bg-[var(--ink)] text-[var(--ink-foreground)] shadow-[0_7px_14px_rgba(16,20,22,0.18)] hover:opacity-95"
        >
          <span>
            {primaryActionLabel ??
              (isHost ? 'CREATE MY WORKSHOP' : 'START EXPLORING')}
          </span>
          <ArrowRight size={18} strokeWidth={2.3} aria-hidden="true" />
        </button>

        {isHost && secondaryHandler && (
          <button
            type="button"
            onClick={secondaryHandler}
            className="cursor-pointer py-1 text-[13.5px] font-bold text-[var(--brand-foreground)] underline decoration-[var(--brand-foreground)]/60 decoration-2 underline-offset-4 transition hover:opacity-80"
          >
            Go to Host Studio
          </button>
        )}
      </div>
    </main>
  );
}
