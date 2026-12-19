import { describe, expect, it } from 'vitest';
import {
  markUpdateApplied,
  takeUpdateApplied,
} from '../../src/pwa/updateApplied';
import { MemoryStorage } from './fakes/memoryStorage';

describe('update applied flag', () => {
  it('is set on the tap and read once after the reload', () => {
    const store = new MemoryStorage();
    markUpdateApplied(() => true, store);
    expect(takeUpdateApplied(store)).toBe(true);
    expect(takeUpdateApplied(store)).toBe(false);
  });

  it('is not stored without consent', () => {
    const store = new MemoryStorage();
    markUpdateApplied(() => false, store);
    expect(store.length).toBe(0);
    expect(takeUpdateApplied(store)).toBe(false);
  });
});
