import type { SupabaseClient } from '@supabase/supabase-js';
import { getSessionUser } from '../lib/sessionUser';
import {
  STUDIO_PUBLIC_COLUMNS,
  supabase as defaultSupabase,
  type ProfileRow,
  type StudioPublicRow,
  type StudioRow,
  type StudioVerificationStatus,
} from '../lib/supabase';
import type { EmailMessage, EmailTransport } from '../lib/emailTransport';
import { createApiClient, readSuccess } from '../lib/notificationApi';
import type {
  PromptPayQrConfig,
  SubmitStudioVerificationInput,
} from '../types';
import {
  getSafeGoogleMapsUrl,
  isSafeRemotePromptPayUrl,
} from '../utils/studioProfile';
import {
  getVerificationSubmissionRejection,
  validateStudioVerificationInput,
} from '../utils/studioVerification';
import { uploadListingAsset } from './hostListingsService';
import {
  attachStudioPrivateFields,
  attachStudioPrivateFieldsToOne,
} from './studioPrivateFields';
import type { DbClient } from '../lib/supabase';

export type { SubmitStudioVerificationInput };

export type HostVerificationEvent =
  | 'host_applied'
  | 'host_approved'
  | 'host_rejected';

export interface SubmitHostApplicationInput {
  name: string;
  bio?: string;
  primaryNeighborhood: string;
  teachingCategories: string[];
  customCategories?: string[];
  defaultMeetingPoint?: string;
  defaultMeetingNote?: string;
  defaultGoogleMapsUrl?: string | null;
  defaultPromptPayQr?: PromptPayQrConfig | null;
  hostContact?: string | null;
}

export type UpdateStudioProfileInput = SubmitHostApplicationInput;

export interface UpdateStudioProfileResult {
  studio: StudioRow | null;
  error: string | null;
}

export interface StudioOwnerSummary {
  id: string;
  display_name: string;
  email: string | null;
  contact_phone_or_line: string | null;
}

export interface StudioApplication extends StudioRow {
  owner: StudioOwnerSummary;
  draftListingCount: number;
}

export interface StudioServiceOptions {
  client?: DbClient;
  emailTransport?: EmailTransport;
  adminEmail?: string;
}

export interface NotificationDispatchResult {
  sent: boolean;
  mode: 'mock' | 'resend' | 'worker' | 'dry-run' | 'skipped';
  error?: string;
}

export interface SubmitHostApplicationResult {
  studio: StudioRow | null;
  isUpdate: boolean;
  notification: NotificationDispatchResult;
  error: string | null;
}

export interface SubmitStudioVerificationResult {
  studio: StudioRow | null;
  notification: NotificationDispatchResult;
  error: string | null;
}

export interface FetchMyStudioResult {
  studio: StudioRow | null;
  error: string | null;
}

export interface ListStudioApplicationsResult {
  applications: StudioApplication[];
  error: string | null;
}

export interface ModerateStudioResult {
  studio: StudioApplication | null;
  notification: NotificationDispatchResult;
  error: string | null;
}

interface StudioWithOwnerRow extends StudioPublicRow {
  owner: StudioOwnerSummary | StudioOwnerSummary[] | null;
}

interface HostVerificationEmailPayload {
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

const DEFAULT_ADMIN_EMAIL = 'admin@goooodstuff.th';

function getConfiguredAdminEmail(override?: string): string {
  if (override?.trim()) return override.trim();
  const envValue =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_ADMIN_NOTIFICATION_EMAIL as string | undefined)
      : undefined;
  return envValue?.trim() || DEFAULT_ADMIN_EMAIL;
}

function resolveClient(options?: StudioServiceOptions): DbClient | null {
  return options?.client ?? defaultSupabase;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function normalizeOwner(
  rawOwner: StudioOwnerSummary | StudioOwnerSummary[] | null | undefined,
  fallbackOwnerId: string,
): StudioOwnerSummary {
  const candidate = Array.isArray(rawOwner) ? rawOwner[0] : rawOwner;
  if (candidate) {
    return {
      id: candidate.id,
      display_name: candidate.display_name ?? '',
      email: candidate.email ?? null,
      contact_phone_or_line: candidate.contact_phone_or_line ?? null,
    };
  }
  return {
    id: fallbackOwnerId,
    display_name: '',
    email: null,
    contact_phone_or_line: null,
  };
}

function cleanStringList(items?: string[]): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of items) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

