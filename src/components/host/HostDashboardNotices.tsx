import {
  AlertCircle,
  ArrowRight,
  Clock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Store,
  Plus,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';

export function VerificationOptionalNotice() {
  return (
    <div className="shrink-0 px-5 pb-2.5">
      <div
        role="status"
        className="flex items-start gap-2.5 rounded-2xl border border-border bg-secondary/60 px-3.5 py-3 text-[12px] leading-relaxed text-foreground"
      >
        <ShieldCheck
          size={16}
          className="mt-0.5 shrink-0 text-muted-foreground"
        />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            Hosting paid workshops? Verify your Studio to unlock paid listings —
            free (฿0) workshops can be published anytime.
          </p>
          <Link
            to="/host/verify"
            className="mt-1.5 inline-flex items-center gap-1 font-bold text-ink underline underline-offset-2 hover:opacity-80"
          >
            <span>Verify your Studio</span>
            <ArrowRight size={12} />
          </Link>
        </div>
      </div>
    </div>
  );
}

export function VerificationPendingNotice() {
  return (
    <div className="shrink-0 px-5 pb-2.5">
      <div
        role="status"
        className="flex items-start gap-2.5 rounded-2xl border border-amber-300/80 bg-amber-50 px-3.5 py-3 text-[12px] leading-relaxed text-amber-950"
      >
        <Clock size={16} className="mt-0.5 shrink-0 text-amber-700" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            Host Verification pending — you can publish free (฿0) workshops now.
            Paid (&gt; ฿0) workshops unlock after approval.
          </p>
          <Link
            to="/host/verify"
            className="mt-1.5 inline-flex items-center gap-1 font-bold text-amber-950 underline underline-offset-2 hover:opacity-80"
          >
            <span>View verification status</span>
            <ArrowRight size={12} />
          </Link>
        </div>
      </div>
    </div>
  );
}

export function VerificationRejectedNotice({
  rejectionNote,
}: {
  rejectionNote?: string | null;
}) {
  return (
    <div className="shrink-0 px-5 pb-2.5">
      <div
        role="alert"
        className="rounded-2xl border border-destructive/30 bg-destructive/5 px-3.5 py-3 text-[12px] leading-relaxed text-foreground"
      >
        <div className="flex items-start gap-2.5">
          <ShieldAlert size={16} className="mt-0.5 shrink-0 text-destructive" />
          <div className="min-w-0 flex-1">
            <p className="font-bold text-destructive">
              Host Verification needs updates
            </p>
            <p className="mt-0.5 text-foreground/85">
              You can publish free (฿0) workshops now. Paid (&gt; ฿0) workshops
              unlock after approval.
            </p>
            {rejectionNote && (
              <p className="mt-1 text-foreground/85">{rejectionNote}</p>
            )}
            <Link
              to="/host/verify"
              className="mt-2 inline-flex items-center gap-1 font-bold text-ink underline underline-offset-2 hover:opacity-80"
            >
              <span>Update verification details</span>
              <ArrowRight size={12} />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ActionErrorNotice({
  message,
  action,
  onDismiss,
}: {
  message: string;
  action?: { label: string; to: string };
  onDismiss: () => void;
}) {
  return (
    <div className="shrink-0 px-5 pb-2.5">
      <div
        role="alert"
        className="flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-[12px] font-semibold text-destructive"
      >
        <AlertCircle size={15} className="mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <p>{message}</p>
          {action && (
            <Link
              to={action.to}
              className="mt-1 inline-flex items-center gap-1 font-bold text-ink underline underline-offset-2 hover:opacity-80"
            >
              <span>{action.label}</span>
              <ArrowRight size={12} />
            </Link>
          )}
        </div>
        <button
          type="button"
          onClick={() => onDismiss()}
          aria-label="Dismiss error"
          className="shrink-0 rounded-full p-0.5 hover:bg-destructive/10"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}

export function HostSignInPrompt() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-5 pb-10 pt-2">
      <div className="w-full rounded-[32px] border border-border bg-secondary/45 px-6 py-9 text-center">
        <h2 className="gs-title text-[30px] leading-[1.06] text-foreground">
          Sign in to manage your Studio
        </h2>
        <p className="mx-auto mt-3 max-w-[280px] text-[14px] leading-relaxed text-muted-foreground">
          Sign in to draft workshops, manage sessions, and track guest bookings
          in Bangkok.
        </p>
        <Link
          to="/login"
          className="gs-btn mt-7 w-full bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
        >
          SIGN IN
        </Link>
      </div>
    </div>
  );
}

export function HostStudioOnboardingPrompt() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-5 pb-10 pt-2">
      <div className="w-full rounded-[32px] border border-border bg-secondary/45 px-6 py-9 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/25 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.12em] text-brand-foreground">
          <Sparkles size={12} />
          HOST ONBOARDING
        </span>
        <h2 className="gs-title mt-5 text-[30px] leading-[1.06] text-foreground">
          Set up your Studio first
        </h2>
        <p className="mx-auto mt-3 max-w-[285px] text-[14px] leading-relaxed text-muted-foreground">
          Tell us your Studio name and Bangkok neighborhood to start drafting
          workshops.
        </p>
        <Link
          to="/onboarding/host"
          className="gs-btn mt-7 w-full bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
        >
          START HOST ONBOARDING
        </Link>
      </div>
    </div>
  );
}

export function HostFirstListingPrompt() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-5 pb-10 pt-2">
      <div className="w-full rounded-[32px] border border-border bg-secondary/45 px-6 py-9 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/25 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.12em] text-brand-foreground">
          <Sparkles size={12} />
          HOST CRM
        </span>

        <div className="relative mx-auto mt-6 flex h-20 w-20 items-center justify-center rounded-[26px] bg-ink text-brand shadow-md">
          <Store size={32} strokeWidth={1.8} />
          <span
            aria-hidden="true"
            className="absolute -bottom-1.5 -right-1.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-background bg-brand text-brand-foreground shadow-xs"
          >
            <Plus size={14} strokeWidth={3} />
          </span>
        </div>

        <h2 className="gs-title mt-6 text-[32px] leading-[1.04] text-foreground">
          Host your first workshop
        </h2>
        <p className="mx-auto mt-3 max-w-[285px] text-[14px] leading-relaxed text-muted-foreground">
          Create a Bangkok experience and publish it live to Discover. Manage
          sessions and check in guests right from your phone.
        </p>

        <Link
          to="/host/new"
          className="gs-btn mt-7 w-full bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
        >
          CREATE WORKSHOP
        </Link>

        <Link
          to="/discover"
          className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-bold text-foreground/80 transition hover:text-foreground"
        >
          <span>Explore Discover</span>
          <ArrowRight size={14} />
        </Link>
      </div>
    </div>
  );
}
