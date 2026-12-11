import path from 'node:path';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Load local gitignored credentials for integration tests
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `Missing required env var ${name}. Populate .env.local with Supabase credentials before running integration tests.`,
    );
  }
  return value;
}

export const SUPABASE_URL = requireEnv('VITE_SUPABASE_URL');
export const SUPABASE_ANON_KEY = requireEnv('VITE_SUPABASE_ANON_KEY');
export const SUPABASE_SERVICE_ROLE_KEY = requireEnv(
  'SUPABASE_SERVICE_ROLE_KEY',
);

const CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;

export function createAdminClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CLIENT_OPTIONS);
}

export function createAnonClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, CLIENT_OPTIONS);
}

export interface TestUserContext {
  id: string;
  email: string;
  client: SupabaseClient;
}

// Files run in parallel on one database: keep every email, slug and name unique per run.
export class TestUserRegistry {
  private readonly adminClient: SupabaseClient;
  private readonly createdUserIds: string[] = [];

  constructor(adminClient: SupabaseClient) {
    this.adminClient = adminClient;
  }

  async createUser(options: {
    label: string;
    displayName?: string;
    isAdmin?: boolean;
  }): Promise<TestUserContext> {
    const suffix = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const email = `itest-${options.label}-${suffix}@goooodstuff.test`;
    const password = `Test!${crypto.randomBytes(12).toString('hex')}`;

    const { data: created, error: createError } =
      await this.adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: options.displayName
          ? { display_name: options.displayName }
          : undefined,
      });

    if (createError || !created.user) {
      throw new Error(
        `Failed to create test user (${options.label}): ${createError?.message ?? 'unknown error'}`,
      );
    }

    const userId = created.user.id;
    this.createdUserIds.push(userId);

    if (options.isAdmin) {
      const { error: promoteError } = await this.adminClient
        .from('profiles')
        .update({ is_admin: true })
        .eq('id', userId);

      if (promoteError) {
        throw new Error(
          `Failed to promote test admin (${options.label}): ${promoteError.message}`,
        );
      }
    }

    const client = createAnonClient();
    const { error: signInError } = await client.auth.signInWithPassword({
      email,
      password,
    });

    if (signInError) {
      throw new Error(
        `Failed to sign in test user (${options.label}): ${signInError.message}`,
      );
    }

    return { id: userId, email, client };
  }

  async cleanupAll(): Promise<void> {
    const ids = [...this.createdUserIds].reverse();
    this.createdUserIds.length = 0;

    for (const id of ids) {
      const { error } = await this.adminClient.auth.admin.deleteUser(id);
      if (error) {
        console.warn(`Cleanup warning for user ${id}: ${error.message}`);
      }
    }
  }
}
