import { useProfileTranslation } from '../../i18n/useProfileTranslation';
import {
  ChevronRight,
  Mail,
  MessageCircle,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { extractContactFormValues } from '../../utils/profileDetails';
import type { UserProfile } from '../../../shared/types';

interface ProfileHeroProps {
  profile: UserProfile;
  isGuest?: boolean;
  // null: not loaded, so a dash shows
  upcomingCount: number | null;
  savedCount: number | null;
  completedCount: number | null;
}

type ContactKind = 'phone' | 'line' | 'email';

interface ContactEntry {
  key: string;
  kind: ContactKind;
  value: string;
}

function classifyContact(
  value: string,
  source: 'phone' | 'contact' | 'email',
): ContactKind {
  if (source === 'email') return 'email';
  if (value.includes('@') && value.includes('.') && !value.startsWith('@')) {
    return 'email';
  }
  if (source === 'phone' || /^[+\d]/.test(value)) return 'phone';
  return 'line';
}

function buildContactEntries(profile: UserProfile): ContactEntry[] {
  const { phone, lineId, email } = extractContactFormValues(profile);
  const candidates: Array<{
    value: string;
    source: 'phone' | 'contact' | 'email';
  }> = [];

  if (phone) candidates.push({ value: phone, source: 'phone' });
  if (lineId) candidates.push({ value: lineId, source: 'contact' });
  if (email) candidates.push({ value: email, source: 'email' });

  // A User can type their email as the contact, so one address must not show twice
  const seen = new Map<string, ContactEntry>();
  for (const { value, source } of candidates) {
    const key = value.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, { key, kind: classifyContact(value, source), value });
    }
  }
  return [...seen.values()];
}

export function ProfileHero({
  profile,
  isGuest = false,
  upcomingCount,
  savedCount,
  completedCount,
}: ProfileHeroProps) {
  const { t } = useProfileTranslation();
  const displayName = isGuest ? t('hero.signedOutName') : profile.name;
  const initial = !isGuest ? displayName.trim().charAt(0).toUpperCase() : '';
  const contactEntries = isGuest ? [] : buildContactEntries(profile);

  return (
    <section className="space-y-3 rounded-3xl border border-border bg-card p-4">
      <div className="flex items-center gap-3.5">
        <div className="flex size-16 shrink-0 items-center justify-center rounded-full border-[2.5px] border-brand bg-ink font-display text-[30px] leading-8 text-ink-foreground">
          {initial ? (
            <span aria-hidden="true">{initial}</span>
          ) : (
            <User size={26} strokeWidth={1.9} aria-hidden="true" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <h2 className="gs-title truncate text-[30px] leading-8 tracking-[-0.01em] text-foreground">
            {displayName}
          </h2>
          {isGuest && (
            <p className="mt-1 text-[12px] font-medium text-muted-foreground">
              {t('hero.browsingAsGuest')}
            </p>
          )}
          {!isGuest && profile.studioVerificationStatus && (
            <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-bold text-foreground">
              <ShieldCheck
                size={12}
                strokeWidth={2.2}
                className={
                  profile.studioVerificationStatus === 'approved'
                    ? 'text-success'
                    : 'text-star'
                }
                aria-hidden="true"
              />
              <span>
                {t(`verification.${profile.studioVerificationStatus}`)}
              </span>
            </div>
          )}
        </div>

        {!isGuest && (
          <Link
            to="/profile/contact"
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-border bg-background py-2 pl-3 pr-2.5 text-[12px] font-bold leading-4 text-foreground transition hover:bg-secondary active:scale-95"
          >
            <span>{t('hero.edit')}</span>
            <ChevronRight size={13} strokeWidth={2.2} aria-hidden="true" />
          </Link>
        )}
      </div>

      {contactEntries.length > 0 && (
        <div className="space-y-2 rounded-[14px] bg-secondary p-3">
          {contactEntries.map((entry) => (
            <div
              key={entry.key}
              className="flex items-center gap-2 text-[13px] font-medium leading-[18px] text-foreground"
            >
              {entry.kind === 'phone' ? (
                <Phone
                  size={14}
                  strokeWidth={2}
                  className="shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              ) : entry.kind === 'line' ? (
                <MessageCircle
                  size={14}
                  strokeWidth={2}
                  className="shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              ) : (
                <Mail
                  size={14}
                  strokeWidth={2}
                  className="shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              )}
              {entry.kind === 'line' && (
                <span className="shrink-0 text-foreground">
                  {t('hero.linePrefix')} ·
                </span>
              )}
              <p className="min-w-0 break-all">{entry.value}</p>
            </div>
          ))}
        </div>
      )}

      <div className="flex w-full items-center rounded-[20px] border border-border bg-card px-2 py-3">
        <Link
          to="/bookings"
          className="flex min-w-0 flex-1 flex-col items-center gap-0.5 transition hover:opacity-80"
        >
          <p className="text-[20px] font-bold leading-[26px] tabular-nums text-foreground">
            {upcomingCount ?? '–'}
          </p>
          <p className="text-[11px] font-semibold uppercase leading-[14px] tracking-[0.05em] text-muted-foreground">
            {t('hero.upcoming')}
          </p>
        </Link>

        <div className="h-8 w-px shrink-0 bg-border" aria-hidden="true" />

        <Link
          to="/profile/saved"
          className="flex min-w-0 flex-1 flex-col items-center gap-0.5 transition hover:opacity-80"
        >
          <p className="text-[20px] font-bold leading-[26px] tabular-nums text-foreground">
            {savedCount ?? '–'}
          </p>
          <p className="text-[11px] font-semibold uppercase leading-[14px] tracking-[0.05em] text-success-foreground">
            {t('hero.saved')}
          </p>
        </Link>

        <div className="h-8 w-px shrink-0 bg-border" aria-hidden="true" />

        <Link
          to="/bookings"
          className="flex min-w-0 flex-1 flex-col items-center gap-0.5 transition hover:opacity-80"
        >
          <p className="text-[20px] font-bold leading-[26px] tabular-nums text-foreground">
            {completedCount ?? '–'}
          </p>
          <p className="text-[11px] font-semibold uppercase leading-[14px] tracking-[0.05em] text-muted-foreground">
            {t('hero.completed')}
          </p>
        </Link>
      </div>
    </section>
  );
}