export function buildHostVerificationEmail(
  payload: HostVerificationEmailPayload,
): EmailMessage | null {
  const safeStudio = escapeHtml(payload.studioName);
  const safeOwnerName = escapeHtml(payload.ownerName?.trim() || 'Host');

  if (payload.event === 'host_applied') {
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
      tags: [
        { name: 'flow', value: 'host-verification' },
        { name: 'event', value: payload.event },
      ],
    };
  }

  const recipient = payload.ownerEmail?.trim();
  if (!recipient) return null;

  if (payload.event === 'host_approved') {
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
      tags: [
        { name: 'flow', value: 'host-verification' },
        { name: 'event', value: payload.event },
      ],
    };
  }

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
    tags: [
      { name: 'flow', value: 'host-verification' },
      { name: 'event', value: payload.event },
    ],
  };
}

async function dispatchHostVerificationNotification(
  client: DbClient,
  payload: HostVerificationEmailPayload,
  emailTransport?: EmailTransport,
): Promise<NotificationDispatchResult> {
  if (emailTransport) {
    const message = buildHostVerificationEmail(payload);
    if (!message) {
      return { sent: false, mode: 'skipped' };
    }
    try {
      const result = await emailTransport.send(message);
      return { sent: true, mode: result.provider };
    } catch (err) {
      return {
        sent: false,
        mode: 'skipped',
        error: err instanceof Error ? err.message : 'Email transport failed',
      };
    }
  }

  try {
    // The Worker reads the Studio, recipient and note from the database, so only ids go over the wire
    const data = await readSuccess(
      await createApiClient(client).api.notify['host-verification'].$post({
        json: {
          event: payload.event,
          studioId: payload.studioId,
          isResubmission: payload.isResubmission,
        },
      }),
    );

    if (data.sent) {
      return { sent: true, mode: 'worker' };
    }

    return {
      sent: false,
      mode: data.mode === 'dry-run' ? 'dry-run' : 'skipped',
    };
  } catch (err) {
    return {
      sent: false,
      mode: 'dry-run',
      error:
        err instanceof Error ? err.message : 'Notification API unavailable',
    };
  }
}

async function fetchDraftListingCounts(
  client: DbClient,
  studioIds: string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (studioIds.length === 0) return counts;

  try {
    const { data, error } = await client
      .from('listings')
      .select('studio_id')
      .in('studio_id', studioIds)
      .eq('status', 'paused');

    if (error || !Array.isArray(data)) {
      return counts;
    }

    for (const row of data as Array<{ studio_id?: string | null }>) {
      if (typeof row.studio_id === 'string' && row.studio_id) {
        counts.set(row.studio_id, (counts.get(row.studio_id) ?? 0) + 1);
      }
    }
  } catch {
    // Listings table may not be migrated yet in early environments; default to 0.
  }

  return counts;
}

export async function fetchMyStudio(
  options?: StudioServiceOptions,
): Promise<FetchMyStudioResult> {
  const client = resolveClient(options);
  if (!client) {
    return { studio: null, error: 'Supabase is not configured.' };
  }

  const {
    data: { user },
    error: authError,
  } = await getSessionUser(client);

  if (authError) {
    return { studio: null, error: authError.message };
  }
  if (!user) {
    return { studio: null, error: null };
  }

  const { data, error } = await client
    .from('studios')
    .select(STUDIO_PUBLIC_COLUMNS)
    .eq('owner_id', user.id)
    .maybeSingle<StudioPublicRow>();

  if (error) {
    return { studio: null, error: error.message };
  }

  const withPrivate = await attachStudioPrivateFieldsToOne(client, data);
  return { studio: withPrivate.row, error: withPrivate.error };
}

interface StudioWriteFields {
  name: string;
  bio?: string;
  primary_neighborhood: string;
  teaching_categories: string[];
  custom_categories: string[];
  default_meeting_point?: string;
  default_meeting_note?: string;
  default_google_maps_url?: string | null;
  default_promptpay_qr_url?: string | null;
  default_promptpay_account_name?: string | null;
  default_promptpay_id?: string | null;
  host_contact?: string | null;
}

