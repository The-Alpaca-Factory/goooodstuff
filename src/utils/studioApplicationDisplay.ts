import type {
  ProfileRow,
  StudioRow,
  StudioVerificationStatus,
} from '../lib/supabase';
import type { UserProfile } from '../types';
import { resolveVerificationContactPrefill } from './studioVerification';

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

export interface StudioSummaryView {
  name: string;
  neighborhood: string;
  bio: string;
  teachingCategories: string[];
  customCategories: string[];
  status: StudioVerificationStatus;
  verificationLink: string | null;
  verificationNote: string | null;
  rejectionNote: string | null;
  verifiedAt: string | null;
  contact: string;
}

export function buildStudioSummary(options: {
  isSupabaseConfigured: boolean;
  activeStudio: StudioRow | null;
  dbProfile: ProfileRow | null;
  hasLocalStudio: boolean;
  profile: UserProfile;
}): StudioSummaryView | null {
  const { activeStudio, dbProfile, hasLocalStudio, profile } = options;
  if (options.isSupabaseConfigured) {
    if (!activeStudio) return null;
    return {
      name: activeStudio.name,
      neighborhood: activeStudio.primary_neighborhood || 'Bangkok',
      bio: activeStudio.bio ?? '',
      teachingCategories: activeStudio.teaching_categories ?? [],
      customCategories: activeStudio.custom_categories ?? [],
      status: activeStudio.verification_status,
      verificationLink: activeStudio.verification_link ?? null,
      verificationNote: activeStudio.verification_note ?? null,
      rejectionNote: activeStudio.rejection_note ?? null,
      verifiedAt: activeStudio.verified_at ?? null,
      contact: resolveVerificationContactPrefill({
        isSupabaseConfigured: true,
        dbContact: dbProfile?.contact_phone_or_line,
      }),
    };
  }

  if (!hasLocalStudio) return null;
  return {
    name: profile.studioName?.trim() || `${profile.name}'s Studio`,
    neighborhood: profile.savedAreas[0]?.trim() || 'Bangkok',
    bio: profile.hostBio?.trim() || '',
    teachingCategories: profile.interests ?? [],
    customCategories: profile.customCategories ?? [],
    status: profile.studioVerificationStatus ?? 'unverified',
    verificationLink: profile.studioVerificationLink ?? null,
    verificationNote: profile.studioVerificationNote ?? null,
    rejectionNote: profile.studioRejectionNote ?? null,
    verifiedAt: null,
    contact: resolveVerificationContactPrefill({
      isSupabaseConfigured: false,
      localContact: profile.contact,
    }),
  };
}
