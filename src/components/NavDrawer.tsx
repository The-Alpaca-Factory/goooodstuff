import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  Compass,
  Download,
  LogIn,
  MessageSquare,
  ShieldCheck,
  Store,
  Ticket,
  User,
  X,
} from 'lucide-react';
import { useAuthSession, useAccount } from '../store/auth';
import { useUnreadNotificationCount } from '../hooks/useNotifications';
import { useBookingTabCounts } from '../hooks/useGuestBookings';
import { formatUnreadBadge } from '../utils/unreadBadge';
import {
  createNotificationsNavState,
  getNotificationsOriginForPath,
} from '../../shared/utils/navigation';
import { isUserSignedIn } from '../utils/authStatus';
import { GooodStuffLogo } from './Brand';
import { useInstall } from '../pwa/useInstall';
import { useUserChangeKey } from '../hooks/useUserChangeKey';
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

function UpcomingBadge({ active }: { active: boolean }) {
  const upcoming = useBookingTabCounts()?.upcoming;
  return upcoming ? <CountPill active={active}>{upcoming}</CountPill> : null;
}

export function NavDrawer({ open, onClose }: NavDrawerProps) {
  const { pathname } = useLocation();
  const { user } = useAuthSession();
  const { dbProfile } = useAccount();
  const { offer } = useInstall();
  const install = useInstallAction(offer, 'menu');
  const userKey = useUserChangeKey();
  // Holds the key it opened under, so another User or a sign-out closes the sheet and drops its text
  const [feedbackKey, setFeedbackKey] = useState<number | null>(null);
  const feedbackOpen = feedbackKey === userKey;
  const { t } = useTranslation(['menu', 'common']);

  const signedIn = isUserSignedIn({
    hasSupabaseUser: Boolean(user),
  });
  const isHostActive = pathname === '/host' || pathname.startsWith('/host/');
  const isAdminActive = pathname === '/admin' || pathname.startsWith('/admin/');
  const isAdmin = Boolean(user && dbProfile?.is_admin === true);

  const panelRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const sheetOpen = feedbackOpen || Boolean(install.sheet);

  // Callers pass onClose inline, and a new one must not restart the feedback sheet's focus effect
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  // Links close with onClose alone, so focus does not go back to the old page
  const dismiss = useCallback(() => {
    openerRef.current?.focus();
    onCloseRef.current();
  }, []);
  const closeFeedback = useCallback(() => {
    setFeedbackKey(null);
    dismiss();
  }, [dismiss]);

  useEffect(() => {
    if (!open) return;
    const active = document.activeElement as HTMLElement | null;
    // StrictMode runs this twice, and the second run finds focus already in the panel
    if (!panelRef.current?.contains(active)) openerRef.current = active;
    closeButtonRef.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open || sheetOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss();
      if (e.key !== 'Tab' || e.ctrlKey || e.metaKey) return;
      const items = [
        ...(panelRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled])',
        ) ?? []),
      ];
      if (items.length === 0) return;
      // Every Tab is moved by hand: Safari skips links, so it never reaches the last one
      e.preventDefault();
      const index = items.indexOf(document.activeElement as HTMLElement);
      const next =
        index === -1 && e.shiftKey ? -1 : index + (e.shiftKey ? -1 : 1);
      items.at(next % items.length)?.focus();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, sheetOpen, dismiss]);

  if (!open) return null;

  const navItems = [
    {
      to: '/discover',
      label: t('discover'),
      icon: Compass,
      state: undefined as
        | ReturnType<typeof createNotificationsNavState>
        | undefined,
    },
    {
      to: '/bookings',
      label: t('myBookings'),
      icon: Ticket,
      state: undefined,
    },
    ...(signedIn
      ? [
          {
            to: '/notifications',
            label: t('notifications'),
            icon: Bell,
            state: createNotificationsNavState(
              getNotificationsOriginForPath(pathname),
            ),
          },
        ]
      : []),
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
          tabIndex={-1}
          aria-label={t('closeNavigation')}
          onClick={dismiss}
          className="absolute inset-0 bg-ink/45 backdrop-blur-[2px] transition-opacity"
        />

        <aside
          ref={panelRef}
          className="animate-slide-in-left relative z-10 flex h-full w-[78%] max-w-[310px] flex-col justify-between gap-5 overflow-y-auto bg-background px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] shadow-2xl"
        >
          {/* The rows scroll so My Profile stays in view; min-h lets the whole drawer scroll on a very short screen */}
          <div className="-mx-6 min-h-40 flex-1 overflow-y-auto px-6">
            <div className="flex items-start justify-between">
              <Link
                to="/discover"
                onClick={onClose}
                className="focus:outline-none"
              >
                <GooodStuffLogo color="brand" size="sm" showTagline />
              </Link>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={dismiss}
                aria-label={t('close')}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-border/70 active:scale-95"
              >
                <X size={20} />
              </button>
            </div>

            <nav className="mt-7 flex flex-col gap-2" aria-label={t('mainNav')}>
              {navItems.map(({ to, label, icon: Icon, state }) => {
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
                    {to === '/notifications' && (
                      <UnreadBadge active={isActive} />
                    )}
                    {to === '/bookings' && <UpcomingBadge active={isActive} />}
                  </Link>
                );
              })}
              <button
                type="button"
                onClick={() => setFeedbackKey(userKey)}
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
                    if (offer === 'native') dismiss();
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
            {!signedIn && (
              <Link
                to="/login"
                onClick={onClose}
                className="mb-3.5 inline-flex items-center gap-1.5 rounded-full bg-[var(--brand)] px-3.5 py-1.5 text-xs font-bold text-[var(--brand-foreground)] transition hover:opacity-90 active:scale-95"
              >
                <LogIn size={13} strokeWidth={2.2} aria-hidden="true" />
                <span>{t('common:signInOrCreate')}</span>
              </Link>
            )}
            <nav className="mb-3.5" aria-label={t('accountNav')}>
              <Link
                to="/profile"
                onClick={onClose}
                className={`flex items-center gap-3 rounded-2xl px-4 py-3.5 text-[15px] font-semibold transition active:scale-[0.98] ${
                  pathname === '/profile'
                    ? 'bg-ink text-ink-foreground'
                    : 'text-foreground hover:bg-secondary'
                }`}
              >
                <User size={19} strokeWidth={2} />
                <span>{t('common:myProfile')}</span>
              </Link>
            </nav>
            <p className="gs-title text-2xl text-foreground">
              Go out. Find out.
            </p>
            <p className="mt-1 text-xs font-medium text-muted-foreground">
              {t('about')}
            </p>
          </div>
        </aside>
        {install.sheet}
        {feedbackOpen && <FeedbackSheet onClose={closeFeedback} />}
      </div>
    </div>
  );
}
