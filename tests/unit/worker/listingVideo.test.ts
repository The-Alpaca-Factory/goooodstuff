import { describe, expect, it, vi } from 'vitest';
import { app } from '../../../worker/api';
import {
  handleResolveListingVideo,
  parseResolveListingVideoPayload,
} from '../../../worker/routes/listingVideo';
import { makeContext } from './fakes';

const HOST_ID = 'host-1';
const TIKTOK_ID = '7312345678901234567';
const SHORT = 'https://vt.tiktok.com/ZSabc123/';
const hostTables = { studios: [{ id: 'studio-1', owner_id: HOST_ID }] };

const redirect = (location: string, status = 301) =>
  new Response(null, { status, headers: { Location: location } });

function fetchSequence(...responses: Response[]) {
  const queue = [...responses];
  return vi.fn(async () => queue.shift() ?? new Response('', { status: 200 }));
}

describe('POST /api/listing-video/resolve', () => {
  it('needs a token', async () => {
    const res = await app.request(
      '/api/listing-video/resolve',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: SHORT }),
      },
      {
        SUPABASE_URL: 'https://proj.supabase.co',
        SUPABASE_ANON_KEY: 'anon',
      } as never,
    );
    expect(res.status).toBe(401);
  });

  it('refuses other methods with 405', async () => {
    const res = await app.request(
      '/api/listing-video/resolve',
      { method: 'GET' },
      {} as never,
    );
    expect(res.status).toBe(405);
  });
});

describe('parseResolveListingVideoPayload', () => {
  it('accepts only a TikTok short link', () => {
    expect(parseResolveListingVideoPayload({ url: SHORT })).toEqual({
      url: SHORT,
    });
    for (const url of [
      `https://www.tiktok.com/@ari/video/${TIKTOK_ID}`,
      'https://example.com/ZSabc123/',
      'http://169.254.169.254/latest/meta-data',
      'x'.repeat(301),
      42,
    ]) {
      expect(typeof parseResolveListingVideoPayload({ url })).toBe('string');
    }
  });
});

describe('handleResolveListingVideo', () => {
  it('returns the video ID behind a short link', async () => {
    const fetchImpl = fetchSequence(
      redirect(
        `https://www.tiktok.com/@ari.ceramics/video/${TIKTOK_ID}?_t=abc&_r=1`,
      ),
    );
    const res = await handleResolveListingVideo(
      { url: SHORT },
      makeContext({ userId: HOST_ID, userTables: hostTables, fetchImpl }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ platform: 'tiktok', id: TIKTOK_ID });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]).toEqual([
      SHORT,
      expect.objectContaining({ redirect: 'manual' }),
    ]);
  });

  it('returns the post ID behind a short link to a photo post', async () => {
    const fetchImpl = fetchSequence(
      redirect(
        `https://www.tiktok.com/@ari.ceramics/photo/${TIKTOK_ID}?_t=abc&_r=1`,
      ),
    );
    const res = await handleResolveListingVideo(
      { url: SHORT },
      makeContext({ userId: HOST_ID, userTables: hostTables, fetchImpl }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ platform: 'tiktok', id: TIKTOK_ID });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('follows more than one hop while it stays on tiktok.com', async () => {
    const fetchImpl = fetchSequence(
      redirect('https://vm.tiktok.com/ZMother/', 302),
      redirect(`https://m.tiktok.com/v/${TIKTOK_ID}.html`, 302),
    );
    const res = await handleResolveListingVideo(
      { url: SHORT },
      makeContext({ userId: HOST_ID, userTables: hostTables, fetchImpl }),
    );
    expect(await res.json()).toEqual({ platform: 'tiktok', id: TIKTOK_ID });
  });

  it('stops when a redirect leaves tiktok.com', async () => {
    const fetchImpl = fetchSequence(
      redirect('http://169.254.169.254/latest/meta-data'),
    );
    const res = await handleResolveListingVideo(
      { url: SHORT },
      makeContext({ userId: HOST_ID, userTables: hostTables, fetchImpl }),
    );
    expect(res.status).toBe(422);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('stops on a look-alike host', async () => {
    const fetchImpl = fetchSequence(
      redirect(`https://www.tiktok.com.evil.example/@a/video/${TIKTOK_ID}`),
    );
    const res = await handleResolveListingVideo(
      { url: SHORT },
      makeContext({ userId: HOST_ID, userTables: hostTables, fetchImpl }),
    );
    expect(res.status).toBe(422);
  });

  it('gives up after five redirects', async () => {
    const fetchImpl = vi.fn(async () =>
      redirect('https://vt.tiktok.com/ZSloop/'),
    );
    const res = await handleResolveListingVideo(
      { url: SHORT },
      makeContext({ userId: HOST_ID, userTables: hostTables, fetchImpl }),
    );
    expect(res.status).toBe(422);
    expect(fetchImpl).toHaveBeenCalledTimes(5);
  });

  it('says 422 when the link is not a video', async () => {
    const fetchImpl = fetchSequence(new Response('', { status: 404 }));
    const res = await handleResolveListingVideo(
      { url: SHORT },
      makeContext({ userId: HOST_ID, userTables: hostTables, fetchImpl }),
    );
    expect(res.status).toBe(422);
  });

  it('says 502 when TikTok cannot be reached', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('network down');
    });
    const res = await handleResolveListingVideo(
      { url: SHORT },
      makeContext({ userId: HOST_ID, userTables: hostTables, fetchImpl }),
    );
    expect(res.status).toBe(502);
  });

  it('refuses a signed-in User who is not a Host, without calling TikTok', async () => {
    const fetchImpl = vi.fn();
    const res = await handleResolveListingVideo(
      { url: SHORT },
      makeContext({
        userId: 'guest-1',
        userTables: hostTables,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    );
    expect(res.status).toBe(403);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
