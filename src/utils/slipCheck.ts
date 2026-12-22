export type SlipCheckStatus =
  | 'passed'
  | 'mismatch'
  | 'not_found'
  | 'fraud'
  | 'duplicate'
  | 'unchecked'
  | 'needs_host_review';

export interface SlipCheckSummary {
  status: SlipCheckStatus;
  reason: string | null;
  providerRef: string | null;
  // Slip2Go business code; 200401 is a receiver mismatch
  rawCode?: string | null;
  amount: number | null;
  checkedAt: string;
}

interface SlipCheckRow {
  status: SlipCheckStatus;
  reason: string | null;
  provider_ref: string | null;
  raw_code?: string | null;
  amount: number | string | null;
  created_at: string;
}

// A clean check of a Booking paid to a previous QR: stored as passed, so reuse of the slip is still caught
export const PREVIOUS_QR_REASON = 'Paid to your previous QR';

// The latest Slip Check is the one that counts; PostgREST returns embedded rows in no set order
export function latestSlipCheck(
  rows: SlipCheckRow[] | null | undefined,
): SlipCheckSummary | null {
  if (!rows?.length) return null;
  const latest = rows.reduce((a, b) => (b.created_at > a.created_at ? b : a));
  const amount = latest.amount === null ? null : Number(latest.amount);
  return {
    status: latest.status,
    reason: latest.reason,
    providerRef: latest.provider_ref,
    rawCode: latest.raw_code ?? null,
    amount: amount !== null && Number.isFinite(amount) ? amount : null,
    checkedAt: latest.created_at,
  };
}

const RECEIVER_MISMATCH_CODE = '200401';

// The slip is fine as far as the Guest knows: the Host's QR and the slip disagree, and only the Host can settle it
export function isReceiverMismatch(
  slipCheck: SlipCheckSummary | null | undefined,
): boolean {
  return (
    slipCheck?.status === 'mismatch' &&
    slipCheck.rawCode === RECEIVER_MISMATCH_CODE
  );
}

export type SlipBadgeTone = 'success' | 'warning' | 'danger' | 'neutral';

export interface SlipBadge {
  tone: SlipBadgeTone;
  label: string;
  detail?: string;
}

// What the Host sees on a Booking row; null means nothing to show
export function hostSlipBadge(
  slipCheck: SlipCheckSummary | null | undefined,
  // previousQr: a pending Booking paid to a previous QR, which the Host must know whatever the check found
  options: { confirmed: boolean; replaced: boolean; previousQr?: boolean },
): SlipBadge | null {
  const badge = slipResultBadge(slipCheck, options);
  if (!options.previousQr) return badge;
  if (!badge) {
    return {
      tone: 'warning',
      label: PREVIOUS_QR_REASON,
      detail: options.replaced ? 'Slip replaced' : undefined,
    };
  }
  // A receiver mismatch means the money reached neither QR, so do not say it was paid to the previous one
  const previous = isReceiverMismatch(slipCheck)
    ? 'Guest was shown your previous QR'
    : PREVIOUS_QR_REASON;
  return {
    tone: badge.tone === 'danger' ? 'danger' : 'warning',
    label: badge.label,
    detail: [previous, badge.detail].filter(Boolean).join(' · '),
  };
}

function slipResultBadge(
  slipCheck: SlipCheckSummary | null | undefined,
  options: { confirmed: boolean; replaced: boolean },
): SlipBadge | null {
  if (!slipCheck) return null;
  const { status } = slipCheck;
  if (status === 'passed') {
    if (!options.confirmed) return null;
    return {
      tone: 'success',
      label: `Verified by bank${slipCheck.providerRef ? ` · ref ${slipCheck.providerRef}` : ''}`,
    };
  }
  if (options.confirmed) return null;
  const replaced = options.replaced ? 'Slip replaced' : undefined;
  switch (status) {
    case 'fraud':
      return {
        tone: 'danger',
        label: 'Possible fake slip',
        detail: replaced ?? slipCheck.reason ?? undefined,
      };
    case 'mismatch':
      return {
        tone: 'warning',
        label: isReceiverMismatch(slipCheck)
          ? 'Paid to a different PromptPay than your QR'
          : (slipCheck.reason ?? 'Slip needs your review'),
        detail: replaced,
      };
    case 'not_found':
    case 'duplicate':
    case 'needs_host_review':
      return {
        tone: 'warning',
        label: slipCheck.reason ?? 'Slip needs your review',
        detail: replaced,
      };
    case 'unchecked':
      return {
        tone: 'neutral',
        label: 'Not auto-checked: review the slip',
        detail: replaced,
      };
  }
}

export function canReplaceSlip(
  slipCheck: SlipCheckSummary | null | undefined,
  replaced: boolean,
): boolean {
  return (
    !replaced &&
    !isReceiverMismatch(slipCheck) &&
    (slipCheck?.status === 'mismatch' ||
      slipCheck?.status === 'not_found' ||
      slipCheck?.status === 'fraud')
  );
}

export type GuestSlipState =
  | 'none'
  | 'checking'
  | 'host_confirm'
  | 'host_check'
  | 'failed';

// What the Guest panel shows for a pending Booking. A passed check that never turned into a confirm
// (polling ended) is "your host will confirm soon", not an endless "Checking".
export function guestSlipState(
  slipCheck: SlipCheckSummary | null | undefined,
  options: { checking: boolean; queued: boolean },
): GuestSlipState {
  if (options.checking) return 'checking';
  if (!slipCheck) return options.queued ? 'host_confirm' : 'none';
  if (isReceiverMismatch(slipCheck)) return 'host_check';
  return slipCheck.status === 'mismatch' ||
    slipCheck.status === 'not_found' ||
    slipCheck.status === 'fraud'
    ? 'failed'
    : 'host_confirm';
}
