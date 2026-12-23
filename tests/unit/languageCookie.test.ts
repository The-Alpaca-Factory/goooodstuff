// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  recordLanguageChoice,
  renewLanguageCookie,
} from '../../src/i18n/languageCookie';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(async () => {
  await settle();
  document.cookie = 'goooodstuff_lang=; Path=/; Max-Age=0';
  vi.unstubAllGlobals();
});

describe('cookie renewal (#660)', () => {
  it('asks the Worker only when there is a choice to renew', async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetcher);
    await renewLanguageCookie();
    expect(fetcher).not.toHaveBeenCalled();

    recordLanguageChoice('th');
    await settle();
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('keeps a choice made while an older renewal is in flight', async () => {
    document.cookie = 'goooodstuff_lang=th; Path=/';
    const answers: (() => void)[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        const sent = document.cookie;
        return new Promise<Response>((resolve) => {
          answers.push(() => {
            // The Set-Cookie of this answer carries the value it was sent with
            document.cookie = `${sent}; Path=/`;
            resolve(new Response(null, { status: 204 }));
          });
        });
      }),
    );
    void renewLanguageCookie();
    await settle();
    recordLanguageChoice('en');
    while (answers.length > 0) {
      answers.shift()!();
      await settle();
    }
    expect(document.cookie).toBe('goooodstuff_lang=en');
  });
});
