import { supabase } from '../lib/supabase';
import type { DbClient } from '../lib/supabase';
import { getSessionUser } from '../lib/sessionUser';

export function unwrapJoin<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export function resolveClient(options?: { client?: DbClient }): DbClient {
  return options?.client ?? supabase;
}

// The screen shows nothing for this one: another User holds the session now
export const NOT_OWNER_ERROR = 'The signed-in User changed.';

// The session is checked because an Admin passes RLS for every User
export async function getOwnerError(
  client: DbClient,
  ownerId: string,
  signInMessage: string,
  otherUserMessage = signInMessage,
): Promise<string | null> {
  const {
    data: { user },
    error,
  } = await getSessionUser(client);
  if (error) return error.message || signInMessage;
  if (!user) return signInMessage;
  return user.id === ownerId ? null : otherUserMessage;
}

// For a read stored under a User's ID: true when its data must not be stored there
export async function isSessionOfAnother(
  client: DbClient,
  ownerId: string,
): Promise<boolean> {
  const {
    data: { user },
    error,
  } = await getSessionUser(client);
  return !error && user?.id !== ownerId;
}

export function randomShortHex(length = 6): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.getRandomValues === 'function'
  ) {
    const bytes = new Uint8Array(Math.ceil(length / 2));
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, length);
  }
  return Math.random()
    .toString(16)
    .slice(2, 2 + length)
    .padEnd(length, '0');
}

export function extensionForMime(mimeType: string): string {
  switch (mimeType.toLowerCase()) {
    case 'image/png':
      return '.png';
    case 'image/webp':
      return '.webp';
    case 'image/jpeg':
    case 'image/jpg':
      return '.jpg';
    default:
      return '';
  }
}

interface SanitizeFilenameOptions {
  defaultStem: string;
  maxStemLength: number;
  keepRawExtension: boolean;
}

export function sanitizeUploadFilename(
  filename: string,
  mimeType: string,
  options: SanitizeFilenameOptions,
): string {
  const baseOnly = filename.split(/[\\/]/).pop() ?? options.defaultStem;
  const dotIdx = baseOnly.lastIndexOf('.');
  const rawStem = dotIdx > 0 ? baseOnly.slice(0, dotIdx) : baseOnly;
  const safeStem =
    rawStem
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, options.maxStemLength) || options.defaultStem;
  const rawExt = dotIdx > 0 ? baseOnly.slice(dotIdx).toLowerCase() : '';
  const fallbackExt =
    options.keepRawExtension && /^\.[a-z0-9]{1,8}$/.test(rawExt)
      ? rawExt
      : '.jpg';
  return `${safeStem}${extensionForMime(mimeType) || fallbackExt}`;
}

export function buildUploadObjectPath(
  userId: string,
  safeName: string,
  hexLength: number,
): string {
  return `${userId}/${Date.now()}-${randomShortHex(hexLength)}-${safeName}`;
}
