import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendEmail, type SendEmailOptions } from '../../../worker/email';

const email = {
  to: 'to@example.com',
  subject: 'Hello',
  html: '<p>Hi</p>',
  text: 'Hi',
};

const options = (overrides: Partial<SendEmailOptions> = {}) => ({
  apiKey: 're_x',
  from: 'Goooodstuff <hello@goooodstuff.th>',
  email,
  tags: [{ name: 'event', value: 'e' }],
  route: 'test-route',
  event: 'e',
  fetch: (async () => new Response('{}')) as typeof fetch,
  ...overrides,
});

afterEach(() => vi.restoreAllMocks());

describe('sendEmail', () => {
  it('posts one Resend request and returns the body reader on success', async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ id: 'em_1' })),
    );
    const result = await sendEmail(
      options({ fetch: fetchImpl as unknown as typeof fetch }),
    );
    expect(result.kind).toBe('sent');
    if (result.kind === 'sent') {
      expect(await result.readBody()).toEqual({ id: 'em_1' });
    }
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers).toEqual({
      Authorization: 'Bearer re_x',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(init.body as string)).toEqual({
      from: 'Goooodstuff <hello@goooodstuff.th>',
      to: ['to@example.com'],
      subject: 'Hello',
      html: '<p>Hi</p>',
      text: 'Hi',
      tags: [{ name: 'event', value: 'e' }],
    });
  });

  it('returns the status and logs only the error name when Resend fails', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await sendEmail(
      options({
        fetch: (async () =>
          new Response(
            JSON.stringify({ name: 'validation_error', message: 'to@x.com' }),
            { status: 422 },
          )) as typeof fetch,
      }),
    );
    expect(result).toEqual({ kind: 'error', status: 422 });
    const logged = JSON.parse(error.mock.calls[0][0] as string);
    expect(logged).toMatchObject({
      message: 'resend error',
      route: 'test-route',
      event: 'e',
      status: 422,
      resendError: 'validation_error',
    });
    expect(JSON.stringify(logged)).not.toContain('@');
  });

  it('does a dry run without calling fetch when the key is missing', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const fetchImpl = vi.fn();
    for (const apiKey of [undefined, '']) {
      expect(
        await sendEmail(
          options({ apiKey, fetch: fetchImpl as unknown as typeof fetch }),
        ),
      ).toEqual({ kind: 'dry-run' });
    }
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(JSON.parse(info.mock.calls[0][0] as string)).toMatchObject({
      message: 'notification dry run',
      route: 'test-route',
      event: 'e',
    });
  });
});
