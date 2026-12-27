// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestScheduleImport } from '../../src/services/scheduleImportService';

vi.mock('../../src/lib/supabase', () => ({
  getSupabase: async () => ({
    auth: {
      getSession: async () => ({ data: { session: { access_token: 't' } } }),
    },
  }),
}));

const send = () =>
  requestScheduleImport(
    { kind: 'text', text: 'Clay 18:30' },
    new AbortController().signal,
  );
const fetchGives = (result: () => Promise<Response>) =>
  vi.stubGlobal('fetch', vi.fn(result));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('an import request that gets no answer from the Worker', () => {
  it('reads a platform error page as a failed read', async () => {
    fetchGives(
      async () => new Response('<h1>Error 1102</h1>', { status: 503 }),
    );
    await expect(send()).resolves.toStrictEqual({
      ok: false,
      error: 'import_failed',
    });
  });

  it('does not blame the schedule for a dropped connection', async () => {
    fetchGives(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(send()).resolves.toStrictEqual({
      ok: false,
      error: 'interrupted',
    });
  });

  it('asks to check the connection when the phone is offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    fetchGives(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(send()).resolves.toStrictEqual({
      ok: false,
      error: 'connection',
    });
  });
});
