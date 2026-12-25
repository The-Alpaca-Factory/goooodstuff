// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readStoredAuthUserId } from '../../src/lib/storedAuthUser';

afterEach(() => vi.restoreAllMocks());

describe('readStoredAuthUserId with site data blocked', () => {
  it('answers null when the localStorage getter throws', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect(readStoredAuthUserId('https://ref.supabase.co')).toBeNull();
  });
});
