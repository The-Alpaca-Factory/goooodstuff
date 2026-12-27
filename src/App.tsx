import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  matchPath,
  useLocation,
  useParams,
} from 'react-router-dom';
import { AuthProvider } from './store/AuthContext';
import { ToastProvider } from './store/ToastContext';
import { AppStoreProvider } from './store/AppStoreContext';
import { MobileShell } from './components/MobileShell';
import { PageErrorBoundary } from './components/PageErrorBoundary';
import { AnalyticsConsentPrompt } from './components/AnalyticsConsentPrompt';
import { AnalyticsRouteTracker } from './components/AnalyticsRouteTracker';
import { BookingFunnelTracker } from './components/BookingFunnelTracker';
import { ForegroundRefresh } from './components/ForegroundRefresh';
import { LanguageSync } from './components/LanguageSync';
import { lazyPage } from './i18n/lazyPage';
import { ConnectivityEffects } from './components/ConnectivityEffects';
import { OfflineBanner } from './components/OfflineBanner';
import { PushSync } from './components/PushSync';
import { PwaAnalyticsTracker } from './components/PwaAnalyticsTracker';
import { UpdateBanner } from './components/UpdateBanner';
import { ToastHost } from './components/ToastHost';
import { ListingHeroPlaceholder } from './components/listing/ListingHeroImage';
import { readInjectedListingHero } from './services/listingHero';
import LandingPage from './pages/LandingPage';
import DiscoverPage from './pages/DiscoverPage';

const OnboardingPage = lazyPage(() => import('./pages/OnboardingPage'));
const GuestOnboardingPage = lazyPage(
  () => import('./pages/GuestOnboardingPage'),
);
const HostOnboardingPage = lazyPage(() => import('./pages/HostOnboardingPage'));
const LoginPage = lazyPage(() => import('./pages/LoginPage'));
const ListingDetailPage = lazyPage(() => import('./pages/ListingDetailPage'));
const StudioSchedulePage = lazyPage(() => import('./pages/StudioSchedulePage'));
const BookingDatePage = lazyPage(() => import('./pages/BookingDatePage'));
const BookingReviewPage = lazyPage(() => import('./pages/BookingReviewPage'));
const BookingPayPage = lazyPage(() => import('./pages/BookingPayPage'));
const TicketConfirmationPage = lazyPage(
  () => import('./pages/TicketConfirmationPage'),
);
const BookingsPage = lazyPage(() => import('./pages/BookingsPage'));
const NotificationsPage = lazyPage(() => import('./pages/NotificationsPage'));
const ProfilePage = lazyPage(() => import('./pages/ProfilePage'));
const ProfileContactPage = lazyPage(() => import('./pages/ProfileContactPage'));
const ProfileSavedPage = lazyPage(() => import('./pages/ProfileSavedPage'));
const AdminVerificationPage = lazyPage(
  () => import('./pages/AdminVerificationPage'),
);
const HostDashboardPage = lazyPage(
  () => import('./pages/host/HostDashboardPage'),
);
const HostStudioProfilePage = lazyPage(
  () => import('./pages/host/HostStudioProfilePage'),
);
const HostVerifyPage = lazyPage(() => import('./pages/host/HostVerifyPage'));
const HostListingFormPage = lazyPage(
  () => import('./pages/host/HostListingFormPage'),
);
const HostImportNextPage = lazyPage<object>(async () => {
  const page = await import('./pages/host/HostListingFormPage');
  return { default: page.HostImportNextPage };
});
const HostGuestsPage = lazyPage(() => import('./pages/host/HostGuestsPage'));
const NotFoundPage = lazyPage(() => import('./pages/NotFoundPage'));

function PageFallback() {
  const { pathname } = useLocation();
  const { t } = useTranslation();
  const slug = matchPath('/listings/:slug', pathname)?.params.slug;
  const hero = readInjectedListingHero(slug);
  if (hero) return <ListingHeroPlaceholder image={hero} />;
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-1 items-center justify-center text-sm text-muted-foreground"
    >
      {t('loading')}
    </div>
  );
}

