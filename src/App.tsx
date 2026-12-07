import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
} from 'react-router-dom';
import { AuthProvider } from './store/AuthContext';
import { ToastProvider } from './store/ToastContext';
import { AppStoreProvider } from './store/AppStoreContext';
import { MobileShell } from './components/MobileShell';
import { ToastHost } from './components/ToastHost';
import WelcomePage from './pages/WelcomePage';
import OnboardingPage from './pages/OnboardingPage';
import GuestOnboardingPage from './pages/GuestOnboardingPage';
import HostOnboardingPage from './pages/HostOnboardingPage';
import LoginPage from './pages/LoginPage';
import DiscoverPage from './pages/DiscoverPage';
import ListingDetailPage from './pages/ListingDetailPage';
import BookingDatePage from './pages/BookingDatePage';
import BookingReviewPage from './pages/BookingReviewPage';
import BookingPayPage from './pages/BookingPayPage';
import TicketConfirmationPage from './pages/TicketConfirmationPage';
import BookingsPage from './pages/BookingsPage';
import ProfilePage from './pages/ProfilePage';
import HostDashboardPage from './pages/host/HostDashboardPage';
import HostListingFormPage from './pages/host/HostListingFormPage';
import HostGuestsPage from './pages/host/HostGuestsPage';
import AdminVerificationPage from './pages/AdminVerificationPage';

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
            <MobileShell>
              <Routes>
                <Route path="/" element={<WelcomePage />} />
                <Route path="/onboarding" element={<OnboardingPage />} />
                <Route path="/onboarding/explore" element={<GuestOnboardingPage />} />
                <Route path="/onboarding/host" element={<HostOnboardingPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/discover" element={<DiscoverPage />} />
                <Route path="/listings/:slug" element={<ListingDetailPage />} />
                <Route path="/listings/:slug/book" element={<BookingDatePage />} />
                <Route path="/listings/:slug/review" element={<BookingReviewPage />} />
                <Route path="/listings/:slug/pay" element={<BookingPayPage />} />
                <Route path="/activity/:slug" element={<LegacyListingRedirect />} />
                <Route path="/activity/:slug/:sub" element={<LegacyListingRedirect />} />
                <Route path="/booking/:id/ticket" element={<TicketConfirmationPage />} />
                <Route path="/bookings" element={<BookingsPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/host" element={<HostDashboardPage />} />
                <Route path="/host/new" element={<HostListingFormPage />} />
                <Route path="/host/:slug/edit" element={<HostListingFormPage />} />
                <Route path="/host/:slug/guests" element={<HostGuestsPage />} />
                <Route path="/admin" element={<AdminVerificationPage />} />
                <Route path="*" element={<Navigate to="/discover" replace />} />
              </Routes>
              <ToastHost />
            </MobileShell>
          </BrowserRouter>
        </AppStoreProvider>
      </ToastProvider>
    </AuthProvider>
  );
}
