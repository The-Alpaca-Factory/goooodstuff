import { beforeEach, describe, expect, it } from 'vitest';
import {
  GUEST_HANDOFF_TTL_MS,
  clearGuestHandoff,
  pruneExpiredGuestHandoff,
  readGuestHandoff,
  saveGuestHandoff,
} from '../../../src/checkout/guestHandoff';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
}

const PATH = '/listings/yoga/pay';
const GUEST = { name: 'Nok', contact: '081-555-0199', note: 'Vegetarian' };
const KEY = 'goooodstuff_guest_handoff_v2';

describe('guest handoff', () => {
  let storage: MemoryStorage;
  beforeEach(() => {
    storage = new MemoryStorage();
  });

  it('restores the details with the code from the sign-in return URL', () => {
    const nonce = saveGuestHandoff(PATH, GUEST, storage, 1000);
    expect(nonce).toMatch(/^[0-9a-f]{32}$/);
    expect(readGuestHandoff(PATH, nonce, storage, 2000)).toEqual(GUEST);
  });

  it('gives nothing to someone without the code', () => {
    saveGuestHandoff(PATH, GUEST, storage, 1000);
    expect(readGuestHandoff(PATH, null, storage, 2000)).toEqual({});
    expect(readGuestHandoff(PATH, 'guess', storage, 2000)).toEqual({});
  });

  it('makes a new code every time', () => {
    const first = saveGuestHandoff(PATH, GUEST, storage, 1000);
    const second = saveGuestHandoff(PATH, GUEST, storage, 1000);
    expect(first).not.toBe(second);
    expect(readGuestHandoff(PATH, first, storage, 2000)).toEqual({});
  });

  it('ignores another path', () => {
    const nonce = saveGuestHandoff(PATH, GUEST, storage, 1000);
    expect(
      readGuestHandoff('/listings/other/pay', nonce, storage, 2000),
    ).toEqual({});
  });

  it('expires after the time limit', () => {
    const nonce = saveGuestHandoff(PATH, GUEST, storage, 0);
    expect(
      readGuestHandoff(PATH, nonce, storage, GUEST_HANDOFF_TTL_MS),
    ).toEqual(GUEST);
    expect(
      readGuestHandoff(PATH, nonce, storage, GUEST_HANDOFF_TTL_MS + 1),
    ).toEqual({});
  });

  it('is gone once cleared', () => {
    const nonce = saveGuestHandoff(PATH, GUEST, storage, 1000);
    clearGuestHandoff(storage);
    expect(readGuestHandoff(PATH, nonce, storage, 2000)).toEqual({});
    expect(storage.length).toBe(0);
  });

  it('saves nothing when there are no details', () => {
    expect(saveGuestHandoff(PATH, {}, storage, 1000)).toBeNull();
    expect(storage.length).toBe(0);
  });

  it('rejects bad stored values', () => {
    storage.setItem(KEY, 'not json');
    expect(readGuestHandoff(PATH, 'n', storage, 0)).toEqual({});
    storage.setItem(
      KEY,
      JSON.stringify({ path: PATH, nonce: 'n', savedAt: 'x', guest: GUEST }),
    );
    expect(readGuestHandoff(PATH, 'n', storage, 0)).toEqual({});
    storage.setItem(
      KEY,
      JSON.stringify({
        path: PATH,
        nonce: 'n',
        savedAt: 0,
        guest: { name: 5, note: 'ok' },
      }),
    );
    expect(readGuestHandoff(PATH, 'n', storage, 0)).toEqual({ note: 'ok' });
  });

  it('does nothing without storage', () => {
    expect(saveGuestHandoff(PATH, GUEST, null)).toBeNull();
    expect(readGuestHandoff(PATH, 'n', null)).toEqual({});
  });

  it('is readable from another tab that shares the storage', () => {
    const shared = new MemoryStorage();
    const nonce = saveGuestHandoff(PATH, GUEST, shared, 1000);
    expect(readGuestHandoff(PATH, nonce, shared, 5000)).toEqual(GUEST);
  });

  it('prunes an expired or unreadable copy at startup', () => {
    saveGuestHandoff(PATH, GUEST, storage, 0);
    pruneExpiredGuestHandoff(storage, GUEST_HANDOFF_TTL_MS);
    expect(storage.length).toBe(1);
    pruneExpiredGuestHandoff(storage, GUEST_HANDOFF_TTL_MS + 1);
    expect(storage.length).toBe(0);
    storage.setItem(KEY, 'not json');
    pruneExpiredGuestHandoff(storage, 0);
    expect(storage.length).toBe(0);
  });
});
