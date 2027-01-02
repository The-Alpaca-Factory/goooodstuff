import { describe, expect, it, vi } from 'vitest';
import { app } from '../../../worker/api';
import {
  handleResolveGoogleMapsLink,
  parseResolveGoogleMapsLinkPayload,
} from '../../../worker/routes/googleMapsLink';
import { makeContext } from './fakes';

const SHORT = 'https://maps.app.goo.gl/8kJ9LSKNC8QHNm349';
const PLACE =
  'https://www.google.com/maps/place/River+City/@13.72,100.49,14z/data=!8m2!3d13.7302!4d100.5132';

function resolve(...responses: Response[]) {
  const queue = [...responses];
  const fetchImpl = vi.fn(
    async () => queue.shift() ?? new Response('', { status: 200 }),
  );
  return {
    fetchImpl,
    result: handleResolveGoogleMapsLink(
      { url: SHORT },
      makeContext({ userId: 'u1', fetchImpl }),
    ),
  };
}
const redirect = (location: string) =>
  new Response(null, { status: 302, headers: { Location: location } });

describe('google maps short links', () => {
  const post = (FLAG_OVERRIDES?: string) =>
    app.request(
      '/api/google-maps-link/resolve',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: SHORT }),
      },
      {
        SUPABASE_URL: 'https://proj.supabase.co',
        SUPABASE_ANON_KEY: 'anon',
        FLAG_OVERRIDES,
      } as never,
    );

  it('does not exist while the flag is off', async () => {
    expect((await post()).status).toBe(404);
  });

  it('needs a token', async () => {
    expect((await post('venue-pin=true')).status).toBe(401);
  });

  it('accepts only a short Google Maps link', () => {
    expect(parseResolveGoogleMapsLinkPayload({ url: SHORT })).toEqual({
      url: SHORT,
    });
    for (const url of [PLACE, 'http://169.254.169.254/', 'x'.repeat(301), 4]) {
      expect(typeof parseResolveGoogleMapsLinkPayload({ url })).toBe('string');
    }
  });

  it('reads the pin from the redirect without opening Google Maps', async () => {
    const { result, fetchImpl } = resolve(redirect(PLACE));
    const res = await result;
    expect(await res.json()).toEqual({
      pin: { lat: 13.7302, lng: 100.5132 },
      name: 'River City',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('never requests another host', async () => {
    const { result, fetchImpl } = resolve(
      redirect('https://169.254.169.254/latest'),
    );
    expect((await result).status).toBe(422);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('answers 422 for a dead link', async () => {
    const { result } = resolve(new Response('', { status: 404 }));
    expect((await result).status).toBe(422);
  });
});
