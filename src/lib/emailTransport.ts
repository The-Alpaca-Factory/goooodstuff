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
