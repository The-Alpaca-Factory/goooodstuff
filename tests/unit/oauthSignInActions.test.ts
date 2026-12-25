// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  signInWithOAuth: vi.fn(),
  linkIdentity: vi.fn(),
  getSession: vi.fn(),
}));
vi.mock('../../src/lib/supabase', () => ({ supabase: { auth: mocks } }));

import { takeOAuthSignInStarted } from '../../src/checkout/oauthSignInMarker';
import {
  SignInSessionProvider,
  useAuthActions,
  type AuthActions,
} from '../../src/store/useAuthActions';

let actions: AuthActions;
function Probe() {
  actions = useAuthActions();
  return null;
}

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, '', '/profile');
  mocks.signInWithOAuth.mockReset().mockResolvedValue({ error: null });
  mocks.linkIdentity.mockReset().mockResolvedValue({ error: null });
  mocks.getSession.mockReset().mockResolvedValue({
    data: { session: { user: { id: 'u1' } } },
    error: null,
  });
  renderToStaticMarkup(
    createElement(SignInSessionProvider, {
      applySignedInSession: async () => {},
      children: createElement(Probe),
    }),
  );
});

const origin = () => window.location.origin;

describe.each([
  ['signInWithFacebook', 'facebook', 'facebook'],
  ['signInWithLine', 'custom:line', 'line'],
] as const)('%s', (action, provider, method) => {
  it('keeps the redirect path and marks the sign-in', async () => {
    const result = await actions[action]('/listings/yoga/review?date=1');
    expect(result).toEqual({ error: null });
    expect(mocks.signInWithOAuth).toHaveBeenCalledWith({
      provider,
      options: {
        redirectTo: `${origin()}/login?redirect=%2Flistings%2Fyoga%2Freview%3Fdate%3D1`,
      },
    });
    expect(takeOAuthSignInStarted()).toBe(method);
  });
});

describe('connectProvider', () => {
  it.each([
    ['facebook', 'facebook'],
    ['line', 'custom:line'],
    ['google', 'google'],
  ] as const)(
    'connects %s and returns to this page',
    async (name, provider) => {
      window.history.replaceState(
        null,
        '',
        '/profile?tab=a&error=server_error&error_code=email_exists&error_description=x#error=server_error',
      );
      expect(await actions.connectProvider(name, 'u1')).toEqual({
        error: null,
      });
      expect(mocks.linkIdentity).toHaveBeenCalledWith({
        provider,
        options: {
          redirectTo: `${origin()}/profile?tab=a`,
          ...(name === 'google'
            ? { queryParams: { prompt: 'select_account' } }
            : {}),
        },
      });
      expect(takeOAuthSignInStarted()).toBeNull();
    },
  );

  it('refuses without a signed-in User and stays on the page', async () => {
    mocks.getSession.mockResolvedValue({
      data: { session: null },
      error: null,
    });
    expect(await actions.connectProvider('line', 'u1')).toEqual({
      error: 'Please sign in first to connect this login.',
    });
    expect(mocks.linkIdentity).not.toHaveBeenCalled();
  });

  it('refuses when the stored session is another User', async () => {
    expect(await actions.connectProvider('line', 'u2')).toEqual({
      error: 'Please sign in first to connect this login.',
    });
    expect(mocks.linkIdentity).not.toHaveBeenCalled();
  });

  it('returns the text for an error from the auth server', async () => {
    mocks.linkIdentity.mockResolvedValue({
      error: { code: 'identity_already_exists', message: 'Reworded' },
    });
    expect(await actions.connectProvider('facebook', 'u1')).toEqual({
      error:
        'This login is already connected to an account. Sign in with it to use that account.',
    });
  });
});
