import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  Compass,
  Download,
  LogIn,
  LogOut,
  MessageSquare,
  ShieldCheck,
  Store,
  Ticket,
  User,
  X,
} from 'lucide-react';
import { useBookingsSlice } from '../store/appStore';
import { useAuthSession, useAccount } from '../store/auth';
import { useUnreadNotificationCount } from '../hooks/useNotifications';
import { useSignOut } from '../hooks/useSignOut';
import { formatUnreadBadge } from '../utils/notificationText';
import {
  createNotificationsNavState,
  getNotificationsOriginForPath,
} from '../utils/navigation';
import { isUserSignedIn } from '../utils/authStatus';
import { GooodStuffLogo } from './Brand';
import { useInstall } from '../pwa/useInstall';
import { useInstallAction } from './install/useInstallAction';
import { FeedbackSheet } from './feedback/FeedbackSheet';

interface NavDrawerProps {
  open: boolean;
  onClose: () => void;
}

function CountPill({
  active,
  children,
}: {
  active: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex min-w-6 items-center justify-center rounded-full px-2 py-0.5 text-xs font-bold ${
        active
          ? 'bg-brand text-brand-foreground'
          : 'bg-brand/25 text-brand-foreground'
      }`}
    >
      {children}
    </span>
  );
}

// Own component so the count query runs only while the drawer is open
function UnreadBadge({ active }: { active: boolean }) {
  const { data } = useUnreadNotificationCount();
  const badge = formatUnreadBadge(data ?? 0);
  return badge ? <CountPill active={active}>{badge}</CountPill> : null;
}

export function NavDrawer({ open, onClose }: NavDrawerProps) {
  const { pathname } = useLocation();
  const { signOut, signingOut } = useSignOut();
  const { bookings } = useBookingsSlice();
  const { user } = useAuthSession();
  const { dbProfile } = useAccount();
  const { offer } = useInstall();
  const install = useInstallAction(offer, 'menu');
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const { t } = useTranslation(['menu', 'common']);

  const signedIn = isUserSignedIn({
    hasSupabaseUser: Boolean(user),
  });
  const upcomingCount = signedIn
    ? bookings.filter((b) => b.status === 'upcoming').length
    : 0;
  const isHostActive = pathname === '/host' || pathname.startsWith('/host/');
  const isAdminActive = pathname === '/admin' || pathname.startsWith('/admin/');
  const isAdmin = Boolean(user && dbProfile?.is_admin === true);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const navItems = [
    {
      to: '/discover',
      label: t('discover'),
      icon: Compass,
      badge: null as number | null,
      state: undefined as
        | ReturnType<typeof createNotificationsNavState>
        | undefined,
    },
    {
      to: '/bookings',
      label: t('myBookings'),
      icon: Ticket,
      badge: upcomingCount > 0 ? upcomingCount : null,
      state: undefined,
    },
    ...(signedIn
      ? [
          {
            to: '/notifications',
            label: t('notifications'),
            icon: Bell,
            badge: null,
            state: createNotificationsNavState(
              getNotificationsOriginForPath(pathname),
            ),
          },
        ]
      : []),
    {
      to: '/profile',
      label: t('common:myProfile'),
      icon: User,
      badge: null as number | null,
      state: undefined,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={t('navigation')}
    >
      <div className="relative flex h-full w-full max-w-md overflow-hidden">
        <button
          type="button"
          aria-label={t('closeNavigation')}
          onClick={onClose}
          className="absolute inset-0 bg-ink/45 backdrop-blur-[2px] transition-opacity"
        />

        <aside className="animate-slide-in-left relative z-10 flex h-full w-[78%] max-w-[310px] flex-col justify-between bg-background px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] shadow-2xl">
          <div>
            <div className="flex items-start justify-between">
              <Link
                to="/discover"
                onClick={onClose}
                className="focus:outline-none"
              >
                <GooodStuffLogo color="brand" size="sm" showTagline />
              </Link>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('close')}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-border/70 active:scale-95"
              >
                <X size={20} />
              </button>
            </div>

            <nav className="mt-7 flex flex-col gap-2" aria-label={t('mainNav')}>
              {navItems.map(({ to, label, icon: Icon, badge, state }) => {
                const isActive =
                  pathname === to ||
                  (to === '/discover' &&
                    (pathname.startsWith('/listings/') ||
                      pathname.startsWith('/activity/')));

                return (
                  <Link
                    key={to}
                    to={to}
                    state={state}
                    onClick={onClose}
                    className={`flex items-center justify-between rounded-2xl px-4 py-3.5 text-[15px] font-semibold transition active:scale-[0.98] ${
                      isActive
                        ? 'bg-ink text-ink-foreground'
                        : 'text-foreground hover:bg-secondary'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon size={19} strokeWidth={2} />
                      <span>{label}</span>
                    </span>
                    {to === '/notifications' ? (
                      <UnreadBadge active={isActive} />
                    ) : (
                      badge !== null && (
                        <CountPill active={isActive}>{badge}</CountPill>
                      )
                    )}
                  </Link>
                );
              })}
              <button
                type="button"
                onClick={() => setFeedbackOpen(true)}
                className="flex items-center gap-3 rounded-2xl px-4 py-3.5 text-left text-[15px] font-semibold text-foreground transition hover:bg-secondary active:scale-[0.98]"
              >
                <MessageSquare size={19} strokeWidth={2} />
                <span>{t('feedback')}</span>
              </button>
              {offer && (
                <button
                  type="button"
                  onClick={() => {
                    install.start();
                    if (offer === 'native') onClose();
                  }}
                  className="flex items-center gap-3 rounded-2xl px-4 py-3.5 text-left text-[15px] font-semibold text-foreground transition hover:bg-secondary active:scale-[0.98]"
                >
                  <Download size={19} strokeWidth={2} />
                  <span>{t('installApp')}</span>
                </button>
              )}
            </nav>

            <div className="mt-6 border-t border-border pt-5">
              <p className="px-4 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                {t('forHosts')}
              </p>
              <nav
                className="mt-2.5 flex flex-col gap-1.5"
                aria-label={t('hostStudio')}
              >
                <Link
                  to="/host"
                  onClick={onClose}
                  className={`flex items-center justify-between rounded-2xl px-4 py-3.5 text-[15px] font-semibold transition active:scale-[0.98] ${
                    isHostActive
                      ? 'bg-ink text-ink-foreground'
                      : 'text-foreground hover:bg-secondary'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Store size={19} strokeWidth={2} />
                    <span>{t('hostStudio')}</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        isHostActive
                          ? 'bg-white/15 text-white'
                          : 'bg-secondary text-muted-foreground'
                      }`}
                    >
                      CRM
                    </span>
                  </span>
                </Link>
              </nav>
            </div>

            {isAdmin && (
              <div className="mt-5 border-t border-border pt-5">
                <p className="px-4 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                  {t('platformAdmin')}
                </p>
                <nav
                  className="mt-2.5 flex flex-col gap-1.5"
                  aria-label={t('adminNav')}
                >
                  <Link
                    to="/admin"
                    onClick={onClose}
                    className={`flex items-center justify-between rounded-2xl px-4 py-3.5 text-[15px] font-semibold transition active:scale-[0.98] ${
                      isAdminActive
                        ? 'bg-ink text-ink-foreground'
                        : 'text-foreground hover:bg-secondary'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <ShieldCheck size={19} strokeWidth={2} />
                      <span>{t('adminVerification')}</span>
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        isAdminActive
                          ? 'bg-brand text-brand-foreground'
                          : 'bg-brand/25 text-brand-foreground'
                      }`}
                    >
                      {t('adminBadge')}
                    </span>
                  </Link>
                </nav>
              </div>
            )}
          </div>

          <div className="border-t border-border pt-4">
            {!signedIn && !signingOut ? (
              <Link
                to="/login"
                onClick={onClose}
                className="mb-3.5 inline-flex items-center gap-1.5 rounded-full bg-[var(--brand)] px-3.5 py-1.5 text-xs font-bold text-[var(--brand-foreground)] transition hover:opacity-90 active:scale-95"
              >
                <LogIn size={13} strokeWidth={2.2} aria-hidden="true" />
                <span>{t('common:signInOrCreate')}</span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => void signOut().then(onClose)}
                disabled={signingOut}
                className="mb-3.5 inline-flex items-center gap-1.5 rounded-full bg-secondary/70 px-3 py-1.5 text-xs font-semibold text-muted-foreground transition hover:bg-secondary hover:text-foreground active:scale-95 disabled:pointer-events-none disabled:opacity-60"
              >
                <LogOut size={13} strokeWidth={2.1} aria-hidden="true" />
                <span>
                  {signingOut
                    ? t('common:signingOut')
                    : t('signOutAs', { account: user?.email ?? t('account') })}
                </span>
              </button>
            )}
            <p className="gs-title text-2xl text-foreground">
              Go out. Find out.
            </p>
            <p className="mt-1 text-xs font-medium text-muted-foreground">
              {t('about')}
            </p>
          </div>
        </aside>
        {install.sheet}
        {feedbackOpen && (
          <FeedbackSheet
            onClose={() => {
              setFeedbackOpen(false);
              onClose();
            }}
          />
        )}
      </div>
    </div>
  );
}
