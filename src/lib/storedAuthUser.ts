// supabase-js keeps the session under this key: sb-<project ref>-auth-token
export function authStorageKey(supabaseUrl: string): string {
  try {
    return `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;
  } catch {
    return '';
  }
}

// The ID of the User whose saved session cannot be refreshed without a connection. Null when nothing readable is saved.
export function readStoredAuthUserId(
  supabaseUrl: string,
  storage: Pick<Storage, 'getItem'> | null = typeof window === 'undefined'
    ? null
    : window.localStorage,
): string | null {
  const key = authStorageKey(supabaseUrl);
  if (!key || !storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const id = (JSON.parse(raw) as { user?: { id?: unknown } } | null)?.user
      ?.id;
    return typeof id === 'string' && id ? id : null;
  } catch {
    return null;
  }
}
