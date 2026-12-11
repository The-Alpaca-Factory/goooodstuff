import { createClient } from '@supabase/supabase-js';
import { isSupabaseConfigured } from './supabase';

export const supabase = isSupabaseConfigured
  ? createClient(
      (import.meta.env.VITE_SUPABASE_URL as string).trim(),
      (import.meta.env.VITE_SUPABASE_ANON_KEY as string).trim(),
      {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      },
    )
  : null;
