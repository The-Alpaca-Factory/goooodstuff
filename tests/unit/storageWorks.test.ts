// @vitest-environment jsdom
// The app's storage test must agree with the one auth-js makes at client creation (#823).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const items = new Map<string, string>();
const writes: number[] = [];

// Almost full storage: a write of more than `room` characters does not fit
function stubStorage(room: number) {
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      writes.push(key.length + value.length);
      if (key.length + value.length > room) {
        throw new DOMException('full', 'QuotaExceededError');
      }
      items.set(key, value);
    },
    removeItem: (key: string) => void items.delete(key),
  });
}

const load = async () =>
  (await import('../../src/lib/staleAuthAnswers')).storageWorks;

beforeEach(() => {
  vi.resetModules();
  items.clear();
  writes.length = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('storageWorks', () => {
  it('writes a test as large as the one of auth-js, so the two agree', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1234567890123456);
    stubStorage(Infinity);
    // Imported after the stub: auth-js takes the storage it finds
    const { createClient } = await import('@supabase/supabase-js');
    // auth-js remembers its own answer, so this is the only client of this file that makes the test
    createClient('http://proj.supabase.test', 'anon');
    const authJs = writes[0];
    writes.length = 0;
    (await load())();
    expect(writes).toEqual([authJs]);
    expect(items.size).toBe(0);
  });

  // A larger test would say no while auth-js still reads and writes localStorage
  it.each([
    [40, false],
    [200, true],
  ])('with room for %i characters answers %s', async (room, works) => {
    stubStorage(room);
    expect((await load())()).toBe(works);
    expect(items.size).toBe(0);
  });
});
