import type { Env, RouteContext } from '../types';
import { apiError, escapeHtml, forbidden, jsonResponse } from '../http';
import { senderFrom, sendEmail } from '../email';
import { log } from '../log';
import { canTrigger, loadCallerIsAdmin } from '../triggerAuth';

export const HOST_VERIFICATION_EVENTS = [
  'host_applied',
  'host_approved',
  'host_rejected',
] as const;

export type HostVerificationEvent = (typeof HOST_VERIFICATION_EVENTS)[number];

interface EmailInput {
  event: HostVerificationEvent;
  studioName: string;
  ownerEmail?: string | null;
  ownerName?: string | null;
  primaryNeighborhood?: string | null;
  teachingCategories?: string[];
  customCategories?: string[];
  rejectionNote?: string | null;
  isResubmission?: boolean;
}

function buildEmail(
  payload: EmailInput,
  env: Pick<Env, 'ADMIN_NOTIFICATION_EMAIL'>,
):
  | {
      to: string;
      subject: string;
      html: string;
      text: string;
    }
  | { error: string }
  | { skipped: true } {
  const studioName = payload.studioName.trim();
  const ownerName = payload.ownerName?.trim() || 'Host';
  const safeStudio = escapeHtml(studioName);
  const safeOwnerName = escapeHtml(ownerName);

  if (payload.event === 'host_applied') {
    const adminEmail =
      env.ADMIN_NOTIFICATION_EMAIL?.trim() || 'admin@goooodstuff.th';

    const neighborhood = payload.primaryNeighborhood?.trim() || 'Bangkok';
    const categories = [
      ...(payload.teachingCategories ?? []),
      ...(payload.customCategories ?? []),
    ].filter(Boolean);
    const categoriesText =
      categories.length > 0 ? categories.join(', ') : 'Not specified';
    const label = payload.isResubmission
      ? 'Updated Host Verification application'
      : 'New Host Verification application';

    return {
      to: adminEmail,
      subject: `[Goooodstuff] ${label}: ${studioName}`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #121318; line-height: 1.6;">
          <h2 style="margin: 0 0 12px;">${escapeHtml(label)}</h2>
          <p style="margin: 0 0 8px;"><strong>Studio:</strong> ${safeStudio}</p>
          <p style="margin: 0 0 8px;"><strong>Host:</strong> ${safeOwnerName}${payload.ownerEmail ? ` (${escapeHtml(payload.ownerEmail)})` : ''}</p>
          <p style="margin: 0 0 8px;"><strong>Primary Neighborhood:</strong> ${escapeHtml(neighborhood)}</p>
          <p style="margin: 0 0 16px;"><strong>Categories:</strong> ${escapeHtml(categoriesText)}</p>
          <p style="margin: 0;">Open the <strong>/admin</strong> Host Verification queue to approve or reject this Studio.</p>
        </div>
      `.trim(),
      text: [
        label,
        `Studio: ${studioName}`,
        `Host: ${ownerName}${payload.ownerEmail ? ` (${payload.ownerEmail})` : ''}`,
        `Primary Neighborhood: ${neighborhood}`,
        `Categories: ${categoriesText}`,
        'Open the /admin Host Verification queue to approve or reject this Studio.',
      ].join('\n'),
    };
  }

  const rejectionNote = payload.rejectionNote?.trim();
  if (payload.event === 'host_rejected' && !rejectionNote) {
    return { error: 'rejectionNote is required for event "host_rejected".' };
  }

  const ownerEmail = payload.ownerEmail?.trim();
  if (!ownerEmail) {
    return { skipped: true };
  }

  if (payload.event === 'host_approved') {
    return {
      to: ownerEmail,
      subject: `Your Studio "${studioName}" is approved on Goooodstuff!`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #121318; line-height: 1.6;">
          <h2 style="margin: 0 0 12px;">You're verified to host on Goooodstuff</h2>
          <p style="margin: 0 0 12px;">Sawasdee ${safeOwnerName},</p>
          <p style="margin: 0 0 12px;"><strong>${safeStudio}</strong> has passed one-time Host Verification.</p>
          <p style="margin: 0;">You can now publish your Listings live on Discover and welcome Guests across Bangkok.</p>
        </div>
      `.trim(),
      text: [
        `Sawasdee ${ownerName},`,
        `${studioName} has passed one-time Host Verification on Goooodstuff.`,
        'You can now publish your Listings live on Discover and welcome Guests across Bangkok.',
      ].join('\n'),
    };
  }

  return {
    to: ownerEmail,
    subject: `Action needed for your Goooodstuff Studio "${studioName}"`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #121318; line-height: 1.6;">
        <h2 style="margin: 0 0 12px;">Update your Studio for Host Verification</h2>
        <p style="margin: 0 0 12px;">Sawasdee ${safeOwnerName},</p>
        <p style="margin: 0 0 12px;">We reviewed <strong>${safeStudio}</strong> and need a few updates before approving Host Verification:</p>
        <blockquote style="margin: 0 0 16px; padding: 12px 16px; background: #fef2f2; border-left: 3px solid #dc2626; border-radius: 8px;">
          ${escapeHtml(rejectionNote!)}
        </blockquote>
        <p style="margin: 0;">Update your Studio details in Host Onboarding and resubmit anytime.</p>
      </div>
    `.trim(),
    text: [
      `Sawasdee ${ownerName},`,
      `We reviewed ${studioName} and need a few updates before approving Host Verification:`,
      `Reason: ${rejectionNote}`,
      'Update your Studio details in Host Onboarding and resubmit anytime.',
    ].join('\n'),
  };
}

export interface NotifyHostVerificationRequest {
  event: HostVerificationEvent;
  studioId: string;
  isResubmission?: boolean;
}

interface StudioRecord {
  id: string;
  owner_id: string;
  name: string;
  primary_neighborhood: string | null;
  teaching_categories: string[] | null;
  custom_categories: string[] | null;
  verification_status: string;
}

const STUDIO_COLUMNS =
  'id, owner_id, name, primary_neighborhood, teaching_categories, custom_categories, verification_status';

export function parseHostVerificationPayload(
  value: unknown,
): NotifyHostVerificationRequest | string {
  const payload = value as Partial<NotifyHostVerificationRequest> | null;
  if (
    !payload ||
    !(HOST_VERIFICATION_EVENTS as readonly string[]).includes(
      payload.event as string,
    )
  ) {
    return 'Invalid event. Expected one of: host_applied, host_approved, host_rejected.';
  }
  if (!payload.studioId || typeof payload.studioId !== 'string') {
    return 'studioId is required.';
  }
  return {
    event: payload.event as HostVerificationEvent,
    studioId: payload.studioId,
    isResubmission: payload.isResubmission === true,
  };
}

// Content comes from the database under the caller's RLS, never from the request body
export async function handleHostVerification(
  payload: NotifyHostVerificationRequest,
  ctx: RouteContext,
) {
  const db = ctx.userClient;
  let input: EmailInput;

  if (payload.event === 'host_applied') {
    const { data: studio } = await db
      .from('studios')
      .select(STUDIO_COLUMNS)
      .eq('id', payload.studioId)
      .eq('owner_id', ctx.userId)
      .maybeSingle<StudioRecord>();
    const isOwner = Boolean(studio);
    if (
      !studio ||
      !canTrigger(payload.event, { isGuest: false, isOwner, isAdmin: false })
    ) {
      return forbidden();
    }

    const { data: owner } = await db
      .from('profiles')
      .select('email, display_name')
      .eq('id', ctx.userId)
      .maybeSingle<{ email: string | null; display_name: string | null }>();

    input = {
      event: payload.event,
      studioName: studio.name,
      ownerEmail: owner?.email,
      ownerName: owner?.display_name,
      primaryNeighborhood: studio.primary_neighborhood,
      teachingCategories: studio.teaching_categories ?? [],
      customCategories: studio.custom_categories ?? [],
      isResubmission: payload.isResubmission === true,
    };
  } else {
    const isAdmin = await loadCallerIsAdmin(db, ctx.userId);
    if (
      !canTrigger(payload.event, { isGuest: false, isOwner: false, isAdmin })
    ) {
      return forbidden();
    }

    const { data: studio } = await db
      .from('studios')
      .select(STUDIO_COLUMNS)
      .eq('id', payload.studioId)
      .maybeSingle<StudioRecord>();
    if (!studio) {
      return apiError('Studio not found', 404);
    }

    const expectedStatus =
      payload.event === 'host_approved' ? 'approved' : 'rejected';
    if (studio.verification_status !== expectedStatus) {
      return apiError(`Studio is not ${expectedStatus}`, 409);
    }

    // Admins can read every profile under RLS, so no service role is needed here
    const [{ data: owner, error: ownerError }, { data: privateFields }] =
      await Promise.all([
        db
          .from('profiles')
          .select('email, display_name')
          .eq('id', studio.owner_id)
          .maybeSingle<{ email: string | null; display_name: string | null }>(),
        db
          .rpc('get_studio_private_fields', { p_studio_ids: [studio.id] })
          .maybeSingle<{ rejection_note: string | null }>(),
      ]);
    if (ownerError) {
      log('error', 'recipient read failed', {
        route: 'host-verification',
        event: payload.event,
        code: ownerError.code,
      });
      return apiError('Could not read the recipient', 500);
    }

    input = {
      event: payload.event,
      studioName: studio.name,
      ownerEmail: owner?.email,
      ownerName: owner?.display_name,
      rejectionNote: privateFields?.rejection_note ?? null,
    };
  }

  const email = buildEmail(input, ctx.env);
  if ('error' in email) {
    return apiError(email.error, 400);
  }
  if ('skipped' in email) {
    log('info', 'notification skipped', {
      route: 'host-verification',
      event: payload.event,
      reason: 'no_recipient_email',
    });
    return jsonResponse({
      sent: false,
      mode: 'skipped',
      event: payload.event,
    });
  }

  const result = await sendEmail({
    apiKey: ctx.env.RESEND_API_KEY?.trim(),
    from: senderFrom(ctx.env),
    email,
    tags: [
      { name: 'flow', value: 'host-verification' },
      { name: 'event', value: payload.event },
    ],
    route: 'host-verification',
    event: payload.event,
    fetch: ctx.fetch,
  });

  if (result.kind === 'dry-run') {
    return jsonResponse({
      sent: false,
      mode: 'dry-run',
      event: payload.event,
    });
  }
  if (result.kind === 'error') {
    return apiError(`Resend API error (${result.status})`, 502);
  }

  const resendData = await result
    .readBody()
    .catch(() => ({}) as { id?: string });

  return jsonResponse({
    sent: true,
    mode: 'resend',
    id: resendData.id ?? null,
    event: payload.event,
  });
}
