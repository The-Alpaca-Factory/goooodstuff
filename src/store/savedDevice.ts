import { STORAGE_KEY } from './persistedState';

// A second key: a tab with an older frontend rewrites STORAGE_KEY from memory, which would drop these fields
// or give a moved list to the next User. STORAGE_KEY keeps a copy of `saved` for a rollback.
export const SAVED_MOVE_KEY = 'goooodstuff_saved_move_v1';

export interface SavedDeviceState {
  // A visitor's list, and a list from before the account kept it
  saved: string[];
  // Claimed by a User and not yet in their account: hidden from everyone else
  claimed: Record<string, string[]>;
  // Deleted by "I already have an account": it claims nothing while its session is still here
  deletedUserId: string | null;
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
  return {
    // The old key counts only until this key holds the list
    saved: slugList(
      Array.isArray(extra.saved) ? extra.saved : parseObject(main).savedSlugs,
    ),
    claimed,
    deletedUserId:
      typeof extra.deletedUserId === 'string' ? extra.deletedUserId : null,
  };
}

function readRaw(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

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
  // When storage refuses: may this tab keep the change in memory, given the list that storage still holds?
  keepInMemory: (stored: readonly string[]) => boolean = () => true,
): boolean {
  const before = read();
  const next = { ...before, ...change(before) };
  try {
    window.localStorage.setItem(
      SAVED_MOVE_KEY,
      JSON.stringify({
        saved: next.saved,
        // No User ID stays behind once its list has moved
        claimed: Object.fromEntries(
          Object.entries(next.claimed).filter(([, slugs]) => slugs.length > 0),
        ),
        deletedUserId: next.deletedUserId,
      }),
    );
  } catch {
    const stored = parse(readRaw(STORAGE_KEY), readRaw(SAVED_MOVE_KEY)).saved;
    if (!keepInMemory(stored)) return false;
    unsaved = next;
    listeners.forEach((listener) => listener());
    return false;
  }
  unsaved = null;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...parseObject(window.localStorage.getItem(STORAGE_KEY)),
        savedSlugs: next.saved,
      }),
    );
  } catch {
    // Only the copy for a rollback: the list itself is stored
  }
  listeners.forEach((listener) => listener());
  return true;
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
