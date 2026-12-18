import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session, SupabaseClient } from '@supabase/supabase-js';

const track = vi.fn();
vi.mock('../../src/services/analytics', () => ({
  track: (...a: unknown[]) => track(...a),
}));
vi.mock('../../src/checkout/checkout', () => ({
  clearCheckoutSignIn: vi.fn(),
}));

const { startAuthSession } = await import('../../src/store/authSession');
const { isEmailLinkSignIn } = await import('../../src/utils/emailLinkSignIn');

const session = { user: { id: 'u1' } } as unknown as Session;
const flush = () => new Promise((r) => setTimeout(r, 0));

async function start(opened: boolean, current: Session | null = session) {
  const auth = {
    onAuthStateChange: () => ({
      data: { subscription: { unsubscribe: vi.fn() } },
    }),
    getSession: async () => ({ data: { session: current } }),
    getUser: async () => ({ error: null }),
  };
  startAuthSession(
    {
      setSession: vi.fn(),
      hydrate: async () => {},
      clearAccount: vi.fn(),
      onForcedSignOut: vi.fn(),
      onSettled: vi.fn(),
    },
    async () => ({ auth }) as never as SupabaseClient,
    opened,
  );
  await flush();
}

beforeEach(() => track.mockReset());

describe('login_completed from an email link', () => {
  it('is sent once when the app opens from a sign-in email link', async () => {
    await start(true);
    expect(track).toHaveBeenCalledExactlyOnceWith('login_completed', {
      method: 'email_link',
    });
  });

  it('is not sent for a normal visit or when sign-in failed', async () => {
    await start(false);
    await start(true, null);
    expect(track).not.toHaveBeenCalled();
  });

  it('tells an email link from a Google return', () => {
    expect(isEmailLinkSignIn('#access_token=a&type=magiclink')).toBe(true);
    expect(isEmailLinkSignIn('#access_token=a&type=signup')).toBe(false);
    expect(isEmailLinkSignIn('#access_token=a&type=email')).toBe(false);
    expect(isEmailLinkSignIn('#access_token=a&token_type=bearer')).toBe(false);
    expect(isEmailLinkSignIn('#type=magiclink')).toBe(false);
    expect(isEmailLinkSignIn('')).toBe(false);
  });
});
