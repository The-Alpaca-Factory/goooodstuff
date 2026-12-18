// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { useSessionCancel } from '../../src/components/host/useSessionCancel';
import type { Session } from '../../src/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  showToast: vi.fn(),
  hostCancelSession: vi.fn(),
}));
vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    showToast: mocks.showToast,
    refreshLoadedListings: vi.fn(),
  }),
}));
vi.mock('../../src/services/cancellationService', () => ({
  hostCancelSession: mocks.hostCancelSession,
}));

let api: ReturnType<typeof useSessionCancel>;
function Harness() {
  api = useSessionCancel(() => {});
  return null;
}

async function cancelWith(result: object) {
  mocks.showToast.mockClear();
  mocks.hostCancelSession.mockResolvedValue({ error: null, ...result });
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(createElement(Harness)));
  await act(async () => api.request({ id: 's1' } as Session));
  await act(async () => api.changeReason('Teacher sick'));
  await act(async () => {
    await api.confirm();
  });
}

describe('Session Cancellation Guest emails', () => {
  it('warns the Host when a Guest email fails', async () => {
    await cancelWith({ bookings: [{}, {}], notificationErrors: ['502'] });
    expect(mocks.showToast).toHaveBeenCalledWith(
      'Saved, but the email to the Guest was not sent.',
    );
  });

  it('keeps the notified message when every email is sent', async () => {
    await cancelWith({ bookings: [{}, {}], notificationErrors: [] });
    expect(mocks.showToast).toHaveBeenCalledWith(
      'Session cancelled · 2 guests notified',
    );
  });
});
