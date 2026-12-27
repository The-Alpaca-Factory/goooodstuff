import { describe, expect, it } from 'vitest';
import {
  parseAcceptLanguage,
  readLanguageCookie,
  resolveLanguage,
  serializeLanguageCookie,
} from '../../shared/i18n/language';

describe('resolveLanguage', () => {
  it('takes the cookie before the device', () => {
    expect(resolveLanguage('th', ['en-GB'])).toBe('th');
    expect(resolveLanguage('en', ['th-TH'])).toBe('en');
  });

  it('counts a regional tag as its language', () => {
    expect(resolveLanguage(null, ['th-TH'])).toBe('th');
    expect(resolveLanguage(null, ['en-GB', 'th'])).toBe('en');
  });

  it('skips other languages and falls back to English', () => {
    expect(resolveLanguage(null, ['ja-JP'])).toBe('en');
    expect(resolveLanguage(null, ['ja', 'th'])).toBe('th');
    expect(resolveLanguage(null, [])).toBe('en');
  });

  it('ignores an invalid cookie', () => {
    expect(resolveLanguage('fr', ['th'])).toBe('th');
    expect(resolveLanguage('', ['ja'])).toBe('en');
  });
});

describe('language cookie', () => {
  it('reads only a valid choice', () => {
    expect(readLanguageCookie('a=1; goooodstuff_lang=th')).toBe('th');
    expect(readLanguageCookie('goooodstuff_lang=fr')).toBeNull();
    expect(readLanguageCookie('')).toBeNull();
  });

  it('is kept for one year on the root path', () => {
    expect(serializeLanguageCookie('th', true)).toBe(
      'goooodstuff_lang=th; Path=/; Max-Age=31536000; SameSite=Lax; Secure',
    );
  });
});

describe('parseAcceptLanguage', () => {
  it('orders by weight and drops refused languages', () => {
    expect(parseAcceptLanguage('ja, en;q=0.5, th-TH;q=0.8')).toEqual([
      'ja',
      'th-TH',
      'en',
    ]);
    expect(parseAcceptLanguage('th;q=0, en')).toEqual(['en']);
    expect(parseAcceptLanguage(null)).toEqual([]);
  });
});

// The types already force the same keys; only a test can compare the placeholders.
describe('Thai messages', () => {
  type Messages = { default: object };
  const files = (language: string) =>
    Object.fromEntries(
      Object.entries(
        language === 'en'
          ? import.meta.glob<Messages>('../../shared/i18n/locales/en/*.ts', {
              eager: true,
            })
          : import.meta.glob<Messages>('../../shared/i18n/locales/th/*.ts', {
              eager: true,
            }),
      )
        .filter(([path]) => !path.endsWith('/index.ts'))
        .map(([path, file]) => [path.split('/').pop()!, file.default]),
    );
  const placeholders = (messages: object, path = ''): string[] =>
    Object.entries(messages).flatMap(([key, value]) =>
      typeof value === 'string'
        ? [`${path}${key}:${(value.match(/{{\w+}}/g) ?? []).sort().join()}`]
        : placeholders(value as object, `${path}${key}.`),
    );

  it('has the files, keys and placeholders of the English messages', () => {
    expect(placeholders(files('th')).sort()).toEqual(
      placeholders(files('en')).sort(),
    );
  });

  // GLOSSARY.md, Thai terms
  it('calls the Platform Admin by the agreed term', async () => {
    const { th } = await import('../../shared/i18n/locales/thai-messages');
    expect([th.menu.adminNav, th.menu.adminBadge]).toEqual([
      'ผู้ดูแลระบบ',
      'ผู้ดูแลระบบ',
    ]);
  });
});
