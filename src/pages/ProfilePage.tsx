import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useProfileTranslation } from '../i18n/useProfileTranslation';
import { LogIn, LogOut, Menu } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { FAVORITE_NEIGHBORHOODS } from '../utils/personalization';
import { useSavedListings } from '../hooks/useSavedListings';
import { useAccount, useAuthSession } from '../store/auth';
import { useSignOut } from '../hooks/useSignOut';
import { useBookingTabCounts } from '../hooks/useGuestBookings';
import { LanguageSection } from '../components/profile/LanguageSection';
import { LoadingScreen } from '../components/LoadingScreen';
import { ProfileLoadError } from '../components/profile/ProfileLoadError';
import { requiresUserSignIn } from '../utils/authStatus';
import { readSignedInStoredUserId } from '../lib/staleAuthAnswers';
import { NavDrawer } from '../components/NavDrawer';
import { AddEmailSection } from '../components/profile/AddEmailSection';
import { AnalyticsSection } from '../components/profile/AnalyticsSection';
import { ContactDetailsSection } from '../components/profile/ContactDetailsSection';
import { NotificationsSection } from '../components/profile/NotificationsSection';
import { InterestsSection } from '../components/profile/InterestsSection';
import { NeighborhoodsSection } from '../components/profile/NeighborhoodsSection';
import { ProfileHero } from '../components/profile/ProfileHero';
import { SavedListingsSection } from '../components/profile/SavedListingsSection';
import { SignInMethodsSection } from '../components/profile/SignInMethodsSection';
import {
  getCustomSavedAreas,
  removeCustomCategory,
  toggleInList,
} from '../utils/profileDetails';
import { getReleaseId } from '../pwa/release';
import type { ListingCategory } from '../types';
import { useNeighborhoodLabel } from '../i18n/useLabels';
import { usePageTitle } from '../hooks/usePageTitle';

