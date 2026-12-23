const feedback = {
  failed: "Couldn't send. Try again.",
  rateLimited: 'Too many messages, try again in a minute.',
  thanks: 'Thanks, we read every message.',
  close: 'Close feedback',
  title: 'Something to tell us?',
  website: 'Website',
  checking: "Checking you're not a bot…",
  privacy:
    'Your message goes to our feedback tool. We do not ask for your email and cannot reply.',
  sending: 'SENDING…',
  send: 'SEND',
} as const;

export default feedback;