function validateAndNormalizeStudioWriteFields(
  input: UpdateStudioProfileInput,
):
  | { fields: StudioWriteFields; error: null }
  | { fields: null; error: string } {
  const name = input.name.trim();
  if (!name) {
    return { fields: null, error: 'Studio name is required.' };
  }

  const fields: StudioWriteFields = {
    name,
    ...(input.bio !== undefined ? { bio: input.bio.trim() } : {}),
    primary_neighborhood: input.primaryNeighborhood.trim() || 'Ari',
    teaching_categories: cleanStringList(input.teachingCategories),
    custom_categories: cleanStringList(input.customCategories),
  };

  if (input.defaultMeetingPoint !== undefined) {
    fields.default_meeting_point = input.defaultMeetingPoint.trim();
  }
  if (input.defaultMeetingNote !== undefined) {
    fields.default_meeting_note = input.defaultMeetingNote.trim();
  }
  if (input.defaultGoogleMapsUrl !== undefined) {
    const rawMaps = input.defaultGoogleMapsUrl?.trim() ?? '';
    if (!rawMaps) {
      fields.default_google_maps_url = null;
    } else {
      const safeMaps = getSafeGoogleMapsUrl(rawMaps);
      if (!safeMaps) {
        return {
          fields: null,
          error:
            'Enter a valid https:// Google Maps link (e.g. https://maps.app.goo.gl/...).',
        };
      }
      fields.default_google_maps_url = safeMaps;
    }
  }
  if (input.hostContact !== undefined) {
    fields.host_contact = input.hostContact?.trim() || null;
  }

  return { fields, error: null };
}

async function resolveDefaultPromptPayWriteFields(
  promptPayQr: PromptPayQrConfig | null | undefined,
  options?: StudioServiceOptions,
): Promise<{
  fields: Pick<
    StudioWriteFields,
    | 'default_promptpay_qr_url'
    | 'default_promptpay_account_name'
    | 'default_promptpay_id'
  >;
  error: string | null;
}> {
  if (promptPayQr === undefined) {
    return { fields: {}, error: null };
  }

  const rawUrl = promptPayQr?.qrImageUrl?.trim() ?? '';
  if (!rawUrl) {
    return {
      fields: {
        default_promptpay_qr_url: null,
        default_promptpay_account_name: null,
        default_promptpay_id: null,
      },
      error: null,
    };
  }

  let finalUrl = rawUrl;
  if (rawUrl.startsWith('data:')) {
    const upload = await uploadListingAsset(
      'promptpay-qrs',
      rawUrl,
      'promptpay-qr.png',
      options?.client
        ? { client: options.client as unknown as SupabaseClient }
        : undefined,
    );
    if (upload.error || !upload.url) {
      return {
        fields: {},
        error: upload.error ?? 'Failed to upload Static PromptPay QR.',
      };
    }
    finalUrl = upload.url;
  }

  if (!isSafeRemotePromptPayUrl(finalUrl)) {
    return {
      fields: {},
      error: 'PromptPay QR image must be uploaded over HTTPS.',
    };
  }

  return {
    fields: {
      default_promptpay_qr_url: finalUrl,
      default_promptpay_account_name: promptPayQr?.accountName?.trim() || null,
      default_promptpay_id: promptPayQr?.promptPayId?.trim() || null,
    },
    error: null,
  };
}

export async function updateStudioProfile(
  input: UpdateStudioProfileInput,
  options?: StudioServiceOptions,
): Promise<UpdateStudioProfileResult> {
  const client = resolveClient(options);
  if (!client) {
    return { studio: null, error: 'Supabase is not configured.' };
  }

  const validated = validateAndNormalizeStudioWriteFields(input);
  if (validated.error !== null) {
    return { studio: null, error: validated.error };
  }

  const {
    data: { user },
    error: authError,
  } = await getSessionUser(client);

  if (authError || !user) {
    return {
      studio: null,
      error:
        authError?.message || 'Please sign in to update your Studio profile.',
    };
  }

  const qrResolved = await resolveDefaultPromptPayWriteFields(
    input.defaultPromptPayQr,
    options,
  );
  if (qrResolved.error) {
    return { studio: null, error: qrResolved.error };
  }

  const writeFields: StudioWriteFields = {
    ...validated.fields,
    ...qrResolved.fields,
  };

  // verification_status is omitted so approved/pending/rejected status stays intact
  const { data, error } = await client
    .from('studios')
    .update(writeFields)
    .eq('owner_id', user.id)
    .select(STUDIO_PUBLIC_COLUMNS)
    .maybeSingle<StudioPublicRow>();

  if (error) {
    return { studio: null, error: error.message };
  }

  if (!data) {
    return {
      studio: null,
      error: 'Studio not found. Complete Host onboarding first.',
    };
  }

  const withPrivate = await attachStudioPrivateFieldsToOne(client, data);
  return { studio: withPrivate.row, error: withPrivate.error };
}

