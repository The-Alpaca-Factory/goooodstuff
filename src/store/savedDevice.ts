import { STORAGE_KEY } from './persistedState';

// A second key: a tab with an older frontend rewrites STORAGE_KEY and would drop these fields
export const SAVED_MOVE_KEY = 'goooodstuff_saved_move_v1';

export interface SavedDeviceState {
  // A visitor's list, and a list from before the account kept it
  saved: string[];
  // Claimed by a User and not yet in their account: hidden from everyone else
  claimed: Record<string, string[]>;
  // Copied from a User who leaves for an older account, for whoever is signed in next
  handover: { from: string; slugs: string[] } | null;
}

export function union(...lists: (readonly string[])[]): string[] {
  return [...new Set(lists.flat())];
}

function slugList(raw: unknown): string[] {
  return Array.isArray(raw)
    ? union(raw.filter((s): s is string => typeof s === 'string' && s !== ''))
    : [];
}

function parseObject(raw: string | null): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(raw ?? '{}');
    return value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function parse(main: string | null, move: string | null): SavedDeviceState {
  const extra = parseObject(move);
  const claimed: Record<string, string[]> = {};
  for (const [userId, slugs] of Object.entries(
    (extra.claimed as object | undefined) ?? {},
  )) {
    const list = slugList(slugs);
    if (list.length > 0) claimed[userId] = list;
  }
  const handover = extra.handover as { from?: unknown; slugs?: unknown } | null;
  return {
    saved: slugList(parseObject(main).savedSlugs),
    claimed,
    handover:
      typeof handover?.from === 'string'
        ? { from: handover.from, slugs: slugList(handover.slugs) }
        : null,
  };
}

function readRaw(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

const EMPTY_MOVE = JSON.stringify({ claimed: {}, handover: null });
const listeners = new Set<() => void>();
// The last value that storage refused, so the tab keeps what is on screen
let unsaved: SavedDeviceState | null = null;
let cache: {
  main: string | null;
  move: string | null;
  state: SavedDeviceState;
};

function read(): SavedDeviceState {
  if (unsaved) return unsaved;
  const main = readRaw(STORAGE_KEY);
  const move = readRaw(SAVED_MOVE_KEY);
  if (!cache || cache.main !== main || cache.move !== move) {
    cache = { main, move, state: parse(main, move) };
  }
  return cache.state;
}

// Reads storage again for each change, so a change of another tab stays. False when storage refused.
function write(
  change: (state: SavedDeviceState) => Partial<SavedDeviceState>,
): boolean {
  const before = read();
  const next = { ...before, ...change(before) };
  let stored = true;
  try {
    const storage = window.localStorage;
    // The claim goes first: a stop between the two writes then leaves a copy, not a loss
    const move = JSON.stringify({
      // No User ID stays behind once its list has moved
      claimed: Object.fromEntries(
        Object.entries(next.claimed).filter(([, slugs]) => slugs.length > 0),
      ),
      handover: next.handover,
    });
    if (storage.getItem(SAVED_MOVE_KEY) !== null || move !== EMPTY_MOVE) {
      storage.setItem(SAVED_MOVE_KEY, move);
    }
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...parseObject(storage.getItem(STORAGE_KEY)),
        savedSlugs: next.saved,
      }),
    );
    unsaved = null;
  } catch {
    unsaved = next;
    stored = false;
  }
  listeners.forEach((listener) => listener());
  return stored;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export const savedDevice = { read, write, subscribe };
