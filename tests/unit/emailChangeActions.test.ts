// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  updateUser: vi.fn(),
  verifyOtp: vi.fn(),
  getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }),
}));
vi.mock('../../src/lib/supabase', () => ({ supabase: { auth } }));

import {
  SignInSessionProvider,
  useAuthActions,
  type AuthActions,
} from '../../src/store/useAuthActions';

const applySignedInSession = vi.fn(async () => {});
let actions: AuthActions;
function Probe() {
  actions = useAuthActions();
  return null;
}

beforeEach(() => {
  auth.updateUser.mockReset().mockResolvedValue({ error: null });
  auth.verifyOtp.mockReset();
  applySignedInSession.mockClear();
  renderToStaticMarkup(
    createElement(SignInSessionProvider, {
      applySignedInSession,
      children: createElement(Probe),
    }),
  );
});

describe('email change', () => {
  it('starts the change with the cleaned address', async () => {
    expect(await actions.startEmailChange('u1', ' New@Example.com ')).toEqual({
      error: null,
    });
    expect(auth.updateUser).toHaveBeenCalledWith({ email: 'new@example.com' });
  });

  it('gives the text for an address that another User has', async () => {
    auth.updateUser.mockResolvedValue({
      error: { message: 'Reworded by Supabase', code: 'email_exists' },
    });
    expect(await actions.startEmailChange('u1', 'taken@example.com')).toEqual({
      error:
        'This email is already used by another account. Sign in to that account, or use another email.',
    });
  });

  it('confirms the code and reads the profile again', async () => {
    const session = { user: { id: 'u1', email: 'new@example.com' } };
    auth.verifyOtp.mockResolvedValue({ data: { session }, error: null });
    expect(
      await actions.verifyEmailChange('u1', 'New@Example.com', '123 456'),
    ).toEqual({ error: null });
    expect(auth.verifyOtp).toHaveBeenCalledWith({
      email: 'new@example.com',
      token: '123456',
      type: 'email_change',
    });
    expect(applySignedInSession).toHaveBeenCalledWith(session);
  });

  it('keeps the session as it is after a wrong code', async () => {
    auth.verifyOtp.mockResolvedValue({
      data: { session: null },
      error: { message: 'x', code: 'otp_expired' },
    });
    expect(
      await actions.verifyEmailChange('u1', 'new@example.com', '000000'),
    ).toEqual({ error: 'Token has expired or is invalid' });
    expect(applySignedInSession).not.toHaveBeenCalled();
  });
});
