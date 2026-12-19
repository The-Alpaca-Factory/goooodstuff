import { detectInstallPlatform, type InstallPlatform } from './installPlatform';

export const INSTALL_CLOSED_KEY = 'goooodstuff_install_closed_until_v1';
export const INSTALL_CLOSED_MS = 30 * 24 * 60 * 60 * 1000;

// src/services/pwaEvents.ts turns these into analytics events
export type InstallEvent =
  | { type: 'prompt_captured' }
  | { type: 'invite_shown'; offer: InstallOffer; surface: string }
  | { type: 'invite_closed'; surface: string }
  | { type: 'guide_opened'; offer: InstallOffer }
  | {
      type: 'prompt_result';
      surface: string;
      outcome: 'accepted' | 'dismissed';
    }
  | { type: 'installed' };

export type InstallOffer = 'native' | 'ios' | 'in-app';

export interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface InstallSnapshot {
  platform: InstallPlatform;
  standalone: boolean;
  installed: boolean;
  hasPrompt: boolean;
  closedUntil: number;
}

export interface InstallOfferInput extends InstallSnapshot {
  now: number;
}

// Where installing is not possible, there is no offer
export function getInstallOffer(s: InstallSnapshot): InstallOffer | null {
  if (s.standalone || s.installed) return null;
  if (s.platform === 'chromium') return s.hasPrompt ? 'native' : null;
  if (s.platform === 'ios') return 'ios';
  if (s.platform === 'in-app') return 'in-app';
  return null;
}

// The drawer item ignores the closed time; the card does not
export function shouldShowInviteCard(s: InstallOfferInput): boolean {
  return getInstallOffer(s) !== null && s.now >= s.closedUntil;
}

export function readClosedUntil(
  storage: Pick<Storage, 'getItem'> | null,
): number {
  try {
    const value = Number(storage?.getItem(INSTALL_CLOSED_KEY));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

export function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const iosStandalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return (
    iosStandalone ||
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches)
  );
}

type Listener = () => void;

let promptEvent: InstallPromptEvent | null = null;
let installed = false;
let started = false;
let snapshot: InstallSnapshot | null = null;
const listeners = new Set<Listener>();
const eventListeners = new Set<(event: InstallEvent) => void>();

export function subscribeInstallEvents(
  listener: (event: InstallEvent) => void,
): () => void {
  eventListeners.add(listener);
  return () => eventListeners.delete(listener);
}

export function emitInstallEvent(event: InstallEvent): void {
  eventListeners.forEach((listener) => listener(event));
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function buildSnapshot(): InstallSnapshot {
  return {
    platform: detectInstallPlatform({
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      maxTouchPoints: navigator.maxTouchPoints,
    }),
    standalone: detectStandalone(),
    installed,
    hasPrompt: promptEvent !== null,
    closedUntil: readClosedUntil(safeStorage()),
  };
}

function refresh(): void {
  snapshot = buildSnapshot();
  listeners.forEach((l) => l());
}

export function getInstallSnapshot(): InstallSnapshot {
  snapshot ??= buildSnapshot();
  return snapshot;
}

export function subscribeInstallState(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Call before React starts: the browser can fire the install event before the first render
export function startInstallCapture(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    promptEvent = e as InstallPromptEvent;
    refresh();
    emitInstallEvent({ type: 'prompt_captured' });
  });
  window.addEventListener('appinstalled', () => {
    promptEvent = null;
    installed = true;
    refresh();
    emitInstallEvent({ type: 'installed' });
  });
}

// Needs a tap: the browser accepts the saved event once, from a user gesture
export async function promptInstall(
  surface: string,
): Promise<'accepted' | 'dismissed' | null> {
  const event = promptEvent;
  if (!event) return null;
  promptEvent = null;
  refresh();
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    emitInstallEvent({ type: 'prompt_result', surface, outcome });
    return outcome;
  } catch {
    return null;
  }
}

export function closeInvite(surface: string, now: number = Date.now()): void {
  try {
    safeStorage()?.setItem(INSTALL_CLOSED_KEY, String(now + INSTALL_CLOSED_MS));
  } catch {
    // Storage can be blocked; the card then returns on the next visit
  }
  refresh();
  emitInstallEvent({ type: 'invite_closed', surface });
}

// Test hook: forget the module state
export function resetInstallStateForTests(): void {
  promptEvent = null;
  installed = false;
  started = false;
  snapshot = null;
  listeners.clear();
  eventListeners.clear();
}
