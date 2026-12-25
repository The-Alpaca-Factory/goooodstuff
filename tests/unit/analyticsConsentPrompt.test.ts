// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/store/appStore', () => ({
  useProfileSlice: () => ({ analyticsConsent: null }),
  useAppActions: () => ({ setAnalyticsChoice: () => {} }),
}));
vi.mock('../../src/services/analytics', () => ({
  isAnalyticsEnabled: () => true,
}));

import { AnalyticsConsentPrompt } from '../../src/components/AnalyticsConsentPrompt';

const render = (path: string) =>
  renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(AnalyticsConsentPrompt),
    ),
  );

describe('AnalyticsConsentPrompt', () => {
  it('does not ask over the Gustav screen', () => {
    expect(render('/')).toBe('');
  });

  it('asks on Discover', () => {
    expect(render('/discover')).toContain('Accept');
  });
});