export async function submitHostApplication(
  input: SubmitHostApplicationInput,
  options?: StudioServiceOptions,
): Promise<SubmitHostApplicationResult> {
  const client = resolveClient(options);
  if (!client) {
    return {
      studio: null,
      isUpdate: false,
      notification: { sent: false, mode: 'skipped' },
      error: 'Supabase is not configured.',
    };
  }

  const validated = validateAndNormalizeStudioWriteFields(input);
  if (validated.error !== null) {
    return {
      studio: null,
      isUpdate: false,
      notification: { sent: false, mode: 'skipped' },
      error: validated.error,
    };
  }

  const {
    data: { user },
    error: authError,
  } = await getSessionUser(client);

  if (authError || !user) {
    return {
      studio: null,
      isUpdate: false,
      notification: { sent: false, mode: 'skipped' },
      error:
        authError?.message || 'Please sign in to save your Studio profile.',
    };
  }

  const qrResolved = await resolveDefaultPromptPayWriteFields(
    input.defaultPromptPayQr,
    options,
  );
  if (qrResolved.error) {
    return {
      studio: null,
      isUpdate: false,
      notification: { sent: false, mode: 'skipped' },
      error: qrResolved.error,
    };
  }

  const writeFields: StudioWriteFields = {
    ...validated.fields,
    ...qrResolved.fields,
  };

  const existingStudioRes = await client
    .from('studios')
    .select('id')
    .eq('owner_id', user.id)
    .maybeSingle<Pick<StudioRow, 'id'>>();

  if (existingStudioRes.error) {
    return {
      studio: null,
      isUpdate: false,
      notification: { sent: false, mode: 'skipped' },
      error: existingStudioRes.error.message,
    };
  }

  const existing = existingStudioRes.data;

  if (existing) {
    const { data, error } = await client
      .from('studios')
      .update(writeFields)
      .eq('owner_id', user.id)
      .select(STUDIO_PUBLIC_COLUMNS)
      .single<StudioPublicRow>();

    if (error) {
      return {
        studio: null,
        isUpdate: true,
        notification: { sent: false, mode: 'skipped' },
        error: error.message,
      };
    }

    const withPrivate = await attachStudioPrivateFieldsToOne(client, data);
    return {
      studio: withPrivate.row,
      isUpdate: true,
      notification: { sent: false, mode: 'skipped' },
      error: withPrivate.error,
    };
  }

  const { data, error } = await client
    .from('studios')
    .insert({
      owner_id: user.id,
      bio: writeFields.bio ?? '',
      ...writeFields,
      verification_status: 'unverified',
    })
    .select(STUDIO_PUBLIC_COLUMNS)
    .single<StudioPublicRow>();

  if (error) {
    return {
      studio: null,
      isUpdate: false,
      notification: { sent: false, mode: 'skipped' },
      error: error.message,
    };
  }

  const withPrivate = await attachStudioPrivateFieldsToOne(client, data);
  return {
    studio: withPrivate.row,
    isUpdate: false,
    notification: { sent: false, mode: 'skipped' },
    error: withPrivate.error,
  };
}

