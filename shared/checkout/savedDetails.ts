import type { GuestDetails } from '../utils/navigation';

// History state holds only a key to these details: a page cannot change its earlier history entries, but it can empty this
const DETAILS_KEY = 'goooodstuff_checkout_details_v1';
// A new value at each sign-out that a User chose, so a tab restored later also drops its details
const SIGN_OUT_KEY = 'goooodstuff_checkout_sign_out';
const MAX_ENTRIES = 50;

interface SavedDetails {
  signOut: string | null;
  // Oldest first
  entries: [key: string, guest: GuestDetails][];
}

// Not the DOM type: the Worker also type-checks this file, through navigation.ts
type WebStorage = Record<'getItem' | 'removeItem', (key: string) => unknown> & {
  setItem: (key: string, value: string) => void;
};

// Used only while storage is blocked or full
let memory: SavedDetails | null = null;
let memorySignOut: string | null = null;

const storage = (name: 'localStorage' | 'sessionStorage') =>
  (globalThis as unknown as Record<string, WebStorage>)[name];

const newKey = () => Math.random().toString(36).slice(2, 12);

function dropDetails(): void {
  memory = null;
  try {
    storage('sessionStorage').removeItem(DETAILS_KEY);
  } catch {
    // Nothing is saved when storage is blocked
  }
}

export function readSignOutMark(): string | null {
  if (memorySignOut) return memorySignOut;
  try {
    const mark = storage('localStorage').getItem(SIGN_OUT_KEY);
    return typeof mark === 'string' ? mark : null;
  } catch {
    return null;
  }
}

function readStored(): SavedDetails | null {
  try {
    const raw = storage('sessionStorage').getItem(DETAILS_KEY);
    const saved = JSON.parse(String(raw)) as Partial<SavedDetails> | null;
    if (!saved || !Array.isArray(saved.entries)) return null;
    return {
      signOut: saved.signOut ?? null,
      entries: saved.entries.filter((entry) => Array.isArray(entry)),
    };
  } catch {
    return null;
  }
}

function load(): SavedDetails {
  const signOut = readSignOutMark();
  const saved = memory ?? readStored();
  if (saved?.signOut === signOut) return saved;
  if (saved) dropDetails();
  return { signOut, entries: [] };
}

// Do not call during a render: each call with new details saves them
export function saveDetails(guest: GuestDetails): string | null {
  const text = JSON.stringify(guest);
  if (text === '{}') return null;
  const { signOut, entries } = load();
  const same = entries.find(([, saved]) => JSON.stringify(saved) === text);
  const key = same?.[0] ?? newKey();
  const next: SavedDetails = {
    signOut,
    entries: [
      ...entries.filter((entry) => entry !== same),
      [key, guest] as [string, GuestDetails],
    ].slice(-MAX_ENTRIES),
  };
  try {
    storage('sessionStorage').setItem(DETAILS_KEY, JSON.stringify(next));
    memory = null;
  } catch {
    memory = next;
  }
  return key;
}

export function readDetails(key: string): unknown {
  return load().entries.find(([saved]) => saved === key)?.[1];
}

export function dropDetailsOnSignOut(): void {
  dropDetails();
  const mark = newKey();
  try {
    storage('localStorage').setItem(SIGN_OUT_KEY, mark);
    memorySignOut = null;
  } catch {
    memorySignOut = mark;
  }
}

// Drops what was saved before a sign-out that a User chose in another tab
export function dropAfterOtherSignOut(): void {
  load();
}
