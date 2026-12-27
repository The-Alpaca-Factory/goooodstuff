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
  Compass,
  Download,
  Headset,
  MessageSquare,
  ShieldCheck,
  Store,
  Ticket,
  User,
  X,
} from 'lucide-react';
import { useAuthSession, useAccount } from '../store/auth';
import { useBookingTabCounts } from '../hooks/useGuestBookings';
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
      className={`inline-flex min-w-6 items-center justify-center rounded-full px-2 py-0.5 text-xs font-bold leading-4 ${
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
function UpcomingBadge({ active }: { active: boolean }) {
  const upcoming = useBookingTabCounts()?.upcoming;
  return upcoming ? <CountPill active={active}>{upcoming}</CountPill> : null;
}

const sectionHeadingClass =
  'px-4 text-[11px] font-bold uppercase leading-[15px] tracking-[0.12em] text-muted-foreground';

const navRowClass = (active: boolean) =>
  `flex items-center justify-between rounded-2xl px-4 py-3.5 text-[15px] font-semibold leading-5 transition active:scale-[0.98] ${
    active ? 'bg-ink text-ink-foreground' : 'text-foreground hover:bg-secondary'
  }`;

const utilityButtonClass =
  'flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left text-[15px] font-semibold leading-5 text-foreground transition hover:bg-secondary active:scale-[0.98]';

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

  const explorerItems = [
    {
      to: '/discover',
      label: t('discover'),
      icon: Compass,
      isActive:
        pathname === '/discover' ||
        pathname.startsWith('/listings/') ||
        pathname.startsWith('/activity/'),
    },
    ...(signedIn
      ? [
          {
            to: '/bookings',
            label: t('myBookings'),
            icon: Ticket,
            isActive: pathname === '/bookings',
          },
        ]
      : []),
    {
      to: '/profile',
      label: t('common:myProfile'),
      icon: User,
      isActive: pathname === '/profile' || pathname.startsWith('/profile/'),
    },
  ];

  const explorerNav = (
    <nav
      className={
        signedIn ? 'mt-3 flex flex-col gap-2' : 'mt-7 flex flex-col gap-2'
      }
      aria-label={t('mainNav')}
    >
      {explorerItems.map(({ to, label, icon: Icon, isActive }) => (
        <Link
          key={to}
          to={to}
          onClick={onClose}
          className={navRowClass(isActive)}
        >
          <span className="flex items-center gap-3">
            <Icon size={19} strokeWidth={2} className="shrink-0" />
            <span>{label}</span>
          </span>
          {to === '/bookings' && <UpcomingBadge active={isActive} />}
        </Link>
      ))}
    </nav>
  );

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
          className="animate-slide-in-left relative z-10 flex h-full w-[78%] max-w-[304px] flex-col justify-between gap-5 overflow-y-auto bg-background px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] shadow-2xl"
        >
          {/* The rows scroll so the bottom section stays in view; min-h lets the whole drawer scroll on a very short screen */}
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
                className="flex size-10 items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-border/70 active:scale-95"
              >
                <X size={20} />
              </button>
            </div>

            {signedIn ? (
              <>
                <div className="mt-6 border-t border-border pt-5">
                  <p className={sectionHeadingClass}>{t('forExplorers')}</p>
                  {explorerNav}
                </div>

                <div className="mt-6 border-t border-border pt-5">
                  <p className={sectionHeadingClass}>{t('forHosts')}</p>
                  <nav
                    className="mt-3 flex flex-col gap-2"
                    aria-label={t('studioDashboard')}
                  >
                    <Link
                      to="/host"
                      onClick={onClose}
                      className={navRowClass(isHostActive)}
                    >
                      <span className="flex items-center gap-3">
                        <Store size={19} strokeWidth={2} className="shrink-0" />
                        <span>{t('studioDashboard')}</span>
                      </span>
                    </Link>
                  </nav>
                </div>

                {isAdmin && (
                  <div className="mt-6 border-t border-border pt-5">
                    <p className={sectionHeadingClass}>{t('platformAdmin')}</p>
                    <nav
                      className="mt-3 flex flex-col gap-2"
                      aria-label={t('adminNav')}
                    >
                      <Link
                        to="/admin"
                        onClick={onClose}
                        className={navRowClass(isAdminActive)}
                      >
                        <span className="flex items-center gap-3">
                          <ShieldCheck
                            size={19}
                            strokeWidth={2}
                            className="shrink-0"
                          />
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
              </>
            ) : (
              explorerNav
            )}
          </div>

          <div className="flex flex-col gap-6">
            <div className="border-t border-border pt-5">
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setFeedbackKey(userKey)}
                  className={utilityButtonClass}
                >
                  <MessageSquare
                    size={19}
                    strokeWidth={2}
                    className="shrink-0"
                  />
                  <span className="min-w-0 flex-1">{t('feedback')}</span>
                </button>
                {signedIn && offer && (
                  <button
                    type="button"
                    onClick={() => {
                      install.start();
                      if (offer === 'native') dismiss();
                    }}
                    className={utilityButtonClass}
                  >
                    <Download size={19} strokeWidth={2} className="shrink-0" />
                    <span className="min-w-0 flex-1">{t('installApp')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFeedbackKey(userKey)}
                  className={utilityButtonClass}
                >
                  <Headset size={19} strokeWidth={2} className="shrink-0" />
                  <span className="min-w-0 flex-1">{t('corporateEvents')}</span>
                </button>
              </div>
            </div>

            {!signedIn && (
              <div className="flex w-full gap-2">
                <Link
                  to="/login"
                  onClick={onClose}
                  className="flex h-14 flex-1 items-center justify-center rounded-full border-[1.5px] border-border bg-background px-3 text-[15px] font-bold uppercase tracking-[0.08em] text-foreground transition hover:bg-secondary active:scale-[0.98]"
                >
                  {t('logIn')}
                </Link>
                <Link
                  to="/onboarding"
                  onClick={onClose}
                  className="flex h-14 flex-1 items-center justify-center rounded-full bg-brand px-3 text-[15px] font-bold uppercase tracking-[0.08em] text-brand-foreground transition hover:opacity-90 active:scale-[0.98]"
                >
                  {t('signUp')}
                </Link>
              </div>
            )}
          </div>
        </aside>
        {install.sheet}
        {feedbackOpen && <FeedbackSheet onClose={closeFeedback} />}
      </div>
    </div>
  );
}
