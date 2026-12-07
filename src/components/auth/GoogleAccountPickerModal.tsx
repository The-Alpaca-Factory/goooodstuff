import { UserPlus, X } from 'lucide-react';
import { GooodStuffLogo } from '../Brand';
import { GoogleLogo } from './GoogleLogo';

export interface MockGoogleAccount {
  name: string;
  email: string;
  initial: string;
}

const DEMO_GOOGLE_ACCOUNTS: MockGoogleAccount[] = [
  {
    name: 'Mint Srisuk',
    email: 'mint@example.com',
    initial: 'M',
  },
  {
    name: 'Panisara Chaiyawat',
    email: 'panisara@goooodstuff.th',
    initial: 'P',
  },
];

interface GoogleAccountPickerModalProps {
  open: boolean;
  mode: 'signup' | 'login';
  onSelect: (account: MockGoogleAccount) => void;
  onClose: () => void;
}

// Local preview picker matching the Google account step when Supabase OAuth is not configured
export function GoogleAccountPickerModal({
  open,
  mode,
  onSelect,
  onClose,
}: GoogleAccountPickerModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-picker-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--ink)]/45 p-4 sm:items-center"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[360px] rounded-3xl border border-border bg-card p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border pb-3.5">
          <div className="flex items-center gap-2">
            <GoogleLogo />
            <span className="text-[13.5px] font-semibold text-muted-foreground">
              {mode === 'signup'
                ? 'Sign up with Google'
                : 'Sign in with Google'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Google account chooser"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition hover:bg-secondary hover:text-foreground"
          >
            <X size={16} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5">
          <GooodStuffLogo
            color="brand"
            size="sm"
            className="origin-left scale-[0.7]"
          />
          <h2
            id="google-picker-title"
            className="mt-3 text-[22px] font-semibold tracking-tight text-foreground"
          >
            Choose an account
          </h2>
          <p className="mt-1 text-[13.5px] text-muted-foreground">
            to continue to{' '}
            <span className="font-semibold text-foreground">Goooodstuff</span>
          </p>
        </div>

        <div className="mt-5 divide-y divide-border border-y border-border">
          {DEMO_GOOGLE_ACCOUNTS.map((account) => (
            <button
              key={account.email}
              type="button"
              onClick={() => onSelect(account)}
              className="flex w-full cursor-pointer items-center gap-3 py-3 text-left transition hover:bg-secondary/60"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--ink)] text-[13px] font-bold text-[var(--ink-foreground)]">
                {account.initial}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold text-foreground">
                  {account.name}
                </span>
                <span className="block truncate text-[12px] text-muted-foreground">
                  {account.email}
                </span>
              </span>
            </button>
          ))}

          <button
            type="button"
            onClick={onClose}
            className="flex w-full cursor-pointer items-center gap-3 py-3 text-left text-[13.5px] font-medium text-foreground transition hover:bg-secondary/60"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground">
              <UserPlus size={15} strokeWidth={2.1} aria-hidden="true" />
            </span>
            <span>Use another account</span>
          </button>
        </div>

        <p className="mt-4 text-[11.5px] leading-relaxed text-muted-foreground">
          Static preview mode — pick a demo Google account to continue the
          sign-up flow.
        </p>
      </div>
    </div>
  );
}
