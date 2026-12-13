import type { Env, RouteContext } from '../types';
import { escapeHtml, jsonResponse } from '../http';
import { log, resendErrorName } from '../log';
import { canTrigger, loadCallerIsAdmin } from '../triggerAuth';

export type HostVerificationEvent =
  | 'host_applied'
  | 'host_approved'
  | 'host_rejected';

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
  | { error: string } {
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

  const ownerEmail = payload.ownerEmail?.trim();
  if (!ownerEmail) {
    return { error: `ownerEmail is required for event "${payload.event}".` };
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

  const rejectionNote = payload.rejectionNote?.trim();
  if (!rejectionNote) {
    return { error: 'rejectionNote is required for event "host_rejected".' };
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
          ${escapeHtml(rejectionNote)}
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

const VALID_EVENTS: HostVerificationEvent[] = [
  'host_applied',
  'host_approved',
  'host_rejected',
];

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
    !VALID_EVENTS.includes(payload.event as HostVerificationEvent)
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
  const forbidden = () =>
    jsonResponse({ error: 'Not allowed to send this notification' }, 403);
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
      return jsonResponse({ error: 'Studio not found' }, 404);
    }

    const expectedStatus =
      payload.event === 'host_approved' ? 'approved' : 'rejected';
    if (studio.verification_status !== expectedStatus) {
      return jsonResponse({ error: `Studio is not ${expectedStatus}` }, 409);
    }

    // Admins can read every profile under RLS, so no service role is needed here
    const [{ data: owner }, { data: privateFields }] = await Promise.all([
      db
        .from('profiles')
        .select('email, display_name')
        .eq('id', studio.owner_id)
        .maybeSingle<{ email: string | null; display_name: string | null }>(),
      db
        .rpc('get_studio_private_fields', { p_studio_ids: [studio.id] })
        .maybeSingle<{ rejection_note: string | null }>(),
    ]);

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
    return jsonResponse({ error: email.error }, 400);
  }

  const resendApiKey = ctx.env.RESEND_API_KEY?.trim();
  const fromAddress =
    ctx.env.RESEND_FROM_EMAIL?.trim() || 'Goooodstuff <hello@goooodstuff.th>';

  if (!resendApiKey) {
    log('info', 'notification dry run', {
      route: 'host-verification',
      event: payload.event,
    });
    return jsonResponse({
      sent: false,
      mode: 'dry-run',
      event: payload.event,
    });
  }

  const resendResponse = await ctx.fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromAddress,
      to: [email.to],
      subject: email.subject,
      html: email.html,
      text: email.text,
      tags: [
        { name: 'flow', value: 'host-verification' },
        { name: 'event', value: payload.event },
      ],
    }),
  });

  if (!resendResponse.ok) {
    log('error', 'resend error', {
      route: 'host-verification',
      event: payload.event,
      status: resendResponse.status,
      resendError: await resendErrorName(resendResponse),
    });
    return jsonResponse(
      {
        sent: false,
        mode: 'resend',
        error: `Resend API error (${resendResponse.status})`,
      },
      502,
    );
  }

  const resendData = (await resendResponse.json().catch(() => ({}))) as {
    id?: string;
  };

  return jsonResponse({
    sent: true,
    mode: 'resend',
    id: resendData.id ?? null,
    event: payload.event,
  });
}
