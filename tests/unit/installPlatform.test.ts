import { describe, expect, it } from 'vitest';
import {
  detectInstallPlatform,
  isIosSafari,
} from '../../src/pwa/installPlatform';

const UA = {
  iosSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  iosChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0.6367.88 Mobile/15E148 Safari/604.1',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
  desktopChrome:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  desktopSafari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  firefox:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:125.0) Gecko/20100101 Firefox/125.0',
  line: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.5.0',
  lineAndroid:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36 Line/14.5.0',
  instagram:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.0.0',
  facebook:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/450.0.0.0]',
};

describe('detectInstallPlatform', () => {
  it.each([
    ['iOS Safari', UA.iosSafari, 'ios'],
    ['iOS Chrome', UA.iosChrome, 'ios'],
    ['Android Chrome', UA.androidChrome, 'chromium'],
    ['desktop Chrome', UA.desktopChrome, 'chromium'],
    ['desktop Safari', UA.desktopSafari, 'unsupported'],
    ['Firefox', UA.firefox, 'unsupported'],
    ['LINE on iOS', UA.line, 'in-app'],
    ['LINE on Android', UA.lineAndroid, 'in-app'],
    ['Instagram', UA.instagram, 'in-app'],
    ['Facebook', UA.facebook, 'in-app'],
  ])('%s', (_name, userAgent, expected) => {
    expect(detectInstallPlatform({ userAgent })).toBe(expected);
  });

  it('treats an iPad that asks for the desktop site as iOS', () => {
    expect(
      detectInstallPlatform({
        userAgent: UA.desktopSafari,
        platform: 'MacIntel',
        maxTouchPoints: 5,
      }),
    ).toBe('ios');
  });
});

describe('isIosSafari', () => {
  it('is true for Safari and false for other iOS browsers', () => {
    expect(isIosSafari({ userAgent: UA.iosSafari })).toBe(true);
    expect(isIosSafari({ userAgent: UA.iosChrome })).toBe(false);
    expect(
      isIosSafari({ userAgent: UA.iosSafari.replace('Version/', 'FxiOS/') }),
    ).toBe(false);
    expect(
      isIosSafari({ userAgent: UA.iosSafari.replace('Version/', 'EdgiOS/') }),
    ).toBe(false);
  });

  it('is false off iOS', () => {
    expect(isIosSafari({ userAgent: UA.desktopSafari })).toBe(false);
    expect(isIosSafari({ userAgent: UA.androidChrome })).toBe(false);
  });
});
