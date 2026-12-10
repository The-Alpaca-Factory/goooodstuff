import type { StudioVerificationStatus } from '../lib/supabase';

export function formatStudioTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function getStatusBadgeConfig(status: StudioVerificationStatus): {
  label: string;
  className: string;
} {
  if (status === 'approved') {
    return {
      label: 'Approved',
      className:
        'border border-success/25 bg-[var(--brand)]/20 text-[var(--brand-foreground)]',
    };
  }
  if (status === 'rejected') {
    return {
      label: 'Rejected',
      className:
        'border border-destructive/25 bg-destructive/10 text-destructive',
    };
  }
  if (status === 'unverified') {
    return {
      label: 'Unverified',
      className: 'border border-border bg-secondary text-muted-foreground',
    };
  }
  return {
    label: 'Pending',
    className: 'border border-amber-500/30 bg-amber-50 text-amber-800',
  };
}

export function countApplicationsByStatus(
  applications: ReadonlyArray<{
    verification_status: StudioVerificationStatus;
  }>,
): Record<StudioVerificationStatus, number> {
  let unverified = 0;
  let pending = 0;
  let approved = 0;
  let rejected = 0;
  for (const app of applications) {
    if (app.verification_status === 'approved') approved += 1;
    else if (app.verification_status === 'rejected') rejected += 1;
    else if (app.verification_status === 'unverified') unverified += 1;
    else pending += 1;
  }
  return { unverified, pending, approved, rejected };
}

export function filterAdminQueueApplications<
  T extends { verification_status: StudioVerificationStatus },
>(applications: ReadonlyArray<T>): T[] {
  return applications.filter((app) => app.verification_status !== 'unverified');
}
