import { describe, expect, it } from 'vitest';
import { isListingPhoto } from '../../sw/rules';
import {
  createQrLink,
  qrObjectPath,
} from '../../src/services/paymentQrService';
import type { DbClient } from '../../src/lib/supabase';

const BASE = 'https://db.test/storage/v1/object';

function storage(present: string[]) {
  const asked: string[] = [];
  const client = {
    storage: {
      from: (bucket: string) => ({
        createSignedUrls: async ([path]: string[], seconds: number) => {
          asked.push(`${bucket}/${path}/${seconds}`);
          const signedUrl = present.includes(bucket)
            ? `${BASE}/sign/${bucket}/${path}?token=t`
            : '';
          return { data: [{ signedUrl }] };
        },
      }),
    },
  } as unknown as DbClient;
  return { client, asked };
}

describe('Static PromptPay QR links (#512)', () => {
  it('reads the same path from an old and a new reference', () => {
    expect(qrObjectPath(`${BASE}/public/promptpay-qrs/u1/a.png`)).toBe(
      'u1/a.png',
    );
    expect(
      qrObjectPath(`${BASE}/authenticated/promptpay-qrs-private/u1/a.png`),
    ).toBe('u1/a.png');
    expect(qrObjectPath(`${BASE}/public/listing-covers/u1/a.png`)).toBeNull();
    expect(qrObjectPath('data:image/png;base64,AA==')).toBeNull();
  });

  it('signs for 10 minutes, the private bucket first', async () => {
    const url = `${BASE}/public/promptpay-qrs/u1/a.png`;
    const copied = storage(['promptpay-qrs-private', 'promptpay-qrs']);
    expect(await createQrLink(copied.client, url)).toContain('-private/');
    expect(copied.asked).toEqual(['promptpay-qrs-private/u1/a.png/600']);
    const notCopied = storage(['promptpay-qrs']);
    expect(await createQrLink(notCopied.client, url)).toContain(
      '/sign/promptpay-qrs/',
    );
    expect(await createQrLink(storage([]).client, url)).toBeNull();
  });

  it('is never cached by the service worker', async () => {
    const link = await createQrLink(
      storage(['promptpay-qrs-private']).client,
      `${BASE}/authenticated/promptpay-qrs-private/u1/a.png`,
    );
    expect(isListingPhoto(new URL(link!), 'https://app.test')).toBe(false);
  });
});
