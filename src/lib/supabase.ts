import type { SupabaseClient as BaseSupabaseClient } from '@supabase/supabase-js';
import type { StudioHostMember } from '../../shared/types';
import type { Database } from './database.types';
import { connectivity, reportingFetch } from './connectivity';
import { nameEmptyErrors } from './nameEmptyErrors';
import {
  dropEndedRefreshes,
  dropLateSignIns,
  dropStaleUserAnswers,
} from './staleAuthAnswers';
import { readStoredAccessToken, readStoredAuthUserId } from './storedAuthUser';

type SupabaseClient = BaseSupabaseClient<Database>;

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
  language: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudioRow {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  bio: string;
  photo_url?: string | null;
  primary_neighborhood: string;
  teaching_categories: string[];
  custom_categories: string[];
  social_links?: string[];
  hosts?: StudioHostMember[];
  verification_status: StudioVerificationStatus;
  verification_link: string | null;
  verification_note: string | null;
  verification_documents: unknown[];
  rejection_note: string | null;
  verified_at: string | null;
  default_meeting_point: string;
  default_meeting_note: string;
  default_google_maps_url: string | null;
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
  'id, owner_id, name, slug, bio, photo_url, primary_neighborhood, teaching_categories, custom_categories, social_links, hosts, verification_status, verified_at, default_meeting_point, default_meeting_note, default_google_maps_url, created_at, updated_at';

const supabaseUrl =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

const hasSignInTokens = (hash: string) =>
  new URLSearchParams(hash.replace(/^#/, '')).has('access_token');

// auth-js reads an email link's tokens only when the client is made, so a route change before that must not lose them
let emailLinkHash =
  typeof window !== 'undefined' && hasSignInTokens(window.location?.hash ?? '')
    ? window.location.hash
    : '';

function restoreEmailLinkHash(): void {
  if (!emailLinkHash || hasSignInTokens(window.location.hash)) return;
  const { pathname, search } = window.location;
  window.history.replaceState(
    window.history.state,
    '',
    `${pathname}${search}${emailLinkHash}`,
  );
}

let clientPromise: Promise<SupabaseClient> | null = null;
const loadedListeners = new Set<() => void>();
let importFailed = false;
let repeatImport = false;

// True while an import runs that has failed before: main.tsx must not reload the page for it
export const isRepeatClientImport = () => repeatImport;

export function onSupabaseLoaded(fn: () => void): () => void {
  loadedListeners.add(fn);
  return () => {
    loadedListeners.delete(fn);
  };
}

// supabase-js is a separate chunk that loads on first use, so the first screen never waits for it.
export function getSupabase(): Promise<SupabaseClient> {
  if (clientPromise) return clientPromise;
  // Also before the import: a stale chunk reloads the page, and the URL must still hold the tokens then
  restoreEmailLinkHash();
  repeatImport = importFailed;
  clientPromise = import('@supabase/supabase-js').then(
    ({ createClient }) => {
      restoreEmailLinkHash();
      const client = createClient<Database>(supabaseUrl, supabaseAnonKey, {
        global: {
          fetch: dropStaleUserAnswers(
            dropLateSignIns(
              dropEndedRefreshes(nameEmptyErrors(reportingFetch)),
              () => readStoredAuthUserId(supabaseUrl),
            ),
            () => readStoredAccessToken(supabaseUrl),
          ),
        },
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      });
      emailLinkHash = '';
      repeatImport = false;
      loadedListeners.forEach((fn) => fn());
      return client;
    },
    (error: unknown) => {
      clientPromise = null;
      importFailed = true;
      repeatImport = false;
      throw error;
    },
  );
  return clientPromise;
}

type AuthMethod =
  | 'getSession'
  | 'getUser'
  | 'signInWithOtp'
  | 'verifyOtp'
  | 'signInWithPassword'
  | 'signInWithOAuth'
  | 'linkIdentity'
  | 'updateUser'
  | 'reauthenticate'
  | 'resetPasswordForEmail'
  | 'signOut';

// Only awaited async calls work through the lazy facade; sync APIs (getPublicUrl, onAuthStateChange, channel) need getSupabase().
export interface DbClient {
  from: SupabaseClient['from'];
  rpc: SupabaseClient['rpc'];
  storage: {
    from(
      bucket: string,
    ): Pick<
      ReturnType<SupabaseClient['storage']['from']>,
      'upload' | 'createSignedUrl' | 'createSignedUrls'
    >;
  };
  auth: Pick<SupabaseClient['auth'], AuthMethod>;
}

type ChainStep = { prop: string | symbol } | { args: unknown[] };

function replay(client: SupabaseClient, steps: ChainStep[]): unknown {
  let value: unknown = client;
  let owner: unknown = client;
  for (const step of steps) {
    if ('prop' in step) {
      owner = value;
      value = (value as Record<string | symbol, unknown>)[step.prop];
    } else {
      value = (value as (...args: unknown[]) => unknown).apply(
        owner,
        step.args,
      );
    }
  }
  return value;
}

// Records the call chain and runs it on the real client when awaited, so services keep their synchronous `client.from(...)` code.
// Chunk load failure (offline, stale tab after a deploy): keep the { data, error } shape the callers read.
function loadFailure(steps: ChainStep[], error: unknown): unknown {
  const first = steps[0];
  const message = error instanceof Error ? error.message : 'Network error';
  const isAuth = first && 'prop' in first && first.prop === 'auth';
  return {
    data: isAuth ? { user: null, session: null } : null,
    error: { message },
  };
}

function deferredChain(steps: ChainStep[]): unknown {
  return new Proxy(function deferred() {}, {
    get(_target, prop) {
      if (prop === 'then' && steps.length > 0) {
        return (
          onFulfilled?: (value: unknown) => unknown,
          onRejected?: (reason: unknown) => unknown,
        ) =>
          getSupabase()
            .then(
              (client) => replay(client, steps),
              (error: unknown) => {
                connectivity.reportNetworkFailure();
                return loadFailure(steps, error);
              },
            )
            .then(onFulfilled, onRejected);
      }
      return deferredChain([...steps, { prop }]);
    },
    apply(_target, _this, args) {
      return deferredChain([...steps, { args }]);
    },
  });
}

const CLIENT_KEYS = new Set(['from', 'rpc', 'auth', 'storage', 'functions']);

const lazyClient = new Proxy({} as DbClient, {
  get(_target, prop) {
    return typeof prop === 'string' && CLIENT_KEYS.has(prop)
      ? deferredChain([{ prop }])
      : undefined;
  },
  has: (_target, prop) => typeof prop === 'string' && CLIENT_KEYS.has(prop),
});

export const supabase: DbClient = lazyClient;

let anonClientPromise: Promise<SupabaseClient> | null = null;

// Reads as a Visitor does: it sends no session, so RLS gives an owner or a Platform Admin nothing more
export function getAnonSupabase(): Promise<SupabaseClient> {
  anonClientPromise ??= import('@supabase/supabase-js').then(
    ({ createClient }) =>
      createClient<Database>(supabaseUrl, supabaseAnonKey, {
        accessToken: async () => null,
        global: { fetch: nameEmptyErrors(reportingFetch) },
      }),
    (error: unknown) => {
      anonClientPromise = null;
      connectivity.reportNetworkFailure();
      throw error;
    },
  );
  return anonClientPromise;
}
