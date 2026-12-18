import { describe, expect, it } from 'vitest';
import {
  buildContactUpdate,
  getCustomSavedAreas,
  getStudioVerificationLabel,
  removeCustomCategory,
  toggleInList,
} from '../../src/utils/profileDetails';

describe('buildContactUpdate', () => {
  it('trims the name and keeps the old name when the draft is empty', () => {
    expect(buildContactUpdate('Nok', '  Mali ', '').name).toBe('Mali');
    expect(buildContactUpdate('Nok', '   ', '').name).toBe('Nok');
  });

  it('sets phone only when the contact starts with a digit or plus', () => {
    expect(buildContactUpdate('Nok', 'Nok', '081-234-5678')).toEqual({
      name: 'Nok',
      contact: '081-234-5678',
      phone: '081-234-5678',
    });
    expect(buildContactUpdate('Nok', 'Nok', '+66 81 234 5678').phone).toBe(
      '+66 81 234 5678',
    );
    expect('phone' in buildContactUpdate('Nok', 'Nok', '@lineid')).toBe(false);
  });

  it('clears the contact when empty', () => {
    const update = buildContactUpdate('Nok', 'Nok', '  ');
    expect(update.contact).toBeUndefined();
    expect('contact' in update).toBe(true);
    expect(update.phone).toBeUndefined();
    expect('phone' in update).toBe(true);
  });
});

describe('toggleInList', () => {
  it('adds a missing item', () => {
    expect(toggleInList(['a'], 'b')).toEqual({
      exists: false,
      next: ['a', 'b'],
    });
  });

  it('removes an existing item', () => {
    expect(toggleInList(['a', 'b'], 'a')).toEqual({
      exists: true,
      next: ['b'],
    });
  });
});

describe('removeCustomCategory', () => {
  it('removes a label and returns undefined when none are left', () => {
    expect(removeCustomCategory(['x', 'y'], 'x')).toEqual(['y']);
    expect(removeCustomCategory(['x'], 'x')).toBeUndefined();
    expect(removeCustomCategory(undefined, 'x')).toBeUndefined();
  });
});

describe('getCustomSavedAreas', () => {
  it('drops preset areas, ignoring case and spaces', () => {
    expect(
      getCustomSavedAreas(
        ['Ari', ' ari ', 'Thonglor', 'Bang Rak'],
        ['Ari', 'Thonglor'],
      ),
    ).toEqual(['Bang Rak']);
  });
});

describe('getStudioVerificationLabel', () => {
  it('labels each status', () => {
    expect(getStudioVerificationLabel('approved')).toBe('Verified Studio');
    expect(getStudioVerificationLabel('rejected')).toBe(
      'Studio Verification Needs Update',
    );
    expect(getStudioVerificationLabel('unverified')).toBe('Unverified Studio');
    expect(getStudioVerificationLabel('pending')).toBe(
      'Studio Pending Verification',
    );
  });
});
