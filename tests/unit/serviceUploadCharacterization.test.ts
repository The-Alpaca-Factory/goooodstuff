import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/supabase', () => ({ supabase: null }));

import { uploadTransferSlip } from '../../src/services/bookingsService';
import { uploadListingAsset } from '../../src/services/hostListingsService';

interface Upload {
  path: string;
  contentType: string | undefined;
}

function fakeClient() {
  const uploads: Upload[] = [];
  const client = {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'user-1' } } },
        error: null,
      }),
    },
    storage: {
      from: () => ({
        upload: async (
          path: string,
          _blob: Blob,
          opts: { contentType?: string },
        ) => {
          uploads.push({ path, contentType: opts.contentType });
          return { error: null };
        },
        getPublicUrl: (path: string) => ({ data: { publicUrl: `u/${path}` } }),
      }),
    },
  };
  return { client: client as any, uploads };
}

const png = (name = 'x.png', type = 'image/png') =>
  new File([new Uint8Array([1, 2, 3])], name, { type });

describe('transfer slip upload path and MIME (characterization)', () => {
  const run = async (file: File | string, name: string) => {
    const { client, uploads } = fakeClient();
    const res = await uploadTransferSlip('user-1', file, name, client);
    return { res, upload: uploads[0] };
  };

  it('uses user id, timestamp, 12 hex chars and a sanitized name', async () => {
    const { res, upload } = await run(png(), 'My Slip!!.PNG');
    expect(res.error).toBeNull();
    expect(upload.path).toMatch(/^user-1\/\d+-[0-9a-f]{12}-my-slip.png$/);
    expect(upload.contentType).toBe('image/png');
  });

  it('normalizes image/jpg to image/jpeg and forces .jpg', async () => {
    const { upload } = await run(png('a.jpg', 'image/jpg'), 'a.jpeg');
    expect(upload.contentType).toBe('image/jpeg');
    expect(upload.path).toMatch(/-a\.jpg$/);
  });

  it('takes the extension from the MIME, not the file name', async () => {
    const { upload } = await run(png('a.gif', 'image/webp'), 'a.gif');
    expect(upload.path).toMatch(/-a\.webp$/);
  });

  it('falls back to transfer-slip and truncates the stem to 40', async () => {
    const a = await run(png(), '***.png');
    expect(a.upload.path).toMatch(/-transfer-slip\.png$/);
    const b = await run(png(), `${'a'.repeat(60)}.png`);
    expect(b.upload.path).toMatch(new RegExp(`-${'a'.repeat(40)}\\.png$`));
  });

  it('strips directories from the name', async () => {
    const { upload } = await run(png(), 'C:\\x\\y/slip.png');
    expect(upload.path).toMatch(/-slip\.png$/);
  });

  it('accepts a data URL and normalizes image/jpg', async () => {
    const { upload } = await run('data:image/jpg;base64,AQID', 'q.png');
    expect(upload.contentType).toBe('image/jpeg');
    expect(upload.path).toMatch(/-q\.jpg$/);
  });

  it('rejects a non-image MIME', async () => {
    const { res } = await run(png('a.gif', 'image/gif'), 'a.gif');
    expect(res.error).toBe(
      'Please upload a JPG, PNG, or WebP image of your Transfer Slip.',
    );
  });
});

describe('listing asset upload path and MIME (characterization)', () => {
  const run = async (file: File | string, name: string) => {
    const { client, uploads } = fakeClient();
    const res = await uploadListingAsset(
      'user-1',
      'listing-covers',
      file,
      name,
      {
        client,
      },
    );
    return { res, upload: uploads[0] };
  };

  it('uses user id, timestamp, 6 hex chars and a sanitized name', async () => {
    const { res, upload } = await run(png(), 'My Cover!!.PNG');
    expect(res.error).toBeNull();
    expect(upload.path).toMatch(/^user-1\/\d+-[0-9a-f]{6}-my-cover.png$/);
    expect(upload.contentType).toBe('image/png');
  });

  it('keeps image/jpg as is and maps it to .jpg', async () => {
    const { upload } = await run(png('a.jpg', 'image/jpg'), 'a.jpeg');
    expect(upload.contentType).toBe('image/jpg');
    expect(upload.path).toMatch(/-a\.jpg$/);
  });

  it('keeps a short raw extension for an unknown MIME, else .jpg', async () => {
    const a = await run(png('a.gif', 'image/gif'), 'a.GIF');
    expect(a.upload.path).toMatch(/-a\.gif$/);
    const b = await run(png('a', 'image/gif'), 'a.toolongext1');
    expect(b.upload.path).toMatch(/-a\.jpg$/);
  });

  it('falls back to asset and truncates the stem to 48', async () => {
    const a = await run(png(), '***.png');
    expect(a.upload.path).toMatch(/-asset\.png$/);
    const b = await run(png(), `${'a'.repeat(60)}.png`);
    expect(b.upload.path).toMatch(new RegExp(`-${'a'.repeat(48)}\\.png$`));
  });

  it('defaults a blank MIME to image/jpeg', async () => {
    const { upload } = await run(png('a', ''), 'a');
    expect(upload.contentType).toBe('image/jpeg');
  });
});
