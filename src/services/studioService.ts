import { getSessionUser } from '../lib/sessionUser';
import type { Json } from '../lib/database.types';
import {
  getSupabase,
  STUDIO_PUBLIC_COLUMNS,
  type ProfileRow,
  type StudioPublicRow,
  type StudioRow,
  type StudioVerificationStatus,
} from '../lib/supabase';
import type { EmailTransport } from '../lib/emailTransport';
import {
  buildHostVerificationEmail,
  type HostVerificationEmailPayload,
} from '../lib/hostVerificationEmail';
import {
  buildUploadObjectPath,
  getOwnerError,
  resolveClient,
  sanitizeUploadFilename,
} from './serviceHelpers';
import { createApiClient, readSuccess } from '../lib/notificationApi';
import type {
  StudioHostMember,
  SubmitStudioVerificationInput,
} from '../../shared/types';
import {
  getSafeGoogleMapsUrl,
  HOST_BIO_MAX_LENGTH,
  isValidSocialUrl,
  normalizeStudioHosts,
  STUDIO_BIO_MAX_LENGTH,
} from '../utils/studioProfile';
import {
  JPEG_MIME,
  LISTING_PHOTO_RESIZE_ERRORS,
  resizeImageToCanvas,
} from '../utils/imageResize';
import {
  getVerificationSubmissionRejection,
  validateStudioVerificationInput,
} from '../utils/studioVerification';
import {
  attachStudioPrivateFields,
  attachStudioPrivateFieldsToOne,
} from './studioPrivateFields';
import type { DbClient } from '../lib/supabase';
import type { Result } from './typedSupabase';
import { rowsFrom } from './typedSupabase';

export type { SubmitStudioVerificationInput };

export interface SubmitHostApplicationInput {
  name: string;
  bio?: string;
  photoUrl?: string | null;
  primaryNeighborhood: string;
  address?: string;
  lineOfficialAccount?: string | null;
  socialLinks?: string[];
  teachingCategories: string[];
  customCategories?: string[];
  hosts?: StudioHostMember[];
  defaultMeetingPoint?: string;
  defaultMeetingNote?: string;
  defaultGoogleMapsUrl?: string | null;
  hostContact?: string | null;
}

export type UpdateStudioProfileInput = SubmitHostApplicationInput;

export type UpdateStudioProfileResult = Result<{
  studio: StudioRow | null;
}>;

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

export type SubmitHostApplicationResult = Result<{
  studio: StudioRow | null;
  isUpdate: boolean;
  notification: NotificationDispatchResult;
}>;

export type SubmitStudioVerificationResult = Result<{
  studio: StudioRow | null;
  notification: NotificationDispatchResult;
}>;

export type FetchMyStudioResult = Result<{
  studio: StudioRow | null;
}>;

export type ListStudioApplicationsResult = Result<{
  applications: StudioApplication[];
}>;

export type ModerateStudioResult = Result<{
  studio: StudioApplication | null;
  notification: NotificationDispatchResult;
}>;

interface StudioWithOwnerRow extends StudioPublicRow {
  owner: StudioOwnerSummary | StudioOwnerSummary[] | null;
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

    // The count is a hint on the Admin card; a failed read shows 0 instead of blocking the queue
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
  photo_url?: string | null;
  primary_neighborhood: string;
  teaching_categories: string[];
  custom_categories?: string[];
  social_links?: string[];
  hosts?: NonNullable<Json>;
  default_meeting_point?: string;
  default_meeting_note?: string;
  default_google_maps_url?: string | null;
  host_contact?: string | null;
}

const STUDIO_PHOTOS_BUCKET = 'studio-photos';
const STUDIO_PHOTO_MAX_DIMENSION = 800;
const STUDIO_PHOTO_JPEG_QUALITY = 0.85;
const UPLOAD_PHOTO_ERROR = 'Could not upload photo. Please try again.';

