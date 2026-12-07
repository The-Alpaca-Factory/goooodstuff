// T3 (#41): Host Verification Transactional Notification Edge Function (Resend)
// Accepts { event: 'host_applied' | 'host_approved' | 'host_rejected', studioName, ownerEmail, adminEmail, rejectionNote? }
// Falls back cleanly to dry-run mode when RESEND_API_KEY is unset in local/dev environments.

type HostVerificationEvent = 'host_applied' | 'host_approved' | 'host_rejected';

interface NotifyHostVerificationPayload {
  event: HostVerificationEvent;
  studioName: string;
  ownerEmail?: string | null;
  ownerName?: string | null;
  adminEmail?: string | null;
  primaryNeighborhood?: string | null;
  teachingCategories?: string[];
  customCategories?: string[];
  rejectionNote?: string | null;
  isResubmission?: boolean;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
    },
  });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function buildEmail(payload: NotifyHostVerificationPayload):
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
      payload.adminEmail?.trim() ||
      Deno.env.get('ADMIN_NOTIFICATION_EMAIL')?.trim() ||
      'admin@goooodstuff.th';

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

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  let payload: NotifyHostVerificationPayload;
  try {
    payload = (await req.json()) as NotifyHostVerificationPayload;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body' }, 400);
  }

  const validEvents: HostVerificationEvent[] = [
    'host_applied',
    'host_approved',
    'host_rejected',
  ];

  if (!payload || !validEvents.includes(payload.event)) {
    return jsonResponse(
      {
        error:
          'Invalid event. Expected one of: host_applied, host_approved, host_rejected.',
      },
      400,
    );
  }

  if (!payload.studioName || !payload.studioName.trim()) {
    return jsonResponse({ error: 'studioName is required.' }, 400);
  }

  const email = buildEmail(payload);
  if ('error' in email) {
    return jsonResponse({ error: email.error }, 400);
  }

  const resendApiKey = Deno.env.get('RESEND_API_KEY')?.trim();
  const fromAddress =
    Deno.env.get('RESEND_FROM_EMAIL')?.trim() ||
    'Goooodstuff <hello@goooodstuff.th>';

  if (!resendApiKey) {
    console.info('[notify-host-verification][dry-run]', {
      event: payload.event,
      to: email.to,
      subject: email.subject,
    });
    return jsonResponse({
      sent: false,
      mode: 'dry-run',
      event: payload.event,
      to: email.to,
      subject: email.subject,
    });
  }

  const resendResponse = await fetch('https://api.resend.com/emails', {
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
    const errorBody = await resendResponse.text().catch(() => '');
    console.error('[notify-host-verification][resend-error]', {
      status: resendResponse.status,
      body: errorBody,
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
    to: email.to,
    subject: email.subject,
  });
});
