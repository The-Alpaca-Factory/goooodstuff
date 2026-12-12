const INVALID_SESSION_CODES = new Set([
  'user_not_found',
  'session_not_found',
  'bad_jwt',
]);

// Retryable fetch errors and 5xx must keep the session: only a definite server verdict signs the user out.
export function isInvalidAuthSessionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const { name, code, status } = error as {
    name?: unknown;
    code?: unknown;
    status?: unknown;
  };
  if (name === 'AuthRetryableFetchError') return false;
  // auth-js maps a server session_not_found to this error and has already removed the session.
  if (name === 'AuthSessionMissingError') return true;
  if (typeof code === 'string' && INVALID_SESSION_CODES.has(code)) return true;
  return status === 401 || status === 403;
}