function validateAndCleanSocialLinks(
  items: string[],
): { links: string[]; error: null } | { links: null; error: string } {
  const seen = new Set<string>();
  const links: string[] = [];
  for (const raw of items) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (!isValidSocialUrl(trimmed)) {
      return {
        links: null,
        error:
          'Enter a valid website or social link starting with https:// or http://.',
      };
    }
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    links.push(trimmed);
  }
  return { links, error: null };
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

  if (
    input.bio !== undefined &&
    input.bio.trim().length > STUDIO_BIO_MAX_LENGTH
  ) {
    return {
      fields: null,
      error: 'Studio bio must be 300 characters or fewer.',
    };
  }

  const fields: StudioWriteFields = {
    name,
    ...(input.bio !== undefined ? { bio: input.bio.trim() } : {}),
    primary_neighborhood: input.primaryNeighborhood.trim() || 'Bangkok',
    teaching_categories: cleanStringList(input.teachingCategories),
  };

  if (input.photoUrl !== undefined) {
    fields.photo_url = input.photoUrl?.trim() || null;
  }
  if (input.customCategories !== undefined) {
    fields.custom_categories = cleanStringList(input.customCategories);
  }
  if (input.socialLinks !== undefined) {
    const cleanedLinks = validateAndCleanSocialLinks(input.socialLinks);
    if (cleanedLinks.error !== null) {
      return { fields: null, error: cleanedLinks.error };
    }
    fields.social_links = cleanedLinks.links;
  }
  if (input.hosts !== undefined) {
    if (
      input.hosts.some((host) => host.bio.trim().length > HOST_BIO_MAX_LENGTH)
    ) {
      return {
        fields: null,
        error: 'Host bio must be 300 characters or fewer.',
      };
    }
    fields.hosts = normalizeStudioHosts(
      input.hosts,
    ) as unknown as NonNullable<Json>;
  }
  if (input.address !== undefined) {
    fields.default_meeting_point = input.address.trim();
  } else if (input.defaultMeetingPoint !== undefined) {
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
  if (input.lineOfficialAccount !== undefined) {
    fields.host_contact = input.lineOfficialAccount?.trim() || null;
  } else if (input.hostContact !== undefined) {
    fields.host_contact = input.hostContact?.trim() || null;
  }

  return { fields, error: null };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error(UPLOAD_PHOTO_ERROR));
        }
      },
      mimeType,
      quality,
    );
  });
}

export async function uploadStudioPhoto(
  ownerId: string,
  file: File,
  options?: StudioServiceOptions,
): Promise<string> {
  const client = resolveClient(options);

  const ownerError = await getOwnerError(
    client,
    ownerId,
    'Please sign in before uploading files.',
  );
  if (ownerError) {
    throw new Error(ownerError);
  }

  const canvas = await resizeImageToCanvas(file, {
    maxDimension: STUDIO_PHOTO_MAX_DIMENSION,
    smoothOnDownscale: true,
    errors: LISTING_PHOTO_RESIZE_ERRORS,
  });
  const blob = await canvasToBlob(canvas, JPEG_MIME, STUDIO_PHOTO_JPEG_QUALITY);

  const safeName = sanitizeUploadFilename(
    file.name || 'studio-photo.jpg',
    JPEG_MIME,
    {
      defaultStem: 'studio-photo',
      maxStemLength: 48,
      keepRawExtension: false,
    },
  );
  const objectPath = buildUploadObjectPath(ownerId, safeName, 6);

  const { error: uploadError } = await client.storage
    .from(STUDIO_PHOTOS_BUCKET)
    .upload(objectPath, blob, {
      contentType: JPEG_MIME,
      upsert: false,
      cacheControl: '3600',
    });

  if (uploadError) {
    throw new Error(UPLOAD_PHOTO_ERROR);
  }

  const injectedBucket = options?.client?.storage.from(STUDIO_PHOTOS_BUCKET);
  const publicUrlBucket =
    injectedBucket && 'getPublicUrl' in injectedBucket
      ? (injectedBucket as unknown as {
          getPublicUrl(path: string): { data: { publicUrl: string } };
        })
      : (await getSupabase()).storage.from(STUDIO_PHOTOS_BUCKET);

  const { data } = publicUrlBucket.getPublicUrl(objectPath);
  if (!data?.publicUrl) {
    throw new Error(UPLOAD_PHOTO_ERROR);
  }

  return data.publicUrl;
}

