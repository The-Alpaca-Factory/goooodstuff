export interface EmailMessage {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  from?: string;
  replyTo?: string;
  tags?: Array<{ name: string; value: string }>;
}

export interface EmailSendResult {
  id: string;
  provider: 'resend' | 'mock';
  acceptedAt: string;
}

export interface EmailTransport {
  send(message: EmailMessage): Promise<EmailSendResult>;
}

export interface RecordedEmail extends EmailMessage {
  id: string;
  acceptedAt: string;
}

export interface MockEmailTransportHandle {
  transport: EmailTransport;
  sentMessages: RecordedEmail[];
  clear: () => void;
}

export function createMockEmailTransport(): MockEmailTransportHandle {
  const sentMessages: RecordedEmail[] = [];
  let counter = 0;

  const transport: EmailTransport = {
    async send(message: EmailMessage): Promise<EmailSendResult> {
      counter += 1;
      const id = `mock_email_${counter}`;
      const acceptedAt = new Date().toISOString();
      sentMessages.push({
        ...message,
        id,
        acceptedAt,
      });
      return {
        id,
        provider: 'mock',
        acceptedAt,
      };
    },
  };

  return {
    transport,
    sentMessages,
    clear: () => {
      sentMessages.length = 0;
    },
  };
}

export interface ResendTransportOptions {
  apiKey: string;
  defaultFrom?: string;
  fetchImpl?: typeof fetch;
}

export function createResendEmailTransport(
  options: ResendTransportOptions,
): EmailTransport {
  const {
    apiKey,
    defaultFrom = 'Goooodstuff <hello@goooodstuff.th>',
    fetchImpl = fetch,
  } = options;

  return {
    async send(message: EmailMessage): Promise<EmailSendResult> {
      const response = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: message.from ?? defaultFrom,
          to: Array.isArray(message.to) ? message.to : [message.to],
          subject: message.subject,
          html: message.html,
          ...(message.text ? { text: message.text } : {}),
          ...(message.replyTo ? { reply_to: message.replyTo } : {}),
          ...(message.tags ? { tags: message.tags } : {}),
        }),
      });

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        throw new Error(
          `Resend API error (${response.status}): ${bodyText || response.statusText}`,
        );
      }

      const data = (await response.json()) as { id?: string };
      return {
        id: data.id ?? `resend_${Date.now()}`,
        provider: 'resend',
        acceptedAt: new Date().toISOString(),
      };
    },
  };
}
