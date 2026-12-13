import type { EmailMessage } from './emailTransport';

export type HostVerificationEvent =
  | 'host_applied'
  | 'host_approved'
  | 'host_rejected';

export interface HostVerificationEmailPayload {
  event: HostVerificationEvent;
  studioId: string;
  studioName: string;
  ownerEmail: string | null;
  ownerName?: string;
  adminEmail: string;
  primaryNeighborhood?: string;
  teachingCategories?: string[];
  customCategories?: string[];
  rejectionNote?: string;
  isResubmission?: boolean;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function hostVerificationTags(event: HostVerificationEvent) {
  return [
    { name: 'flow', value: 'host-verification' },
    { name: 'event', value: event },
  ];
}

function buildHostAppliedEmail(
  payload: HostVerificationEmailPayload,
): EmailMessage | null {
  const safeStudio = escapeHtml(payload.studioName);
  const safeOwnerName = escapeHtml(payload.ownerName?.trim() || 'Host');
  const recipient = payload.adminEmail.trim();
  if (!recipient) return null;

  const categoryLabels = [
    ...(payload.teachingCategories ?? []),
    ...(payload.customCategories ?? []),
  ];
  const categoriesText =
    categoryLabels.length > 0 ? categoryLabels.join(', ') : 'Not specified';
  const neighborhood = payload.primaryNeighborhood?.trim() || 'Bangkok';
  const actionLabel = payload.isResubmission
    ? 'Updated Host Verification application'
    : 'New Host Verification application';

  return {
    to: recipient,
    subject: `[Goooodstuff] ${actionLabel}: ${payload.studioName}`,
    html: [
      `<p><strong>${escapeHtml(actionLabel)}</strong></p>`,
      `<p><strong>Studio:</strong> ${safeStudio}</p>`,
      `<p><strong>Host:</strong> ${safeOwnerName}${payload.ownerEmail ? ` (${escapeHtml(payload.ownerEmail)})` : ''}</p>`,
      `<p><strong>Neighborhood:</strong> ${escapeHtml(neighborhood)}</p>`,
      `<p><strong>Categories:</strong> ${escapeHtml(categoriesText)}</p>`,
      `<p>Review this Studio in the <strong>/admin</strong> Host Verification queue.</p>`,
    ].join('\n'),
    text: [
      `${actionLabel}`,
      `Studio: ${payload.studioName}`,
      `Host: ${payload.ownerName?.trim() || 'Host'}${payload.ownerEmail ? ` (${payload.ownerEmail})` : ''}`,
      `Neighborhood: ${neighborhood}`,
      `Categories: ${categoriesText}`,
      `Review this Studio in the /admin Host Verification queue.`,
    ].join('\n'),
    tags: hostVerificationTags(payload.event),
  };
}

function buildHostApprovedEmail(
  payload: HostVerificationEmailPayload,
  recipient: string,
): EmailMessage {
  const safeStudio = escapeHtml(payload.studioName);
  const safeOwnerName = escapeHtml(payload.ownerName?.trim() || 'Host');

  return {
    to: recipient,
    subject: `Your Studio "${payload.studioName}" is approved on Goooodstuff!`,
    html: [
      `<p>Sawasdee ${safeOwnerName},</p>`,
      `<p>Great news — <strong>${safeStudio}</strong> has passed one-time Host Verification on Goooodstuff.</p>`,
      `<p>Your draft Listings are now ready to publish live on Discover.</p>`,
    ].join('\n'),
    text: [
      `Sawasdee ${payload.ownerName?.trim() || 'Host'},`,
      `Great news — ${payload.studioName} has passed one-time Host Verification on Goooodstuff.`,
      `Your draft Listings are now ready to publish live on Discover.`,
    ].join('\n'),
    tags: hostVerificationTags(payload.event),
  };
}

function buildHostRejectedEmail(
  payload: HostVerificationEmailPayload,
  recipient: string,
): EmailMessage {
  const safeStudio = escapeHtml(payload.studioName);
  const safeOwnerName = escapeHtml(payload.ownerName?.trim() || 'Host');
  const note =
    payload.rejectionNote?.trim() ||
    'Please update your Studio details and resubmit.';

  return {
    to: recipient,
    subject: `Action needed for your Goooodstuff Studio "${payload.studioName}"`,
    html: [
      `<p>Sawasdee ${safeOwnerName},</p>`,
      `<p>We reviewed <strong>${safeStudio}</strong> and need a few updates before approving Host Verification:</p>`,
      `<blockquote>${escapeHtml(note)}</blockquote>`,
      `<p>You can update your Studio details in Host Onboarding and resubmit anytime.</p>`,
    ].join('\n'),
    text: [
      `Sawasdee ${payload.ownerName?.trim() || 'Host'},`,
      `We reviewed ${payload.studioName} and need a few updates before approving Host Verification:`,
      `Reason: ${note}`,
      `You can update your Studio details in Host Onboarding and resubmit anytime.`,
    ].join('\n'),
    tags: hostVerificationTags(payload.event),
  };
}

export function buildHostVerificationEmail(
  payload: HostVerificationEmailPayload,
): EmailMessage | null {
  if (payload.event === 'host_applied') return buildHostAppliedEmail(payload);

  const recipient = payload.ownerEmail?.trim();
  if (!recipient) return null;

  return payload.event === 'host_approved'
    ? buildHostApprovedEmail(payload, recipient)
    : buildHostRejectedEmail(payload, recipient);
}
