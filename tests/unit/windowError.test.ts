import { describe, expect, it } from 'vitest';
import { errorToReport } from '../../src/utils/windowError';

describe('errorToReport (#764)', () => {
  it('drops an opaque error from a script of another origin', () => {
    for (const message of ['Script error.', 'Script error']) {
      expect(errorToReport({ error: null, message, filename: '' })).toBeNull();
    }
  });

  it('keeps the error object, whatever its message is', () => {
    const error = new Error('Script error.');
    expect(
      errorToReport({ error, message: 'Script error.', filename: '' }),
    ).toBe(error);
  });

  it('keeps a message with no error object', () => {
    const message = 'ResizeObserver loop limit exceeded';
    expect(errorToReport({ error: null, message, filename: '' })).toBe(message);
  });

  it('keeps a script error that names its file', () => {
    expect(
      errorToReport({
        error: null,
        message: 'Script error.',
        filename: '/assets/index.js',
      }),
    ).toBe('Script error.');
  });
});
