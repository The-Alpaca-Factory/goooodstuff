import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('viewport meta', () => {
  const html = readFileSync('index.html', 'utf8');
  const viewport = /<meta\s+name="viewport"\s+content="([^"]*)"/.exec(
    html,
  )?.[1];

  it('covers the notch so the safe-area insets apply', () => {
    expect(viewport).toContain('viewport-fit=cover');
  });

  it('keeps pinch zoom on', () => {
    expect(viewport).not.toMatch(/user-scalable|maximum-scale/);
  });
});
