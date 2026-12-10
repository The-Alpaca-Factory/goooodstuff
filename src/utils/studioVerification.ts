import type {
  StudioVerificationStatus,
  SubmitStudioVerificationInput,
  UserProfile,
} from '../types';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function resolveVerificationContactPrefill(options: {
  isSupabaseConfigured: boolean;
  dbContact?: string | null;
  localContact?: string | null;
}): string {
  if (options.isSupabaseConfigured) {
    return options.dbContact?.trim() || '';
  }

  const cleanLocalContact = options.localContact?.trim() || '';
  if (!cleanLocalContact || EMAIL_PATTERN.test(cleanLocalContact)) {
    return '';
  }
  return cleanLocalContact;
}

export function getSafeExternalHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const host = parsed.hostname.trim();
    if (!host || (!host.includes('.') && host !== 'localhost')) {
      return null;
    }
    return trimmed;
  } catch {
    return null;
  }
}

export function validateVerificationLink(
  raw: string,
): { valid: true; url: string } | { valid: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Studio link is required.' };
  }
  const safeUrl = getSafeExternalHttpUrl(trimmed);
  if (!safeUrl) {
    return {
      valid: false,
      error:
        'Enter a valid http:// or https:// link (for example, Instagram, Facebook, Google Maps, or your website).',
    };
  }
  return { valid: true, url: safeUrl };
}

export function normalizeVerificationNote(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed || null;
}

export function getVerificationSubmissionRejection(
  status?: StudioVerificationStatus | null,
): string | null {
  if (status === 'approved') {
    return 'Your Studio is already verified.';
  }
  if (status === 'pending') {
    return 'Your Studio verification is already pending review.';
  }
  return null;
}

export function validateStudioVerificationInput(
  input: SubmitStudioVerificationInput,
):
  | {
      valid: true;
      verificationLink: string;
      verificationNote: string | null;
      contact: string;
    }
  | { valid: false; error: string } {
  const linkCheck = validateVerificationLink(input.verificationLink);
  if (!linkCheck.valid) {
    return { valid: false, error: linkCheck.error };
  }
  return {
    valid: true,
    verificationLink: linkCheck.url,
    verificationNote: normalizeVerificationNote(input.verificationNote),
    contact: input.contact?.trim() ?? '',
  };
}

export function buildLocalVerificationProfilePatch(
  profile: UserProfile,
  input: SubmitStudioVerificationInput,
):
  | { patch: Partial<UserProfile>; error: null }
  | { patch: null; error: string } {
  const statusError = getVerificationSubmissionRejection(
    profile.studioVerificationStatus,
  );
  if (statusError) {
    return { patch: null, error: statusError };
  }

  const validated = validateStudioVerificationInput(input);
  if (!validated.valid) {
    return { patch: null, error: validated.error };
  }

  const contactPatch = validated.contact ? { contact: validated.contact } : {};

  return {
    patch: {
      ...contactPatch,
      studioVerificationStatus: 'pending',
      studioVerificationLink: validated.verificationLink,
      studioVerificationNote: validated.verificationNote,
      studioRejectionNote: null,
    },
    error: null,
  };
}
