import { isNetworkFailureMessage } from './offlineCopy';

// The message key for an error text from a service: its raw text is never shown.
export function errorKey(message: string): 'errors.network' | 'errors.generic' {
  return isNetworkFailureMessage(message) ? 'errors.network' : 'errors.generic';
}
