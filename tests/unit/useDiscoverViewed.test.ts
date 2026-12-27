// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnalyticsConsent } from '../../shared/types';
import { createAnalyticsConsent } from '../../src/utils/analyticsConsent';

const track = vi.fn();
let consent: AnalyticsConsent | null = null;
vi.mock('../../src/services/analytics', () => ({
  track: (...a: unknown[]) => track(...a),
}));
vi.mock('../../src/store/appStore', () => ({
  useProfileSlice: () => ({ analyticsConsent: consent }),
}));

import { useDiscoverViewed } from '../../src/hooks/useDiscoverViewed';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function Probe() {
  useDiscoverViewed();
  return null;
}

let root: Root;
const render = () => act(() => root.render(createElement(Probe)));

beforeEach(() => {
  track.mockReset();
  consent = null;
  root = createRoot(document.createElement('div'));
});
afterEach(() => act(() => root.unmount()));

describe('discover_viewed', () => {
  it('is sent once on mount for a visitor who already agreed', () => {
    consent = createAnalyticsConsent(true);
    render();
    render();
    expect(track).toHaveBeenCalledExactlyOnceWith('discover_viewed');
  });

  it('is sent once, when the visitor accepts on the page', () => {
    render();
    expect(track).not.toHaveBeenCalled();
    consent = createAnalyticsConsent(true);
    render();
    render();
    expect(track).toHaveBeenCalledExactlyOnceWith('discover_viewed');
  });

  it('is not sent after Decline', () => {
    consent = createAnalyticsConsent(false);
    render();
    expect(track).not.toHaveBeenCalled();
  });
});
