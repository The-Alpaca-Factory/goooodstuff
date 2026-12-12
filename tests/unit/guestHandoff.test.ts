import { beforeEach, describe, expect, it } from 'vitest';
import {
  GUEST_HANDOFF_TTL_MS,
  clearGuestHandoff,
  pruneExpiredGuestHandoff,
  readGuestHandoff,
  saveGuestHandoff,
} from '../../src/utils/guestHandoff';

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

describe('guest handoff', () => {
  let storage: MemoryStorage;
  beforeEach(() => {
    storage = new MemoryStorage();
  });

  it('restores the details for the same pay path', () => {
    saveGuestHandoff(PATH, GUEST, storage, 1000);
    expect(readGuestHandoff(PATH, storage, 2000)).toEqual(GUEST);
  });

  it('ignores another path', () => {
    saveGuestHandoff(PATH, GUEST, storage, 1000);
    expect(readGuestHandoff('/listings/other/pay', storage, 2000)).toEqual({});
  });

  it('expires after the time limit', () => {
    saveGuestHandoff(PATH, GUEST, storage, 0);
    expect(readGuestHandoff(PATH, storage, GUEST_HANDOFF_TTL_MS)).toEqual(
      GUEST,
    );
    expect(readGuestHandoff(PATH, storage, GUEST_HANDOFF_TTL_MS + 1)).toEqual(
      {},
    );
  });

  it('is gone once cleared', () => {
    saveGuestHandoff(PATH, GUEST, storage, 1000);
    clearGuestHandoff(storage);
    expect(readGuestHandoff(PATH, storage, 2000)).toEqual({});
    expect(storage.length).toBe(0);
  });

  it('saves nothing when there are no details', () => {
    saveGuestHandoff(PATH, {}, storage, 1000);
    expect(storage.length).toBe(0);
  });

  it('rejects bad stored values', () => {
    const key = 'goooodstuff_guest_handoff_v1';
    storage.setItem(key, 'not json');
    expect(readGuestHandoff(PATH, storage, 0)).toEqual({});
    storage.setItem(
      key,
      JSON.stringify({ path: PATH, savedAt: 'x', guest: GUEST }),
    );
    expect(readGuestHandoff(PATH, storage, 0)).toEqual({});
    storage.setItem(
      key,
      JSON.stringify({
        path: PATH,
        savedAt: 0,
        guest: { name: 5, note: 'ok' },
      }),
    );
    expect(readGuestHandoff(PATH, storage, 0)).toEqual({ note: 'ok' });
  });

  it('does nothing without storage', () => {
    expect(() => saveGuestHandoff(PATH, GUEST, null)).not.toThrow();
    expect(readGuestHandoff(PATH, null)).toEqual({});
  });

  it('is shared by every tab that uses the same storage', () => {
    const shared = new MemoryStorage();
    saveGuestHandoff(PATH, GUEST, shared, 1000);
    // A second tab reads the same localStorage
    expect(readGuestHandoff(PATH, shared, 5000)).toEqual(GUEST);
  });

  it('prunes an expired or unreadable copy at startup', () => {
    saveGuestHandoff(PATH, GUEST, storage, 0);
    pruneExpiredGuestHandoff(storage, GUEST_HANDOFF_TTL_MS);
    expect(storage.length).toBe(1);
    pruneExpiredGuestHandoff(storage, GUEST_HANDOFF_TTL_MS + 1);
    expect(storage.length).toBe(0);
    storage.setItem('goooodstuff_guest_handoff_v1', 'not json');
    pruneExpiredGuestHandoff(storage, 0);
    expect(storage.length).toBe(0);
  });
});
