// The Auth session a token belongs to. It stays the same across refreshes and is new on each sign-in.
function sessionOf(token: string): string {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const id = (JSON.parse(atob(payload)) as { session_id?: unknown })
      .session_id;
    return typeof id === 'string' && id ? id : token;
  } catch {
    return token;
  }
}

// auth-js saves the session it started a /user request with, or removes whatever is saved when that session is gone.
// A late answer for a session that is no longer saved must not reach it.
export function dropStaleUserAnswers(
  doFetch: typeof fetch,
  savedToken: () => string | null,
): typeof fetch {
  return async (input, init) => {
    const response = await doFetch(input, init);
    const url = new URL(input instanceof Request ? input.url : String(input));
    const sent = new Headers(init?.headers)
      .get('Authorization')
      ?.replace(/^Bearer /, '');
    if (!sent || !url.pathname.endsWith('/auth/v1/user')) return response;
    const save = init?.method === 'PUT';
    if (!save && response.ok) return response;
    // Read the body first, so nothing can sign out between this check and auth-js saving
    const body = await response.text();
    const saved = savedToken();
    // With nothing saved, a late removal is harmless but a late save is not
    const stale = saved === null ? save : sessionOf(saved) !== sessionOf(sent);
    if (stale) throw new Error('The Auth session changed before the answer');
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };
}
