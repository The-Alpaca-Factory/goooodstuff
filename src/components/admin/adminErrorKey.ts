import { isNetworkErrorMessage } from '../../lib/connectivity';

export type AdminErrorKey =
  | 'error.noteRequired'
  | 'error.signInRequired'
  | 'error.adminRequired'
  | 'error.approveForbidden'
  | 'error.rejectForbidden'
  | 'error.statusForbidden'
  | 'error.network'
  | 'error.loadFailed'
  | 'error.approveFailed'
  | 'error.rejectFailed';

// The service and database messages a Platform Admin can act on.
const KNOWN_ERRORS = new Map<string, AdminErrorKey>([
  ['Authentication required.', 'error.signInRequired'],
  ['Forbidden: platform admin access required.', 'error.adminRequired'],
  [
    'Forbidden: only platform admins can approve studios (or studio not found).',
    'error.approveForbidden',
  ],
  [
    'Forbidden: only platform admins can reject studios (or studio not found).',
    'error.rejectForbidden',
  ],
  [
    'Forbidden: only platform admins can update studio verification status',
    'error.statusForbidden',
  ],
  ['A rejection note is required.', 'error.noteRequired'],
]);

export function adminErrorKey(
  message: string | null,
  fallback: 'error.loadFailed' | 'error.approveFailed' | 'error.rejectFailed',
): AdminErrorKey {
  const known = KNOWN_ERRORS.get(message ?? '');
  if (known) return known;
  return isNetworkErrorMessage(message) ? 'error.network' : fallback;
}
