// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { usePageTitle } from '../../src/hooks/usePageTitle';
import { BRAND_TITLE, pageTitle } from '../../shared/utils/pageTitle';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function Page({ name }: { name: string | null }) {
  usePageTitle(name);
  return null;
}

describe('pageTitle', () => {
  it('adds the app name, and is the brand title with no name', () => {
    expect(pageTitle('Discover')).toBe('Discover | Goooodstuff');
    expect(pageTitle(null)).toBe(BRAND_TITLE);
    expect(pageTitle('')).toBe(BRAND_TITLE);
  });
});

describe('usePageTitle', () => {
  it('follows the name and never keeps the name of the page before', () => {
    const root = createRoot(document.createElement('div'));
    const show = (key: string, name: string | null) =>
      act(() => root.render(createElement(Page, { key, name })));

    show('studio', 'Clay Room');
    expect(document.title).toBe('Clay Room | Goooodstuff');
    show('discover', 'Discover');
    expect(document.title).toBe('Discover | Goooodstuff');
    show('discover', 'สำรวจ');
    expect(document.title).toBe('สำรวจ | Goooodstuff');
    show('listing', null);
    expect(document.title).toBe(BRAND_TITLE);
    show('listing', 'Pottery');
    act(() => root.unmount());
    expect(document.title).toBe(BRAND_TITLE);
  });
});
