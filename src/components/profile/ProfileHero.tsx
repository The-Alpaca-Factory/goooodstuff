import { useProfileTranslation } from '../../i18n/useProfileTranslation';
import { Compass, ShieldCheck, Store, User } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { UserProfile } from '../../../shared/types';

interface ProfileHeroProps {
  profile: UserProfile;
  isGuest?: boolean;
  // null: not loaded, so a dash shows
  upcomingCount: number | null;
  savedCount: number | null;
  completedCount: number | null;
}

export function ProfileHero({
  profile,
  isGuest = false,
  upcomingCount,
  savedCount,
  completedCount,
}: ProfileHeroProps) {
  const { t } = useProfileTranslation();
  const isHost = !isGuest && profile.role === 'host';
  // A User can type their email as the contact, so one address must not show twice
  const contactLines = [
    ...new Map(
      [profile.contact, profile.email].flatMap((value) => {
        const line = value?.trim();
        return line ? [[line.toLowerCase(), line] as const] : [];
      }),
    ),
  ];
  const roleLabel = t(
    isGuest ? 'hero.roleGuest' : isHost ? 'hero.roleHost' : 'hero.roleExplorer',
  );
  // The stored tagline is English text the app builds itself, so it is rebuilt in the current language.
  const tagline = profile.studioName
    ? t('hero.taglineStudio', { studio: profile.studioName })
    : t(isHost ? 'hero.taglineHost' : 'hero.taglineExplorer');

  return (
    <section className="flex flex-col items-center text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-secondary text-foreground">
        <User size={30} strokeWidth={1.9} />
      </div>
      <h2 className="gs-title mt-4 text-[32px] leading-none text-foreground">
        {isGuest ? t('hero.signedOutName') : profile.name}
      </h2>
      <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-[11.5px] font-bold text-foreground">
        {isHost ? (
          <Store
            size={12}
            strokeWidth={2.2}
            className="text-success"
            aria-hidden="true"
          />
        ) : (
          <Compass
            size={12}
            strokeWidth={2.2}
            className="text-success"
            aria-hidden="true"
          />
        )}
        <span>{roleLabel}</span>
      </div>
      <p className="mt-1.5 text-[13px] font-medium text-muted-foreground">
        {isGuest ? t('hero.browsingAsGuest') : tagline}
      </p>
      {!isGuest &&
        contactLines.map(([key, line]) => (
          <p
            key={key}
            className="mt-0.5 break-all text-[12px] font-medium text-muted-foreground"
          >
            {line}
          </p>
        ))}
      {profile.studioVerificationStatus && (
        <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-[11px] font-bold text-foreground">
          <ShieldCheck
            size={12}
            strokeWidth={2.2}
            className={
              profile.studioVerificationStatus === 'approved'
                ? 'text-success'
                : 'text-amber-600'
            }
            aria-hidden="true"
          />
          <span>{t(`verification.${profile.studioVerificationStatus}`)}</span>
        </div>
      )}

      <div className="mt-5 grid w-full grid-cols-3 gap-2.5">
        <Link
          to="/bookings"
          className="rounded-2xl border border-border bg-card px-3 py-3 text-center transition hover:bg-secondary/60"
        >
          <p className="text-[20px] font-bold tabular-nums text-foreground">
            {upcomingCount ?? '–'}
          </p>
          <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t('hero.upcoming')}
          </p>
        </Link>

        <div className="rounded-2xl border border-border bg-card px-3 py-3 text-center">
          <p className="text-[20px] font-bold tabular-nums text-foreground">
            {savedCount ?? '–'}
          </p>
          <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t('hero.saved')}
          </p>
        </div>

        <Link
          to="/bookings"
          className="rounded-2xl border border-border bg-card px-3 py-3 text-center transition hover:bg-secondary/60"
        >
          <p className="text-[20px] font-bold tabular-nums text-foreground">
            {completedCount ?? '–'}
          </p>
          <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t('hero.completed')}
          </p>
        </Link>
      </div>
    </section>
  );
}
