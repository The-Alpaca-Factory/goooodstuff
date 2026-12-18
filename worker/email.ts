import { log, resendErrorName } from './log';

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface SendEmailOptions {
  // Each caller passes the key and sender it reads today; no key means a dry run
  apiKey: string | undefined;
  from: string;
  email: OutgoingEmail;
  tags: Array<{ name: string; value: string }>;
  route: string;
  event: string;
  fetch: typeof fetch;
}

export type SendEmailResult =
  | { kind: 'dry-run' }
  // The body is read lazily because the two routes handle an unreadable body differently
  | { kind: 'sent'; readBody: () => Promise<{ id?: string }> }
  | { kind: 'error'; status: number };

export async function sendEmail(
  options: SendEmailOptions,
): Promise<SendEmailResult> {
  const { apiKey, from, email, tags, route, event } = options;
  if (!apiKey) {
    log('info', 'notification dry run', { route, event });
    return { kind: 'dry-run' };
  }

  const response = await options.fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [email.to],
      subject: email.subject,
      html: email.html,
      text: email.text,
      tags,
    }),
  });

  if (!response.ok) {
    log('error', 'resend error', {
      route,
      event,
      status: response.status,
      resendError: await resendErrorName(response),
    });
    return { kind: 'error', status: response.status };
  }
  return {
    kind: 'sent',
    readBody: () => response.json() as Promise<{ id?: string }>,
  };
}

// EMAIL_FROM is the only sender setting
export function senderFrom(env: { EMAIL_FROM?: string }): string {
  return env.EMAIL_FROM?.trim() || 'Goooodstuff <hello@goooodstuff.th>';
}
