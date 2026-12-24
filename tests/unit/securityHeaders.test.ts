import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const policy =
  /^\s*Permissions-Policy: (.+)$/m.exec(
    readFileSync('public/_headers', 'utf8'),
  )?.[1] ?? '';

describe('Permissions-Policy', () => {
  // Chromium logs a warning on each page for a feature that it does not know (#709)
  it('turns off the unused features and names no other', () => {
    expect(policy.split(', ')).toEqual([
      'camera=()',
      'microphone=()',
      'geolocation=()',
      'payment=()',
      'usb=()',
    ]);
  });
});
