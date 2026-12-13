import { describe, expect, it } from 'vitest';
import { buildContactSync } from '../../src/store/profileOnboarding';
import { generateTicketCode, slugifyTitle } from '../../src/store/storeIds';

describe('slug generators', () => {
  it('slugifies a title and falls back for empty results', () => {
    expect(slugifyTitle('  Clay & Wine Night! ')).toBe('clay-wine-night');
    expect(slugifyTitle('!!!')).toBe('workshop');
    expect(slugifyTitle('a'.repeat(80))).toHaveLength(48);
  });

  it('makes ticket codes in the GS-12345 format', () => {
    expect(generateTicketCode()).toMatch(/^GS-\d{5}$/);
  });
});

describe('buildContactSync', () => {
  it('sets email, phone or only contact', () => {
    expect(buildContactSync('')).toEqual({});
    expect(buildContactSync('a@b.co')).toEqual({
      contact: 'a@b.co',
      email: 'a@b.co',
    });
    expect(buildContactSync('+66812345678')).toEqual({
      contact: '+66812345678',
      phone: '+66812345678',
    });
    expect(buildContactSync('line_id')).toEqual({ contact: 'line_id' });
  });
});
