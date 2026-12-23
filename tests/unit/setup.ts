import { vi } from 'vitest';
import { blockSockets } from './helpers/socketGuard';
// The app entry starts i18next before any render, so a component test needs it too.
import '../../src/i18n/i18n';

// A unit test that forgets to stub fetch must fail, not reach a real API such as Slip2Go and spend its tokens.
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = input instanceof Request ? input.url : String(input);
  // The connectivity store probes this after a failed call; a failed probe would turn the app offline for the rest of the file.
  if (new URL(url, 'http://localhost').pathname.endsWith('/api/health')) {
    return new Response('{}', { status: 200 });
  }
  throw new Error(
    `Unit tests must not make network calls: stub fetch for ${url}`,
  );
}) as typeof fetch;

blockSockets();

// Saving the offline copy reads the Host Contact over the network (#447); a page test must not reach it. Tests of the saver use vi.importActual.
vi.mock('../../src/services/offlineBookingsSync', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../../src/services/offlineBookingsSync')
  >()),
  saveBookingListOffline: vi.fn(async () => {}),
  saveBookingOffline: vi.fn(async () => {}),
}));
