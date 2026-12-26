import { readStoredAuthUserId } from './storedAuthUser';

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

// Refresh tokens not used up yet, sent or just answered, and those of a sign-out that did not wait for them
const openRefreshes = new Set<string>();
const endedRefreshes = new Set<string>();

// Call when a sign-out stops waiting: no refresh of that session may bring it back. Returns the ended refresh tokens.
export function endOpenRefreshes(): ReadonlySet<string> {
  openRefreshes.forEach((token) => endedRefreshes.add(token));
  return endedRefreshes;
}

// auth-js keeps a session in memory that storage cleanup cannot reach, so the late answer must not reach it
export function dropEndedRefreshes(doFetch: typeof fetch): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const token =
      url.pathname.endsWith('/auth/v1/token') &&
      url.searchParams.get('grant_type') === 'refresh_token'
        ? parseRefreshToken(String(init?.body))
        : null;
    if (!token) return doFetch(input, init);
    openRefreshes.add(token);
    let response: Response;
    let body: string;
    try {
      response = await doFetch(input, init);
      // Read the body first, so a sign-out cannot come between this check and auth-js reading it
      body = await response.text();
    } catch (error) {
      if (!endedRefreshes.has(token)) throw error;
      return refreshRejection();
    }
    if (endedRefreshes.has(token)) {
      const { accessToken } = parseSessionAnswer(body);
      if (response.ok && accessToken) {
        revokeSession(doFetch, url, init, accessToken);
      }
      return refreshRejection();
    }
    // A server error leaves the token to be sent again
    if (response.status < 500) openRefreshes.delete(token);
    // auth-js saves after more async steps, so a sign-out can still come: it must find the new token
    const next = response.ok ? parseRefreshToken(body) : null;
    if (next) openRefreshes.add(next);
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };
}

// A rejection, not an error: auth-js then removes the session and does not retry
function refreshRejection(): Response {
  return new Response(
    JSON.stringify({
      error_code: 'refresh_token_not_found',
      msg: 'Signed out before the answer',
    }),
    { status: 400, headers: { 'content-type': 'application/json' } },
  );
}

function parseRefreshToken(body: string): string | null {
  try {
    const { refresh_token: token } = JSON.parse(body) as {
      refresh_token?: unknown;
    };
    return typeof token === 'string' && token ? token : null;
  } catch {
    return null;
  }
}

// Ends only the session of this token
function revokeSession(
  doFetch: typeof fetch,
  authUrl: URL,
  init: RequestInit | undefined,
  accessToken: string,
): void {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  void doFetch(new URL('logout?scope=local', authUrl).href, {
    method: 'POST',
    headers,
  }).catch(() => undefined);
}

export const LATE_SIGN_IN = 'Another User signed in before the answer';

function isSignInRequest(url: URL): boolean {
  return (
    url.pathname.endsWith('/auth/v1/verify') ||
    (url.pathname.endsWith('/auth/v1/token') &&
      url.searchParams.get('grant_type') === 'password')
  );
}

// The write test of auth-js, at its size: when it fails, auth-js keeps the session in memory.
// Not larger: after a yes, auth-js stays on localStorage even when a new session does not fit.
export function storageWorks(): boolean {
  try {
    const key = `gsst-${Math.random()}${Math.random()}`;
    window.localStorage.setItem(key, key);
    window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

let authSaves: boolean | undefined;

// What auth-js decided when the client was made: false means it keeps the session in memory
export const authSavesSession = () => authSaves ?? storageWorks();

// The saved User, where it stands in for the signed-in one: a session kept in memory leaves an old one, which names nobody.
// No storage test here: it writes, and these callers run on each read and render.
export function readSignedInStoredUserId(): string | null {
  // Until the client is made, nothing is kept in memory, so the saved session is the only identity
  return authSaves === false ? null : readStoredAuthUserId();
}

// auth-js saves the session of a sign-in answer itself, so a late one must be stopped here
export function dropLateSignIns(
  doFetch: typeof fetch,
  savedUserId: () => string | null,
): typeof fetch {
  // Once, as auth-js does it
  const saves = (authSaves = storageWorks());
  // Only for a session kept in memory: this tab does not see a sign-out in another tab
  let lastSignedIn: string | null = null;
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    // A sign-out in this tab ends what it keeps in memory
    if (
      url.pathname.endsWith('/auth/v1/logout') &&
      url.searchParams.get('scope') !== 'others'
    ) {
      lastSignedIn = null;
    }
    if (!isSignInRequest(url)) return doFetch(input, init);
    const signedInUser = () => (saves ? savedUserId() : lastSignedIn);
    const before = signedInUser();
    const emailChange = String(init?.body).includes('"type":"email_change"');
    const response = await doFetch(input, init);
    // Read the body first, so nothing can sign in between this check and auth-js saving
    const body = await response.text();
    const answer = parseSessionAnswer(body);
    const now = signedInUser();
    // An email change needs its User still signed in; a sign-in may also follow a session that was removed
    const late =
      now !== before &&
      (emailChange || (now !== null && now !== answer.userId));
    if (late) {
      // Ends only the session in this answer. It is never saved, so it must not stay usable.
      if (answer.accessToken) {
        revokeSession(doFetch, url, init, answer.accessToken);
      }
      throw new Error(LATE_SIGN_IN);
    }
    if (answer.accessToken) lastSignedIn = answer.userId;
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };
}

function parseSessionAnswer(body: string): {
  accessToken: string | null;
  userId: string | null;
} {
  try {
    const { access_token: token, user } = JSON.parse(body) as {
      access_token?: unknown;
      user?: { id?: unknown };
    };
    return {
      accessToken: typeof token === 'string' ? token : null,
      userId: typeof user?.id === 'string' ? user.id : null,
    };
  } catch {
    return { accessToken: null, userId: null };
  }
}
