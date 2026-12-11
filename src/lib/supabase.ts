import { createClient, type SupabaseClient } from '@supabase/supabase-js';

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
  default_meeting_point: string;
  default_meeting_note: string;
  default_google_maps_url: string | null;
  default_promptpay_qr_url: string | null;
  default_promptpay_account_name: string | null;
  default_promptpay_id: string | null;
  host_contact: string | null;
  created_at: string;
  updated_at: string;
}

export type StudioPrivateField =
  | 'verification_link'
  | 'verification_note'
  | 'verification_documents'
  | 'rejection_note'
  | 'host_contact';

export type StudioPublicRow = Omit<StudioRow, StudioPrivateField>;

// Anon and non-owners cannot SELECT the private columns; owners and admins read them via studioPrivateFields.ts.
export const STUDIO_PUBLIC_COLUMNS =
  'id, owner_id, name, bio, primary_neighborhood, teaching_categories, custom_categories, verification_status, verified_at, default_meeting_point, default_meeting_note, default_google_maps_url, default_promptpay_qr_url, default_promptpay_account_name, default_promptpay_id, created_at, updated_at';

const supabaseUrl =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export const isSupabaseConfigured: boolean = Boolean(
  supabaseUrl && supabaseAnonKey,
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
