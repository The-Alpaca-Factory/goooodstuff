// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  GUEST_EMAIL_FAILED_MESSAGE,
  useHostAction,
} from '../../src/components/host/useHostAction';
import { approveHostBooking } from '../../src/services/hostGuestsService';
import { hostMarkBookingRefunded } from '../../src/services/cancellationService';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const showToast = vi.fn();
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({ showToast }),
}));

const row = {
  id: 'b1',
  ticket_code: 'T-1',
  guest_name: 'Nok',
  guest_contact: 'nok@example.com',
  guest_user_id: 'g1',
  adults: 2,
  youths: 0,
  total: 1000,
  rejection_reason: null,
};
const client = {
  rpc: vi.fn().mockResolvedValue({ data: row, error: null }),
} as unknown as SupabaseClient;
const failingNotifier = vi.fn().mockRejectedValue(new Error('502'));

let run: ReturnType<typeof useHostAction>['runHostAction'];
function Harness() {
  run = useHostAction().runHostAction;
  return null;
}

async function mount() {
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(createElement(Harness)));
  return root;
}

afterEach(() => showToast.mockClear());

describe('Guest email failure after a Host action', () => {
  it('keeps an approval saved and warns the Host', async () => {
    await mount();
    const onSuccess = vi.fn();
    let ok = false;
    await act(async () => {
      ok = await run(
        'b1',
        () => approveHostBooking('b1', { client, notifier: failingNotifier }),
        'Could not approve booking',
        onSuccess,
      );
    });
    expect(ok).toBe(true);
    expect(onSuccess).toHaveBeenCalledOnce();
    expect(showToast).toHaveBeenCalledWith(
      'Saved, but the email to the Guest was not sent.',
    );
    expect(GUEST_EMAIL_FAILED_MESSAGE).toBe(
      'Saved, but the email to the Guest was not sent.',
    );
  });

  it('keeps a refund saved and warns the Host', async () => {
    await mount();
    const onSuccess = vi.fn();
    await act(async () => {
      await run(
        'b1',
        () =>
          hostMarkBookingRefunded('b1', { client, notifier: failingNotifier }),
        'Could not mark booking refunded',
        onSuccess,
      );
    });
    expect(onSuccess).toHaveBeenCalledOnce();
    expect(showToast).toHaveBeenLastCalledWith(GUEST_EMAIL_FAILED_MESSAGE);
  });

  it('shows no warning when the email is sent', async () => {
    await mount();
    await act(async () => {
      await run(
        'b1',
        () =>
          approveHostBooking('b1', {
            client,
            notifier: vi.fn().mockResolvedValue(undefined),
          }),
        'Could not approve booking',
        vi.fn(),
      );
    });
    expect(showToast).not.toHaveBeenCalled();
  });
});
