export type InstallPlatform = 'chromium' | 'ios' | 'in-app' | 'unsupported';

export interface PlatformEnv {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
}

const IN_APP = /\b(Line|Instagram|FBAN|FBAV|FB_IAB)\b/;

function isIos({ userAgent, platform, maxTouchPoints }: PlatformEnv): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  // iPadOS asks for the desktop site and reports a Mac
  return platform === 'MacIntel' && (maxTouchPoints ?? 0) > 1;
}

// Which install route this browser offers. Android and desktop Chromium also need the saved install event.
export function detectInstallPlatform(env: PlatformEnv): InstallPlatform {
  const ua = env.userAgent;
  if (IN_APP.test(ua)) return 'in-app';
  if (isIos(env)) return 'ios';
  if (/Firefox|FxiOS/.test(ua)) return 'unsupported';
  if (/Chrome|Chromium|Edg\//.test(ua)) return 'chromium';
  return 'unsupported';
}