function LegacyListingRedirect() {
  const { slug, sub } = useParams<{ slug: string; sub?: string }>();
  const location = useLocation();

  if (!slug) {
    return <Navigate to="/discover" replace />;
  }

  const encodedSlug = encodeURIComponent(slug);
  const targetPath = sub
    ? `/listings/${encodedSlug}/${encodeURIComponent(sub)}`
    : `/listings/${encodedSlug}`;

  return (
    <Navigate
      to={`${targetPath}${location.search}${location.hash}`}
      state={location.state}
      replace
    />
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <AppStoreProvider>
          <BrowserRouter basename={import.meta.env.BASE_URL}>
            <AnalyticsRouteTracker />
            <BookingFunnelTracker />
            <ForegroundRefresh />
            <LanguageSync />
            <ConnectivityEffects />
            <PushSync />
            <PwaAnalyticsTracker />
            <MobileShell>
              <OfflineBanner />
              <UpdateBanner />
              <PageErrorBoundary>
                <Suspense fallback={<PageFallback />}>
                  <Routes>
                    <Route path="/" element={<LandingPage />} />
                    <Route path="/onboarding" element={<OnboardingPage />} />
                    <Route
                      path="/onboarding/explore"
                      element={<GuestOnboardingPage />}
                    />
                    <Route
                      path="/onboarding/host"
                      element={<HostOnboardingPage />}
                    />
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/discover" element={<DiscoverPage />} />
                    <Route
                      path="/studios/:slug"
                      element={<StudioSchedulePage />}
                    />
                    <Route
                      path="/listings/:slug"
                      element={<ListingDetailPage />}
                    />
                    <Route
                      path="/listings/:slug/book"
                      element={<BookingDatePage />}
                    />
                    <Route
                      path="/listings/:slug/review"
                      element={<BookingReviewPage />}
                    />
                    <Route
                      path="/listings/:slug/pay"
                      element={<BookingPayPage />}
                    />
                    <Route
                      path="/activity/:slug"
                      element={<LegacyListingRedirect />}
                    />
                    <Route
                      path="/activity/:slug/:sub"
                      element={<LegacyListingRedirect />}
                    />
                    <Route
                      path="/booking/:id/ticket"
                      element={<TicketConfirmationPage />}
                    />
                    <Route path="/bookings" element={<BookingsPage />} />
                    <Route
                      path="/notifications"
                      element={<NotificationsPage />}
                    />
                    <Route path="/profile" element={<ProfilePage />} />
                    <Route
                      path="/profile/contact"
                      element={<ProfileContactPage />}
                    />
                    <Route
                      path="/profile/saved"
                      element={<ProfileSavedPage />}
                    />
                    <Route path="/host" element={<HostDashboardPage />} />
                    <Route
                      path="/host/studio"
                      element={<HostStudioProfilePage />}
                    />
                    <Route path="/host/verify" element={<HostVerifyPage />} />
                    <Route path="/host/new" element={<HostListingFormPage />} />
                    <Route
                      path="/host/import-next"
                      element={<HostImportNextPage />}
                    />
                    <Route
                      path="/host/:slug/edit"
                      element={<HostListingFormPage />}
                    />
                    <Route
                      path="/host/:slug/guests"
                      element={<HostGuestsPage />}
                    />
                    <Route path="/admin" element={<AdminVerificationPage />} />
                    <Route path="*" element={<NotFoundPage />} />
                  </Routes>
                </Suspense>
              </PageErrorBoundary>
              <AnalyticsConsentPrompt />
              <ToastHost />
            </MobileShell>
          </BrowserRouter>
        </AppStoreProvider>
      </ToastProvider>
    </AuthProvider>
  );
}
