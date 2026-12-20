export const FEEDBACK_MAX_LENGTH = 1000;
export const FEEDBACK_MIN_OPEN_MS = 3000;

export type FeedbackMessageError = 'empty' | 'too_long';

export function validateFeedbackMessage(
  raw: string,
): FeedbackMessageError | null {
  const message = raw.trim();
  if (!message) return 'empty';
  if (message.length > FEEDBACK_MAX_LENGTH) return 'too_long';
  return null;
}
