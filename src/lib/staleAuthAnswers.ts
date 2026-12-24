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
// A late answer for a session that has since ended must not reach it.
export function dropStaleUserAnswers(
  doFetch: typeof fetch,
  savedToken: () => string | null,
): typeof fetch {
  // Seen on the sign-out request itself, so it also works when storage is blocked and auth-js keeps the session in memory
  const signedOut = new Set<string>();
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const sent = new Headers(init?.headers)
      .get('Authorization')
      ?.replace(/^Bearer /, '');
    if (!sent) return doFetch(input, init);
    const session = sessionOf(sent);
    if (
      url.pathname.endsWith('/auth/v1/logout') &&
      url.searchParams.get('scope') !== 'others'
    ) {
      signedOut.add(session);
    }
    if (!url.pathname.endsWith('/auth/v1/user')) return doFetch(input, init);
    const before = savedToken();
    // Storage that does not hold this session now cannot tell later that it ended
    const stored = before !== null && sessionOf(before) === session;
    const response = await doFetch(input, init);
    const save = init?.method === 'PUT';
    if (!save && response.ok) return response;
    // Read the body first, so nothing can sign out between this check and auth-js saving
    const body = await response.text();
    const after = savedToken();
    // With nothing saved, a late removal is harmless but a late save is not
    const replaced =
      stored && (after === null ? save : sessionOf(after) !== session);
    if (signedOut.has(session) || replaced) {
      throw new Error('The Auth session changed before the answer');
    }
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };
}