export default function ProfilePage() {
  const {
    profile,
    analyticsConsent,
    setAnalyticsChoice,
    savedSlugs,
    savedStatus,
    retrySaved,
    toggleSave,
    updateProfile,
    showToast,
  } = useAppStore();

  const { authLoading, user, offlineUserId } = useAuthSession();
  const { profileStatus, retryProfile } = useAccount();
  const { signOut, signingOut } = useSignOut();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { t } = useProfileTranslation();
  usePageTitle(t('common:myProfile'));
  const areaName = useNeighborhoodLabel();

  // Before the first session read, only the saved session tells whose the stored profile is
  const foreignProfile =
    Boolean(profile.id) &&
    profile.id !== (user?.id ?? readSignedInStoredUserId());

  // The store keeps the placeholder profile until its hydration effect has run for this User
  const showLoading =
    foreignProfile ||
    profileStatus === 'loading' ||
    (profileStatus === 'ready' && Boolean(user) && profile.id !== user?.id);

  const requiresSignIn = requiresUserSignIn({
    authLoading,
    hasSupabaseUser: Boolean(user),
  });

  const bookingCounts = useBookingTabCounts();

  const saved = useSavedListings(savedSlugs, savedStatus, retrySaved);

  const handleToggleInterest = (category: ListingCategory) => {
    const { exists, next } = toggleInList(profile.interests, category);

    updateProfile({ interests: next });
    const name = t(`common:category.${category}`);
    showToast(t(`interests.${exists ? 'removed' : 'added'}`, { name }));
  };

  const handleToggleArea = (area: string) => {
    const { exists, next } = toggleInList(profile.savedAreas, area);

    updateProfile({ savedAreas: next });
    const name = areaName(area);
    showToast(t(`areas.${exists ? 'removed' : 'added'}`, { name }));
  };

  const handleRemoveCustomCategory = (label: string) => {
    updateProfile({
      customCategories: removeCustomCategory(profile.customCategories, label),
    });
    showToast(t('interests.removed', { name: label }));
  };

  const customSavedAreas = useMemo(
    () => getCustomSavedAreas(profile.savedAreas, FAVORITE_NEIGHBORHOODS),
    [profile.savedAreas],
  );

  // An offline User can sign out too: the next person on this phone must not see the Tickets
  const hasSession = Boolean(user || offlineUserId);

  // From the session, not the profile: a User whose profile does not load can still sign out
  const signOutButton = (hasSession || signingOut) && (
    <button
      type="button"
      onClick={() => void signOut()}
      disabled={signingOut}
      className="flex w-full items-center justify-center gap-2 rounded-2xl border border-border bg-secondary/50 px-4 py-3.5 text-[13px] font-semibold text-foreground transition hover:bg-secondary active:scale-[0.99] disabled:pointer-events-none disabled:opacity-60"
    >
      <LogOut size={15} strokeWidth={2.1} aria-hidden="true" />
      <span>{signingOut ? t('signingOut') : t('signOutButton')}</span>
    </button>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="relative flex shrink-0 items-center justify-center px-5 pb-3 pt-5">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label={t('common:openMenu')}
          className="absolute left-5 flex h-10 w-10 items-center justify-center rounded-full text-foreground transition hover:bg-secondary active:scale-95"
        >
          <Menu size={21} />
        </button>
        <h1 className="gs-title text-[26px] text-foreground">
          {t('common:myProfile')}
        </h1>
      </header>

      {showLoading || profileStatus === 'failed' ? (
        <>
          {showLoading ? (
            <LoadingScreen message={t('loading')} />
          ) : (
            <ProfileLoadError onRetry={retryProfile} />
          )}
          {signOutButton && (
            <div className="shrink-0 px-5 pb-10">{signOutButton}</div>
          )}
        </>
      ) : (
        <div className="flex-1 space-y-6 overflow-y-auto px-5 pb-10 pt-3">
          <ProfileHero
            profile={profile}
            isGuest={requiresSignIn}
            upcomingCount={
              requiresSignIn ? 0 : (bookingCounts?.upcoming ?? null)
            }
            savedCount={
              saved.loading || saved.failed ? null : saved.listings.length
            }
            completedCount={
              requiresSignIn ? 0 : (bookingCounts?.completed ?? null)
            }
          />

          <LanguageSection />

          <AddEmailSection showToast={showToast} />

          <ContactDetailsSection
            profile={profile}
            requiresSignIn={requiresSignIn}
            updateProfile={updateProfile}
            showToast={showToast}
          />

          <SignInMethodsSection showToast={showToast} />

          <InterestsSection
            profile={profile}
            onToggleInterest={handleToggleInterest}
            onRemoveCustomCategory={handleRemoveCustomCategory}
          />

          <NeighborhoodsSection
            profile={profile}
            customSavedAreas={customSavedAreas}
            onToggleArea={handleToggleArea}
          />

          <SavedListingsSection
            savedListings={saved.listings}
            loading={saved.loading}
            failed={saved.failed}
            onRetry={saved.retry}
            onRemove={(slug) => {
              toggleSave(slug);
              showToast(t('saved.removedToast'));
            }}
          />

          <NotificationsSection />

          <AnalyticsSection
            consent={analyticsConsent}
            onChange={setAnalyticsChoice}
          />

          <section className="border-t border-border pt-5">
            {requiresSignIn && !offlineUserId && !signingOut ? (
              <Link
                to="/login?redirect=%2Fprofile"
                state={{ from: '/profile' }}
                className="gs-btn w-full bg-[var(--brand)] text-[var(--brand-foreground)] shadow-sm hover:opacity-95"
              >
                <LogIn size={15} strokeWidth={2.2} aria-hidden="true" />
                <span>{t('common:signInOrCreate')}</span>
              </Link>
            ) : (
              signOutButton
            )}
          </section>

          <p className="text-center text-[11px] text-muted-foreground">
            {t('version')}{' '}
            <span data-testid="release-id">{getReleaseId()}</span>
          </p>
        </div>
      )}

      <NavDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </div>
  );
}
