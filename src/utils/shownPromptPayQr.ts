import type { PromptPayQrConfig } from '../../shared/types';

export interface ShownQrState {
  // The QR on screen, whose ID goes with the Booking
  shown?: PromptPayQrConfig;
  // The newer QR the Guest saw the notice for and answered "I paid the old one"
  keptOver: { latest: PromptPayQrConfig | undefined } | null;
}

export const NO_SHOWN_QR: ShownQrState = { keptOver: null };

// An account name is not part of the QR. Data with no ID is compared by destination instead.
export function isSameQr(
  a: PromptPayQrConfig | undefined,
  b: PromptPayQrConfig | undefined,
): boolean {
  if (!a || !b) return a === b;
  if (a.id && b.id) return a.id === b.id;
  return (
    a.qrImageUrl === b.qrImageUrl &&
    a.promptPayTarget?.type === b.promptPayTarget?.type &&
    a.promptPayTarget?.target === b.promptPayTarget?.target
  );
}

// Returns the same object when nothing changes, so it is safe to call while rendering
export function observeQr(
  state: ShownQrState,
  latest: PromptPayQrConfig | undefined,
): ShownQrState {
  const { shown, keptOver } = state;
  if (!shown || isSameQr(shown, latest)) {
    if (shown === latest && !keptOver) return state;
    return { shown: latest, keptOver: null };
  }
  // Another change since the answer: ask again
  if (keptOver && !isSameQr(keptOver.latest, latest)) {
    return { shown, keptOver: null };
  }
  return state;
}

export function hasQrChanged(
  state: ShownQrState,
  latest: PromptPayQrConfig | undefined,
): boolean {
  return Boolean(
    state.shown && !state.keptOver && !isSameQr(state.shown, latest),
  );
}
