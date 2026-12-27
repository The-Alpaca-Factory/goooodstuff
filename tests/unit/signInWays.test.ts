import { describe, expect, it } from 'vitest';
import {
  beginSignInWithHandoff,
  clearCheckoutSignIn,
  holdCheckout,
  readCheckout,
} from '../../src/checkout/checkout';
import en from '../../shared/i18n/locales/en/account';
import { isInAppBrowser } from '../../src/pwa/installPlatform';
import { authErrorText } from '../../src/utils/authErrorText';
import { authMessageKey } from '../../src/utils/authMessageKey';
import { readOnboardingDraft } from '../../src/utils/onboardingDraft';
import {
  getSignInMethod,
  isSocialOnlyUser,
} from '../../src/utils/signInMethod';
import { listSignInProviders } from '../../src/utils/signInProviders';
import { MemoryStorage } from './fakes/memoryStorage';

const user = (provider: string, providers = [provider]) => ({
  app_metadata: { provider, providers },
});

describe('sign-in providers', () => {
  it('lists LINE, Google, Facebook, and only Google while the flags are off', () => {
    expect(
      listSignInProviders({ 'line-sign-in': true, 'facebook-sign-in': true }),
    ).toEqual(['line', 'google', 'facebook']);
    expect(listSignInProviders({ 'facebook-sign-in': true })).toEqual([
      'google',
      'facebook',
    ]);
    expect(listSignInProviders(undefined)).toEqual(['google']);
  });

  it('knows the in-app browsers', () => {
    expect(isInAppBrowser('Mozilla/5.0 (iPhone) Line/14.1.0')).toBe(true);
    expect(isInAppBrowser('Mozilla/5.0 (iPhone) Instagram 300.0')).toBe(true);
    expect(isInAppBrowser('Mozilla/5.0 [FBAN/FBIOS;FBAV/400.0]')).toBe(true);
    expect(isInAppBrowser('Mozilla/5.0 (iPhone) Version/17 Safari/604.1')).toBe(
      false,
    );
  });
});

describe('how a User came', () => {
  it('names the provider the User was created with', () => {
    expect(getSignInMethod(user('custom:line'))).toBe('line');
    expect(getSignInMethod(user('facebook'))).toBe('facebook');
    expect(getSignInMethod(user('google'))).toBe('google');
    expect(getSignInMethod(user('email'))).toBe('email');
    expect(getSignInMethod(null)).toBe('email');
  });

  it('offers the way back only to a LINE or Facebook User', () => {
    expect(isSocialOnlyUser(user('custom:line'))).toBe(true);
    expect(isSocialOnlyUser(user('facebook'))).toBe(true);
    expect(isSocialOnlyUser(user('email'))).toBe(false);
    expect(isSocialOnlyUser(user('google'))).toBe(false);
    expect(isSocialOnlyUser(user('google', ['google', 'facebook']))).toBe(
      false,
    );
    expect(isSocialOnlyUser(null)).toBe(false);
  });

  it('keeps the real method in the onboarding draft', () => {
    expect(readOnboardingDraft({ authMethod: 'line' })?.authMethod).toBe(
      'line',
    );
    expect(readOnboardingDraft({ authMethod: 'other' })).toBeNull();
  });
});

describe('holdCheckout', () => {
  it('keeps the Guest details across the sign-out of the way back', () => {
    const local = new MemoryStorage();
    const session = new MemoryStorage();
    const ports = { local, session, nonce: 'abc' };
    const location = { pathname: '/listings/x/review', search: '?session=1' };
    const guest = { contact: '0812345678', note: 'Vegetarian' };
    const { state } = beginSignInWithHandoff(location, guest, ports);

    const restore = holdCheckout(state.from, ports);
    clearCheckoutSignIn(ports);
    restore();

    const search = state.from.slice(state.from.indexOf('?'));
    expect(
      readCheckout({ pathname: location.pathname, search }, ports),
    ).toEqual({ ...guest, epoch: expect.any(String) });
  });
});

describe('connect error texts', () => {
  it.each(['identity_already_exists', 'email_exists'])(
    'translates %s',
    (code) => {
      const text = authErrorText({ message: '', code });
      expect(Object.values(en.errors)).toContain(text);
      expect(authMessageKey(text).key).not.toBe('common:errors.generic');
    },
  );
});
