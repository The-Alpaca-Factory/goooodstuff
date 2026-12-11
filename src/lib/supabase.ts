import type { SupabaseClient } from '@supabase/supabase-js';

export type StudioVerificationStatus =
  | 'unverified'
  | 'pending'
  | 'approved'
  | 'rejected';

export interface ProfileRow {
  id: string;
  display_name: string;
  email: string | null;
  contact_phone_or_line: string | null;
  is_admin: boolean;
  interests: string[];
  custom_categories: string[];
  favorite_neighborhoods: string[];
  onboarding_completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface StudioRow {
  id: string;
  owner_id: string;
  name: string;
  bio: string;
  primary_neighborhood: string;
  teaching_categories: string[];
  custom_categories: string[];
  verification_status: StudioVerificationStatus;
  verification_link: string | null;
  verification_note: string | null;
  verification_documents: unknown[];
  rejection_note: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export type StudioPrivateField =
  | 'verification_link'
  | 'verification_note'
  | 'verification_documents'
  | 'rejection_note';

export type StudioPublicRow = Omit<StudioRow, StudioPrivateField>;

// Anon and non-owners cannot SELECT the private columns; owners and admins read them via studioPrivateFields.ts.
export const STUDIO_PUBLIC_COLUMNS =
  'id, owner_id, name, bio, primary_neighborhood, teaching_categories, custom_categories, verification_status, verified_at, created_at, updated_at';

export const isSupabaseConfigured: boolean = Boolean(
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() &&
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim(),
);

let clientPromise: Promise<SupabaseClient | null> | null = null;

// supabase-js is 160 kB, so first paint code loads it on demand; lazy pages import `supabase` from ./supabaseClient
export function getSupabase(): Promise<SupabaseClient | null> {
  if (!isSupabaseConfigured) return Promise.resolve(null);
  clientPromise ??= import('./supabaseClient').then((m) => m.supabase);
  return clientPromise;
}
