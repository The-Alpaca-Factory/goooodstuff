import type { Json } from '../lib/database.types';

export type Result<T extends object = object> = T & { error: string | null };

// Supabase returns untyped rows for string selects and RPCs; these are the only places that cast them.
export function rowFrom<T>(data: unknown): T {
  return data as T;
}

export function rowsFrom<T>(data: unknown): T[] {
  return (data ?? []) as T[];
}

// The generated RPC types mark nullable text arguments as optional, but the functions accept null and callers send it.
export function nullableArg(value: string | null): string | undefined {
  return value as string | undefined;
}

// Generated Json rejects interfaces without an index signature; the value is plain JSON data.
export function asJson(value: unknown): NonNullable<Json> {
  return value as NonNullable<Json>;
}
