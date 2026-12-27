import { describe, expect, it } from 'vitest';
import { formatYouthNoteText } from '../../shared/utils/format';

describe('formatYouthNoteText', () => {
  it.each([
    ['Ages 6–12', 'Ages 6–12', 'อายุ 6–12 ปี'],
    ['Ages 6-12', 'Ages 6–12', 'อายุ 6–12 ปี'],
    ['Ages 8+', 'Ages 8+', 'อายุ 8 ปีขึ้นไป'],
    ['Adults only (18+)', 'Adults only (18+)', 'เฉพาะผู้ใหญ่ (18+)'],
    ['Kids welcome', 'Kids welcome', 'ยินดีต้อนรับเด็ก'],
  ])('shows the generated text %s in each language', (note, en, th) => {
    expect(formatYouthNoteText(note, 'en')).toBe(en);
    expect(formatYouthNoteText(note, 'th')).toBe(th);
  });

  it.each(['50% off for ages 8–17', 'Ages 8+ with an adult', 'เด็กโตมาได้'])(
    'keeps the Host text %s',
    (note) => {
      expect(formatYouthNoteText(note, 'th')).toBe(note);
    },
  );
});