export async function submitStudioVerification(
  input: SubmitStudioVerificationInput,
  options?: StudioServiceOptions,
): Promise<SubmitStudioVerificationResult> {
  const client = resolveClient(options);
  if (!client) {
    return {
      studio: null,
      notification: { sent: false, mode: 'skipped' },
      error: 'Supabase is not configured.',
    };
  }

  const validated = validateStudioVerificationInput(input);
  if (!validated.valid) {
    return {
      studio: null,
      notification: { sent: false, mode: 'skipped' },
      error: validated.error,
    };
  }

  const {
    data: { user },
    error: authError,
  } = await getSessionUser(client);

  if (authError || !user) {
    return {
      studio: null,
      notification: { sent: false, mode: 'skipped' },
      error:
        authError?.message ||
        'Please sign in to submit your Studio for verification.',
    };
  }

  const [existingStudioRes, profileRes] = await Promise.all([
    client
      .from('studios')
      .select(STUDIO_PUBLIC_COLUMNS)
      .eq('owner_id', user.id)
      .maybeSingle<StudioPublicRow>(),
    client
      .from('profiles')
      .select('display_name, email')
      .eq('id', user.id)
      .maybeSingle<Pick<ProfileRow, 'display_name' | 'email'>>(),
  ]);

  if (existingStudioRes.error) {
    return {
      studio: null,
      notification: { sent: false, mode: 'skipped' },
      error: existingStudioRes.error.message,
    };
  }

  const existing = existingStudioRes.data;
  if (!existing) {
    return {
      studio: null,
      notification: { sent: false, mode: 'skipped' },
      error: 'Please set up your Studio before submitting for verification.',
    };
  }

  const statusError = getVerificationSubmissionRejection(
    existing.verification_status,
  );
  if (statusError) {
    return {
      studio: null,
      notification: { sent: false, mode: 'skipped' },
      error: statusError,
    };
  }

  if (validated.contact) {
    const { error: contactError } = await client
      .from('profiles')
      .update({ contact_phone_or_line: validated.contact })
      .eq('id', user.id);

    if (contactError) {
      return {
        studio: null,
        notification: { sent: false, mode: 'skipped' },
        error: contactError.message,
      };
    }
  }

  const { data: savedStudio, error: updateError } = await client
    .from('studios')
    .update({
      verification_link: validated.verificationLink,
      verification_note: validated.verificationNote,
      verification_status: 'pending',
    })
    .eq('id', existing.id)
    .eq('owner_id', user.id)
    .select(STUDIO_PUBLIC_COLUMNS)
    .single<StudioPublicRow>();

  if (updateError || !savedStudio) {
    return {
      studio: null,
      notification: { sent: false, mode: 'skipped' },
      error: updateError?.message || 'Could not submit verification request.',
    };
  }

  const withPrivate = await attachStudioPrivateFieldsToOne(client, savedStudio);

  const ownerEmail = profileRes.data?.email ?? user.email ?? null;
  const ownerName = profileRes.data?.display_name?.trim() || undefined;

  const notification = await dispatchHostVerificationNotification(
    client,
    {
      event: 'host_applied',
      studioId: savedStudio.id,
      studioName: savedStudio.name,
      ownerEmail,
      ownerName,
      adminEmail: getConfiguredAdminEmail(options?.adminEmail),
      primaryNeighborhood: savedStudio.primary_neighborhood,
      teachingCategories: savedStudio.teaching_categories,
      customCategories: savedStudio.custom_categories,
      isResubmission: existing.verification_status === 'rejected',
    },
    options?.emailTransport,
  );

  return {
    studio: withPrivate.row,
    notification,
    error: withPrivate.error,
  };
}

export async function listStudioApplications(
  statusFilter?: StudioVerificationStatus,
  options?: StudioServiceOptions,
): Promise<ListStudioApplicationsResult> {
  const client = resolveClient(options);
  if (!client) {
    return { applications: [], error: 'Supabase is not configured.' };
  }

  const {
    data: { user },
    error: authError,
  } = await getSessionUser(client);

  if (authError || !user) {
    return {
      applications: [],
      error: authError?.message || 'Authentication required.',
    };
  }

  const { data: callerProfile, error: profileError } = await client
    .from('profiles')
    .select('is_admin')
    .eq('id', user.id)
    .maybeSingle<Pick<ProfileRow, 'is_admin'>>();

  if (profileError) {
    return { applications: [], error: profileError.message };
  }
  if (!callerProfile?.is_admin) {
    return {
      applications: [],
      error: 'Forbidden: platform admin access required.',
    };
  }

  let query = client
    .from('studios')
    .select(
      `${STUDIO_PUBLIC_COLUMNS}, owner:profiles!studios_owner_id_fkey(id, display_name, email, contact_phone_or_line)`,
    )
    .order('created_at', { ascending: false });

  if (statusFilter) {
    query = query.eq('verification_status', statusFilter);
  } else {
    query = query.neq('verification_status', 'unverified');
  }

  const { data, error } = await query;

  if (error) {
    return { applications: [], error: error.message };
  }

  const rows = (data ?? []) as StudioWithOwnerRow[];
  const [draftCounts, withPrivate] = await Promise.all([
    fetchDraftListingCounts(
      client,
      rows.map((row) => row.id),
    ),
    attachStudioPrivateFields(client, rows),
  ]);

  if (withPrivate.error) {
    return { applications: [], error: withPrivate.error };
  }

  const applications: StudioApplication[] = withPrivate.rows.map((row) => {
    const { owner: rawOwner, ...studioFields } = row;
    return {
      ...studioFields,
      owner: normalizeOwner(rawOwner, row.owner_id),
      draftListingCount: draftCounts.get(row.id) ?? 0,
    };
  });

  return { applications, error: null };
}

