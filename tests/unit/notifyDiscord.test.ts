import { describe, expect, it, vi } from 'vitest';
import {
  milestoneMessage,
  plainTitle,
  postToDiscord,
  releaseMessage,
} from '../../scripts/notify-discord.ts';

describe('plainTitle', () => {
  it('strips the Conventional Commit prefix and the PR number', () => {
    expect(plainTitle('feat(booking): add time slot picker (#12)')).toBe(
      'Add time slot picker',
    );
  });

  it('strips a breaking-change prefix without a scope', () => {
    expect(plainTitle('fix!: stop double bookings')).toBe(
      'Stop double bookings',
    );
  });

  it('keeps a title with no prefix', () => {
    expect(plainTitle('Merge pull request #3')).toBe('Merge pull request #3');
  });
});

describe('releaseMessage', () => {
  const url = 'https://goooodstuff.example';

  it('lists feat first, then fix, then the rest', () => {
    const text = releaseMessage('v1.2.0', url, [
      'chore: bump deps (#9)',
      'fix(auth): keep users signed in (#8)',
      'feat(booking): add time slot picker (#7)',
    ]);
    expect(text).toBe(
      [
        '🚀 **Goooodstuff v1.2.0 is live**',
        '',
        '- Add time slot picker',
        '- Keep users signed in',
        '- Bump deps',
        '',
        url,
      ].join('\n'),
    );
  });

  it('caps the list at 5 and counts the rest', () => {
    const subjects = Array.from({ length: 8 }, (_, i) => `feat: thing ${i}`);
    const text = releaseMessage('v2.0.0', url, subjects);
    expect(text.match(/^- /gm)).toHaveLength(5);
    expect(text).toContain('+3 smaller changes');
  });

  it('says "change" for one hidden item', () => {
    const subjects = Array.from({ length: 6 }, (_, i) => `fix: thing ${i}`);
    expect(releaseMessage('v1', url, subjects)).toContain(
      '+1 smaller change\n',
    );
  });

  it('handles a release with no commits', () => {
    expect(releaseMessage('v1', url, [])).toBe(
      ['🚀 **Goooodstuff v1 is live**', '', url].join('\n'),
    );
  });
});

describe('milestoneMessage', () => {
  it('says the work ships in the next release', () => {
    expect(milestoneMessage('Booking v2', ['Time slots', 'Refunds'])).toBe(
      [
        '✅ **Booking v2** is finished and will go out in the next release',
        '',
        '- Time slots',
        '- Refunds',
      ].join('\n'),
    );
  });

  it('caps the list at 5 and counts the rest', () => {
    const titles = Array.from({ length: 7 }, (_, i) => `Issue ${i}`);
    const text = milestoneMessage('M', titles);
    expect(text.match(/^- /gm)).toHaveLength(5);
    expect(text.endsWith('+2 more')).toBe(true);
  });
});

describe('postToDiscord', () => {
  it('posts the content with mentions turned off', async () => {
    const doFetch = vi.fn(async () => new Response(null, { status: 204 }));
    await postToDiscord('https://discord.test/hook', 'hi @everyone', doFetch);
    expect(doFetch).toHaveBeenCalledWith('https://discord.test/hook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: 'hi @everyone',
        allowed_mentions: { parse: [] },
      }),
    });
  });

  it('throws on a failed response without leaking the URL', async () => {
    const doFetch = vi.fn(async () => new Response('bad', { status: 400 }));
    await expect(
      postToDiscord('https://discord.test/secret', 'hi', doFetch),
    ).rejects.toThrow(/^Discord returned 400$/);
  });
});
