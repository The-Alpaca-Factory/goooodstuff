import type { GuestDetails } from '../utils/navigation';

// The last confirmed User on this device; a new epoch voids what visitors typed before
const RECORD_KEY = 'goooodstuff_checkout_user';

interface DeviceRecord {
  userId: string | null;
  epoch: string;
}

export interface HeldCheckout {
  // As read from history or the saved copy; show them only through visibleDetails
  details: GuestDetails;
  ownerId: string | null;
  // False while the User is known only from a saved session, which can turn out to be dead
  confirmed: boolean;
  // Goes up each time the earlier User's details are dropped
  resetCount: number;
}

function defaultStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

const newEpoch = () => Math.random().toString(36).slice(2, 12);

// Undefined when storage cannot be read
function readRecord(storage: Storage | null): DeviceRecord | null | undefined {
  try {
    if (!storage) return undefined;
    const raw = storage.getItem(RECORD_KEY);
    return raw ? (JSON.parse(raw) as DeviceRecord) : null;
  } catch {
    return undefined;
  }
}

function writeRecord(storage: Storage | null, record: DeviceRecord): boolean {
  try {
    storage?.setItem(RECORD_KEY, JSON.stringify(record));
    return Boolean(storage);
  } catch {
    // Storage can be full or blocked
    return false;
  }
}

export function confirmDeviceUser(
  userId: string,
  storage: Storage | null = defaultStorage(),
): void {
  const record = readRecord(storage);
  if (record?.userId === userId) return;
  const epoch = !record || record.userId ? newEpoch() : record.epoch;
  writeRecord(storage, { userId, epoch });
}

// Compares first, so a tab that hears of the sign-out late changes nothing
export function signOutDeviceUser(
  userId: string,
  storage: Storage | null = defaultStorage(),
): void {
  if (readRecord(storage)?.userId !== userId) return;
  writeRecord(storage, { userId: null, epoch: newEpoch() });
}

export function readDeviceUser(
  storage: Storage | null = defaultStorage(),
): string | null {
  return readRecord(storage)?.userId ?? null;
}

export function visibleDetails(
  details: GuestDetails,
  userId: string | null,
  storage: Storage | null = defaultStorage(),
): GuestDetails {
  const { ownerId, unconfirmed, epoch } = details;
  if (ownerId) {
    if (ownerId === userId) return details;
    if (userId || !unconfirmed) return {};
  }
  // No epoch: saved by the version before this one, or with storage blocked
  if (!epoch) return details;
  const record = readRecord(storage);
  return record === undefined || record?.epoch === epoch ? details : {};
}

export function openCheckout(
  details: GuestDetails,
  userId: string | null,
  sessionUserId: string | undefined,
): HeldCheckout {
  const { ownerId, unconfirmed } = visibleDetails(details, userId);
  const owner = ownerId ?? userId;
  return {
    details,
    ownerId: owner,
    confirmed: ownerId
      ? !unconfirmed
      : owner !== null && owner === sessionUserId,
    resetCount: 0,
  };
}

// Returns the same object when nothing changes
export function followUser(
  held: HeldCheckout,
  userId: string | null,
  sessionUserId: string | undefined,
): HeldCheckout {
  const confirmed = userId !== null && userId === sessionUserId;
  if (held.ownerId === userId) {
    return confirmed && !held.confirmed ? { ...held, confirmed } : held;
  }
  if (!held.ownerId) return { ...held, ownerId: userId, confirmed };
  // A saved session that never gave a User may be dead: the fields stay, and still belong to that User
  if (userId === null && !held.confirmed) return held;
  return {
    details: {},
    ownerId: userId,
    confirmed,
    resetCount: held.resetCount + 1,
  };
}

// Marks the details with who they belong to before they go to history or the saved copy
export function stampDetails(
  fields: GuestDetails,
  held: Pick<HeldCheckout, 'ownerId' | 'confirmed'>,
  storage: Storage | null = defaultStorage(),
): GuestDetails {
  const { name, contact, note } = fields;
  if (!name && !contact && !note) return {};
  const details: GuestDetails = { name, contact, note };
  const { ownerId, confirmed } = held;
  if (ownerId && confirmed) return { ...details, ownerId };
  let record = readRecord(storage);
  if (record === null) {
    const first = { userId: null, epoch: newEpoch() };
    if (writeRecord(storage, first)) record = first;
  }
  if (record) details.epoch = record.epoch;
  return ownerId ? { ...details, ownerId, unconfirmed: true } : details;
}