export async function updateStudioProfile(
  ownerId: string,
  input: UpdateStudioProfileInput,
  options?: StudioServiceOptions,
): Promise<UpdateStudioProfileResult> {
  const client = resolveClient(options);

  const validated = validateAndNormalizeStudioWriteFields(input);
  if (validated.error !== null) {
    return { studio: null, error: validated.error };
  }

  const ownerError = await getOwnerError(
    client,
    ownerId,
    'Please sign in to update your Studio profile.',
  );
  if (ownerError) {
    return { studio: null, error: ownerError };
  }

  // verification_status is omitted so approved/pending/rejected status stays intact
  const { data, error } = await client
    .from('studios')
    .update(validated.fields)
    .eq('owner_id', ownerId)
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

// Writes only over what the form saw as unset, so a value added or changed elsewhere stays
export async function saveStudioDefaultLocation(
  ownerId: string,
  input: {
    googleMapsUrl: string;
    meetingNote: string;
    loadedGoogleMapsUrl?: string | null;
  },
  options?: StudioServiceOptions,
): Promise<UpdateStudioProfileResult> {
  const client = resolveClient(options);

  const googleMapsUrl = getSafeGoogleMapsUrl(input.googleMapsUrl);
  if (!googleMapsUrl) {
    return { studio: null, error: 'Enter a valid https:// Google Maps link.' };
  }

  const ownerError = await getOwnerError(
    client,
    ownerId,
    'Please sign in to update your Studio profile.',
  );
  if (ownerError) {
    return { studio: null, error: ownerError };
  }

  const meetingNote = input.meetingNote.trim();
  // An old stored value that is not a Maps link counts as unset on the form
  const loaded = input.loadedGoogleMapsUrl;
  const invalidLoaded = loaded && !getSafeGoogleMapsUrl(loaded) ? loaded : null;
  const write = (withNote: boolean) => {
    const query = client
      .from('studios')
      .update({
        default_google_maps_url: googleMapsUrl,
        ...(withNote ? { default_meeting_note: meetingNote } : {}),
      })
      .eq('owner_id', ownerId);
    // A plain eq needs no escaping of the stored text, unlike a value inside or()
    const unset = invalidLoaded
      ? query.eq('default_google_maps_url', invalidLoaded)
      : query.or(
          'default_google_maps_url.is.null,default_google_maps_url.eq.""',
        );
    return (withNote ? unset.eq('default_meeting_note', '') : unset)
      .select(STUDIO_PUBLIC_COLUMNS)
      .maybeSingle<StudioPublicRow>();
  };

  let res = await write(Boolean(meetingNote));
  // No match with a note: the Studio may already have one, so write the link alone
  if (meetingNote && !res.error && !res.data) {
    res = await write(false);
  }

  if (res.error) {
    return { studio: null, error: res.error.message };
  }

  const withPrivate = await attachStudioPrivateFieldsToOne(client, res.data);
  return { studio: withPrivate.row, error: withPrivate.error };
}

export async function submitHostApplication(
  ownerId: string,
  input: SubmitHostApplicationInput,
  options?: StudioServiceOptions,
): Promise<SubmitHostApplicationResult> {
  const client = resolveClient(options);

  const validated = validateAndNormalizeStudioWriteFields(input);
  if (validated.error !== null) {
    return {
      studio: null,
      isUpdate: false,
      notification: { sent: false, mode: 'skipped' },
      error: validated.error,
    };
  }

  const ownerError = await getOwnerError(
    client,
    ownerId,
    'Please sign in to save your Studio profile.',
  );
  if (ownerError) {
    return {
      studio: null,
      isUpdate: false,
      notification: { sent: false, mode: 'skipped' },
      error: ownerError,
    };
  }

  const existingStudioRes = await client
    .from('studios')
    .select('id')
    .eq('owner_id', ownerId)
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
      .update(validated.fields)
      .eq('owner_id', ownerId)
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
      owner_id: ownerId,
      bio: validated.fields.bio ?? '',
      ...validated.fields,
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

function verificationFailure(error: string): SubmitStudioVerificationResult {
  return {
    studio: null,
    notification: { sent: false, mode: 'skipped' },
    error,
  };
}

type OwnerProfile = Pick<ProfileRow, 'display_name' | 'email'>;

type VerifiableStudioResult =
  | { studio: StudioPublicRow; profile: OwnerProfile | null; error: null }
  | { studio: null; profile: null; error: string };

async function loadVerifiableStudio(
  client: DbClient,
  userId: string,
): Promise<VerifiableStudioResult> {
  const [existingStudioRes, profileRes] = await Promise.all([
    client
      .from('studios')
      .select(STUDIO_PUBLIC_COLUMNS)
      .eq('owner_id', userId)
      .maybeSingle<StudioPublicRow>(),
    client
      .from('profiles')
      .select('display_name, email')
      .eq('id', userId)
      .maybeSingle<OwnerProfile>(),
  ]);

  if (existingStudioRes.error) {
    return {
      studio: null,
      profile: null,
      error: existingStudioRes.error.message,
    };
  }

  const existing = existingStudioRes.data;
  if (!existing) {
    return {
      studio: null,
      profile: null,
      error: 'Please set up your Studio before submitting for verification.',
    };
  }

  const statusError = getVerificationSubmissionRejection(
    existing.verification_status,
  );
  if (statusError) {
    return { studio: null, profile: null, error: statusError };
  }

  return { studio: existing, profile: profileRes.data, error: null };
}

type ValidVerificationInput = Extract<
  ReturnType<typeof validateStudioVerificationInput>,
  { valid: true }
>;

type SavedVerificationResult =
  | { studio: StudioPublicRow; error: null }
  | { studio: null; error: string };

async function saveVerificationRequest(
  client: DbClient,
  userId: string,
  studioId: string,
  validated: ValidVerificationInput,
): Promise<SavedVerificationResult> {
  if (validated.contact) {
    const { error: contactError } = await client
      .from('profiles')
      .update({ contact_phone_or_line: validated.contact })
      .eq('id', userId);

    if (contactError) return { studio: null, error: contactError.message };
  }

  const { data: savedStudio, error: updateError } = await client
    .from('studios')
    .update({
      verification_link: validated.verificationLink,
      verification_note: validated.verificationNote,
      verification_status: 'pending',
    })
    .eq('id', studioId)
    .eq('owner_id', userId)
    .select(STUDIO_PUBLIC_COLUMNS)
    .single<StudioPublicRow>();

  if (updateError || !savedStudio) {
    return {
      studio: null,
      error: updateError?.message || 'Could not submit verification request.',
    };
  }
  return { studio: savedStudio, error: null };
}

export async function submitStudioVerification(
  ownerId: string,
  input: SubmitStudioVerificationInput,
  options?: StudioServiceOptions,
): Promise<SubmitStudioVerificationResult> {
  const client = resolveClient(options);

  const validated = validateStudioVerificationInput(input);
  if (!validated.valid) {
    return verificationFailure(validated.error);
  }

  const ownerError = await getOwnerError(
    client,
    ownerId,
    'Please sign in to submit your Studio for verification.',
  );
  if (ownerError) {
    return verificationFailure(ownerError);
  }
  const {
    data: { user },
  } = await getSessionUser(client);

  const loaded = await loadVerifiableStudio(client, ownerId);
  if (loaded.error !== null) {
    return verificationFailure(loaded.error);
  }
  const existing = loaded.studio;

  const saved = await saveVerificationRequest(
    client,
    ownerId,
    existing.id,
    validated,
  );
  if (saved.error !== null) {
    return verificationFailure(saved.error);
  }
  const savedStudio = saved.studio;

  const withPrivate = await attachStudioPrivateFieldsToOne(client, savedStudio);

  const ownerEmail = loaded.profile?.email ?? user?.email ?? null;
  const ownerName = loaded.profile?.display_name?.trim() || undefined;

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

  const rows = rowsFrom<StudioWithOwnerRow>(data);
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
  // A failed private-fields read still returns the saved Studio, shown without them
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
  // A failed private-fields read still returns the saved Studio, shown without them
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
