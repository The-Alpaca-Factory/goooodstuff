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
  created_at: string;
  updated_at: string;
}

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