export async function approveStudio(
  studioId: string,
  options?: StudioServiceOptions,
): Promise<ModerateStudioResult> {
  const client = resolveClient(options);
  if (!client) {
    return {
      studio: null,
      notification: { sent: false, mode: 'skipped' },
      error: 'Supabase is not configured.',
    };
  }

  if (!studioId.trim()) {
    return {
      studio: null,
      notification: { sent: false, mode: 'skipped' },
      error: 'Studio ID is required.',
    };
  }

  const { data, error } = await client
    .from('studios')
    .update({
      verification_status: 'approved',
      verified_at: new Date().toISOString(),
      rejection_note: null,
    })
    .eq('id', studioId)
    .select(
      `${STUDIO_PUBLIC_COLUMNS}, owner:profiles!studios_owner_id_fkey(id, display_name, email, contact_phone_or_line)`,
    )
    .maybeSingle<StudioWithOwnerRow>();

  if (error) {
    return {
      studio: null,
      notification: { sent: false, mode: 'skipped' },
      error: error.message,
    };
  }

  if (!data) {
    return {
      studio: null,
      notification: { sent: false, mode: 'skipped' },
      error:
        'Forbidden: only platform admins can approve studios (or studio not found).',
    };
  }

  const [draftCounts, withPrivate] = await Promise.all([
    fetchDraftListingCounts(client, [data.id]),
    attachStudioPrivateFieldsToOne(client, data),
  ]);
  const { owner: rawOwner, ...studioFields } = withPrivate.row;
  const owner = normalizeOwner(rawOwner, data.owner_id);

  const application: StudioApplication = {
    ...studioFields,
    owner,
    draftListingCount: draftCounts.get(data.id) ?? 0,
  };

  const notification = await dispatchHostVerificationNotification(
    client,
    {
      event: 'host_approved',
      studioId: application.id,
      studioName: application.name,
      ownerEmail: owner.email,
      ownerName: owner.display_name,
      adminEmail: getConfiguredAdminEmail(options?.adminEmail),
    },
    options?.emailTransport,
  );

  return {
    studio: application,
    notification,
    error: null,
  };
}

export async function rejectStudio(
  studioId: string,
  rejectionNote: string,
  options?: StudioServiceOptions,
): Promise<ModerateStudioResult> {
  const client = resolveClient(options);
  if (!client) {
    return {
      studio: null,
      notification: { sent: false, mode: 'skipped' },
      error: 'Supabase is not configured.',
    };
  }

  if (!studioId.trim()) {
    return {
      studio: null,
      notification: { sent: false, mode: 'skipped' },
      error: 'Studio ID is required.',
    };
  }

  const cleanNote = rejectionNote.trim();
  if (!cleanNote) {
    return {
      studio: null,
      notification: { sent: false, mode: 'skipped' },
      error: 'A rejection note is required.',
    };
  }

  const { data, error } = await client
    .from('studios')
    .update({
      verification_status: 'rejected',
      rejection_note: cleanNote,
      verified_at: null,
    })
    .eq('id', studioId)
    .select(
      `${STUDIO_PUBLIC_COLUMNS}, owner:profiles!studios_owner_id_fkey(id, display_name, email, contact_phone_or_line)`,
    )
    .maybeSingle<StudioWithOwnerRow>();

  if (error) {
    return {
      studio: null,
      notification: { sent: false, mode: 'skipped' },
      error: error.message,
    };
  }

  if (!data) {
    return {
      studio: null,
      notification: { sent: false, mode: 'skipped' },
      error:
        'Forbidden: only platform admins can reject studios (or studio not found).',
    };
  }

  const [draftCounts, withPrivate] = await Promise.all([
    fetchDraftListingCounts(client, [data.id]),
    attachStudioPrivateFieldsToOne(client, data),
  ]);
  const { owner: rawOwner, ...studioFields } = withPrivate.row;
  const owner = normalizeOwner(rawOwner, data.owner_id);

  const application: StudioApplication = {
    ...studioFields,
    owner,
    draftListingCount: draftCounts.get(data.id) ?? 0,
  };

  const notification = await dispatchHostVerificationNotification(
    client,
    {
      event: 'host_rejected',
      studioId: application.id,
      studioName: application.name,
      ownerEmail: owner.email,
      ownerName: owner.display_name,
      adminEmail: getConfiguredAdminEmail(options?.adminEmail),
      rejectionNote: cleanNote,
    },
    options?.emailTransport,
  );

  return {
    studio: application,
    notification,
    error: null,
  };
}
