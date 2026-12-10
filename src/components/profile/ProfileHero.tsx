import { Compass, ShieldCheck, Store, User } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getStudioVerificationLabel } from '../../utils/profileDetails';
import type { UserProfile } from '../../types';

interface ProfileHeroProps {
  profile: UserProfile;
  isGuest?: boolean;
  upcomingCount: number;
  savedCount: number;
  completedCount: number;
}

export function ProfileHero({
  profile,
  isGuest = false,
  upcomingCount,
  savedCount,
  completedCount,
}: ProfileHeroProps) {
  const isHost = !isGuest && profile.role === 'host';
  const roleLabel = isGuest ? 'Guest' : isHost ? 'Workshop Host' : 'Explorer';

  return (
    <section className="flex flex-col items-center text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-secondary text-foreground">
        <User size={30} strokeWidth={1.9} />
      </div>
      <h2 className="gs-title mt-4 text-[32px] leading-none text-foreground">
        {isGuest ? 'Guest' : profile.name}
      </h2>
      <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-[11.5px] font-bold text-foreground">
        {isHost ? (
          <Store
            size={12}
            strokeWidth={2.2}
            className="text-positive"
            aria-hidden="true"
          />
        ) : (
          <Compass
            size={12}
            strokeWidth={2.2}
            className="text-positive"
            aria-hidden="true"
          />
        )}
        <span>{roleLabel}</span>
      </div>
      <p className="mt-1.5 text-[13px] font-medium text-muted-foreground">
        {isGuest ? 'Browsing as guest' : profile.tagline}
      </p>
      {!isGuest && (profile.email || profile.contact) && (
        <p className="mt-0.5 text-[12px] font-medium text-muted-foreground/85">
          {profile.contact || profile.email}
        </p>
      )}
      {profile.studioVerificationStatus && (
        <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-[11px] font-bold text-foreground">
          <ShieldCheck
            size={12}
            strokeWidth={2.2}
            className={
              profile.studioVerificationStatus === 'approved'
                ? 'text-positive'
                : 'text-amber-600'
            }
            aria-hidden="true"
          />
          <span>
            {getStudioVerificationLabel(profile.studioVerificationStatus)}
          </span>
        </div>
      )}

      <div className="mt-5 grid w-full grid-cols-3 gap-2.5">
        <Link
          to="/bookings"
          className="rounded-2xl border border-border bg-card px-3 py-3 text-center transition hover:bg-secondary/60"
        >
          <p className="text-[20px] font-bold tabular-nums text-foreground">
            {upcomingCount}
          </p>
          <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Upcoming
          </p>
        </Link>

        <div className="rounded-2xl border border-border bg-card px-3 py-3 text-center">
          <p className="text-[20px] font-bold tabular-nums text-foreground">
            {savedCount}
          </p>
          <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Saved
          </p>
        </div>

        <Link
          to="/bookings"
          className="rounded-2xl border border-border bg-card px-3 py-3 text-center transition hover:bg-secondary/60"
        >
          <p className="text-[20px] font-bold tabular-nums text-foreground">
            {completedCount}
          </p>
          <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Completed
          </p>
        </Link>
      </div>
    </section>
  );
}
