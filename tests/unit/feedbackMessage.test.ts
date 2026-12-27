import { describe, expect, it } from 'vitest';
import {
  FEEDBACK_MAX_LENGTH,
  validateFeedbackMessage,
} from '../../shared/utils/feedbackMessage';

describe('validateFeedbackMessage', () => {
  it('accepts a normal message', () => {
    expect(validateFeedbackMessage('Love it')).toBeNull();
  });

  it('rejects empty and whitespace-only messages', () => {
    expect(validateFeedbackMessage('')).toBe('empty');
    expect(validateFeedbackMessage('  \n\t ')).toBe('empty');
  });

  it('counts the trimmed length', () => {
    expect(
      validateFeedbackMessage(` ${'a'.repeat(FEEDBACK_MAX_LENGTH)} `),
    ).toBeNull();
    expect(validateFeedbackMessage('a'.repeat(FEEDBACK_MAX_LENGTH + 1))).toBe(
      'too_long',
    );
  });
});
