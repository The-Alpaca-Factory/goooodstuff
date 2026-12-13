export type Result<T extends object = object> = T & { error: string | null };

// Supabase returns untyped rows for string selects and RPCs; these are the only places that cast them.
export function rowFrom<T>(data: unknown): T {
  return data as T;
}

export function rowsFrom<T>(data: unknown): T[] {
  return (data ?? []) as T[];
}
