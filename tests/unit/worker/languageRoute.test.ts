import { describe, expect, it } from 'vitest';
import { app } from '../../../worker/api';
import type { Env } from '../../../worker/types';

const renew = (cookie?: string, url = 'https://app.test/api/language') =>
  app.request(
    url,
    {
      method: 'POST',
      headers: {
        'accept-language': 'th-TH',
        ...(cookie ? { cookie } : {}),
      },
    },
    {} as Env,
  );

describe('POST /api/language (#660)', () => {
  it('renews a valid choice for one year from the server', async () => {
    const res = await renew('a=1; goooodstuff_lang=th');
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toBe(
      'goooodstuff_lang=th; Path=/; Max-Age=31536000; SameSite=Lax; Secure',
    );
    expect(res.headers.get('cache-control')).toBe('private, no-store');
  });

  it('never creates a choice, from the device or a bad value', async () => {
    for (const cookie of [undefined, 'goooodstuff_lang=fr']) {
      const res = await renew(cookie);
      expect(res.headers.get('set-cookie')).toBeNull();
    }
  });
});
