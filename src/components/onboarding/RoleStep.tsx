import { Link } from 'react-router-dom';
import { ArrowRight, Check, Compass, Store } from 'lucide-react';
import type { UserRole } from '../../types';

export interface RoleStepProps {
  role: UserRole | null;
  onSelectRole: (role: UserRole) => void;
  onContinue: () => void;
  showLoginLink?: boolean;
  loginHref?: string;
}

interface RoleOption {
  value: UserRole;
  title: string;
  description: string;
  highlights: string[];
  icon: typeof Compass;
}

const ROLE_OPTIONS: RoleOption[] = [
  {
    value: 'guest',
    title: "I'm here to explore",
    description:
      'Discover hands-on workshops, socials, and local Bangkok experiences.',
    highlights: ['Tailored For You feed', 'Instant e-tickets'],
    icon: Compass,
  },
  {
    value: 'host',
    title: 'I want to host workshops',
    description:
      'List workshops on Discover, accept PromptPay, and manage guest lists.',
    highlights: ['Host Studio', 'PromptPay QR & check-ins'],
    icon: Store,
  },
];

export function RoleStep({
  role,
  onSelectRole,
  onContinue,
  showLoginLink = true,
  loginHref = '/login',
}: RoleStepProps) {
  const canContinue = role !== null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto px-6 pb-6 pt-4">
        <h1 className="gs-title text-[36px] leading-[1.05] text-foreground">
          How will you use Goooodstuff?
        </h1>
        <p className="mt-2 text-[14px] leading-[1.45] text-muted-foreground">
          Choose your path to get a tailored setup.
        </p>

        <div
          role="radiogroup"
          aria-label="Choose your path"
          className="mt-6 space-y-6"
        >
          {ROLE_OPTIONS.map((option) => {
            const Icon = option.icon;
            const active = role === option.value;

            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onSelectRole(option.value)}
                className={`group relative flex w-full cursor-pointer flex-col rounded-3xl border p-5 text-left transition-all duration-150 active:scale-[0.985] ${
                  active
                    ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-[0_8px_14px_rgba(0,0,0,0.15)]'
                    : 'border-border bg-card text-foreground hover:border-[var(--ink)]/40'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-[17px] transition-colors ${
                      active
                        ? 'bg-white/12 text-[var(--brand)]'
                        : 'border border-border bg-card text-foreground group-hover:border-[var(--ink)]/30'
                    }`}
                  >
                    <Icon size={24} strokeWidth={2} aria-hidden="true" />
                  </div>

                  <span
                    aria-hidden="true"
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-all ${
                      active
                        ? 'bg-[var(--brand)] text-[var(--brand-foreground)]'
                        : 'border border-border bg-card group-hover:border-[var(--ink)]/40'
                    }`}
                  >
                    {active && <Check size={14} strokeWidth={3} />}
                  </span>
                </div>

                <h2 className="mt-4 text-[16px] font-bold leading-[1.45]">
                  {option.title}
                </h2>
                <p
                  className={`mt-2 text-[13px] leading-[1.45] ${
                    active ? 'text-white/75' : 'text-muted-foreground'
                  }`}
                >
                  {option.description}
                </p>

                <div className="mt-3.5 flex flex-wrap gap-2">
                  {option.highlights.map((tag) => (
                    <span
                      key={tag}
                      className={`rounded-full px-3 py-1 text-[10.5px] font-semibold transition-colors ${
                        active
                          ? 'bg-white/14 text-white/90'
                          : 'border border-border bg-secondary text-foreground/80'
                      }`}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="shrink-0 border-t border-border/70 bg-background px-6 pb-10 pt-4">
        <button
          type="button"
          disabled={!canContinue}
          onClick={onContinue}
          className={`gs-btn w-full ${
            canContinue
              ? 'bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_7px_14px_rgba(0,220,60,0.18)] hover:opacity-95'
              : 'bg-border text-muted-foreground opacity-100!'
          }`}
        >
          <span>CONTINUE</span>
          <ArrowRight size={18} strokeWidth={2.3} aria-hidden="true" />
        </button>

        {showLoginLink && (
          <p className="mt-3 flex items-center justify-center gap-2 text-center text-[14px] text-muted-foreground">
            <span>Already have an account?</span>
            <Link
              to={loginHref}
              className="text-[16px] font-bold text-foreground transition hover:opacity-75"
            >
              Log in
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
