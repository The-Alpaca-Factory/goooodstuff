import { describe, expect, it } from 'vitest';
import { buildIngestRequest } from '../../../worker/ingest';

describe('buildIngestRequest', () => {
  it('forwards event traffic to PostHog EU without cookies', () => {
    const req = new Request('https://goooodstuff.dev/ingest/e/?ip=1', {
      method: 'POST',
      body: 'x',
      headers: { cookie: 'sb=secret', authorization: 'Bearer t' },
    });
    const out = buildIngestRequest(req);
    expect(out.url).toBe('https://eu.i.posthog.com/e/?ip=1');
    expect(out.method).toBe('POST');
    expect(out.headers.get('cookie')).toBeNull();
    expect(out.headers.get('authorization')).toBeNull();
  });

  it('sends static assets to the EU assets host', () => {
    const out = buildIngestRequest(
      new Request('https://goooodstuff.dev/ingest/static/array.js'),
    );
    expect(out.url).toBe('https://eu-assets.i.posthog.com/static/array.js');
  });
});
