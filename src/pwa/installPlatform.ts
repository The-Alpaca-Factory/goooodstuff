export type InstallPlatform = 'chromium' | 'ios' | 'in-app' | 'unsupported';

export interface PlatformEnv {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
}

const IN_APP = /\b(Line|Instagram|FBAN|FBAV|FB_IAB)\b/;

// The browser inside LINE, Instagram or Facebook
export function isInAppBrowser(userAgent: string): boolean {
  return IN_APP.test(userAgent);
}

function isIos({ userAgent, platform, maxTouchPoints }: PlatformEnv): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  // iPadOS asks for the desktop site and reports a Mac
  return platform === 'MacIntel' && (maxTouchPoints ?? 0) > 1;
}

// Which install route this browser offers. Android and desktop Chromium also need the saved install event.
export function detectInstallPlatform(env: PlatformEnv): InstallPlatform {
  const ua = env.userAgent;
  if (isInAppBrowser(ua)) return 'in-app';
  if (isIos(env)) return 'ios';
  if (/Firefox|FxiOS/.test(ua)) return 'unsupported';
  if (/Chrome|Chromium|Edg\//.test(ua)) return 'chromium';
  return 'unsupported';
}

// Chrome, Firefox and Edge on iOS install from their own address bar menu, not from Safari's toolbar
export function isIosSafari(env: PlatformEnv): boolean {
  return (
    detectInstallPlatform(env) === 'ios' &&
    !/CriOS|FxiOS|EdgiOS|OPiOS/.test(env.userAgent)
  );
}
