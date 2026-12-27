// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ProfileHero } from '../../src/components/profile/ProfileHero';
import type { UserProfile } from '../../shared/types';

function lines(contact: string | undefined, email: string): string[] {
  const html = renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(ProfileHero, {
        profile: { name: 'Mint', contact, email } as UserProfile,
        upcomingCount: 0,
        savedCount: 0,
        completedCount: 0,
      }),
    ),
  );
  const page = new DOMParser().parseFromString(html, 'text/html');
  return [...page.querySelectorAll('p.break-all')].map(
    (line) => line.textContent ?? '',
  );
}

describe('ProfileHero contact lines', () => {
  it('shows a contact and an email that differ', () => {
    expect(lines('@mint', 'mint@example.com')).toEqual([
      '@mint',
      'mint@example.com',
    ]);
  });

  it('shows the same address once', () => {
    expect(lines('mint@example.com', 'mint@example.com')).toEqual([
      'mint@example.com',
    ]);
  });

  it('ignores letter case and outer spaces', () => {
    expect(lines(' Mint@Example.com ', 'mint@example.com')).toHaveLength(1);
  });

  it('shows the only value that is set', () => {
    expect(lines('@mint', '')).toEqual(['@mint']);
    expect(lines(undefined, 'mint@example.com')).toEqual(['mint@example.com']);
  });
});
