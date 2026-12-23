import { useLanguage } from '../i18n/useLanguage';
import { ArrowLeft, Bell } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { LoadingScreen } from '../components/LoadingScreen';
import { useAuthSession } from '../store/auth';
import { useAppStore } from '../store/appStore';
import {
  useMarkNotificationsRead,
  useNotificationsQuery,
} from '../hooks/useNotifications';
import { requiresUserSignIn, buildLoginRedirectUrl } from '../utils/authStatus';
import {
  createNotificationTapState,
  getNotificationsOrigin,
} from '../utils/navigation';
import { getNotificationPath } from '../utils/notificationTarget';
import {
  buildNotificationText,
  formatRelativeTime,
  type NotificationItem,
} from '../utils/notificationText';

export default function NotificationsPage() {
  const language = useLanguage();
  const location = useLocation();
  const { authLoading, user } = useAuthSession();
  const navigate = useNavigate();
  const { showToast } = useAppStore();
  const query = useNotificationsQuery();
  const { markOne, markAll } = useMarkNotificationsRead(showToast);
  const origin = getNotificationsOrigin(location.state);

  if (requiresUserSignIn({ authLoading, hasSupabaseUser: Boolean(user) })) {
    return <Navigate to={buildLoginRedirectUrl('/notifications')} replace />;
  }

  const items = query.data ?? [];
  const hasUnread = items.some((item) => item.readAt === null);

  const handleTap = (item: NotificationItem) => {
    if (item.readAt === null) markOne.mutate(item.id);
    const path = getNotificationPath(item);
    if (!path) {
      showToast('This item is no longer available.');
      return;
    }
    navigate(path, { state: createNotificationTapState(origin) });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="relative flex shrink-0 items-center justify-between px-5 pb-3 pt-5">
        <Link
          to={origin}
          replace
          aria-label="Back"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
        >
          <ArrowLeft size={18} />
        </Link>
        <h1 className="gs-title text-[26px] text-foreground">Notifications</h1>
        <span className="h-10 w-10" aria-hidden="true" />
      </header>

      {hasUnread && (
        <div className="flex shrink-0 justify-end px-5 pb-1">
          <button
            type="button"
            onClick={() => markAll.mutate()}
            disabled={markAll.isPending}
            className="rounded-full px-3 py-1.5 text-[13px] font-bold text-foreground underline underline-offset-2 active:scale-95 disabled:opacity-50"
          >
            Mark all as read
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-5 pb-8 pt-2">
        {query.isPending && (
          <LoadingScreen message="Loading notifications..." />
        )}
        {query.isError && (
          <div
            role="alert"
            className="rounded-2xl border border-border bg-card p-5 text-center"
          >
            <p className="text-sm text-foreground">
              We could not load your notifications.
            </p>
            <button
              type="button"
              onClick={() => void query.refetch()}
              className="mt-3 rounded-full bg-ink px-4 py-2 text-[13px] font-bold text-ink-foreground active:scale-95"
            >
              Try again
            </button>
          </div>
        )}
        {query.isSuccess && items.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <Bell
              size={28}
              className="text-muted-foreground"
              aria-hidden="true"
            />
            <p className="text-sm font-bold text-foreground">
              No notifications yet
            </p>
            <p className="text-sm text-muted-foreground">
              New Bookings and Studio updates show up here.
            </p>
          </div>
        )}
        {query.isSuccess && items.length > 0 && (
          <ul className="flex flex-col gap-2.5">
            {items.map((item) => {
              const text = buildNotificationText(item, language);
              const unread = item.readAt === null;
              return (
                <li
                  key={item.id}
                  data-unread={unread}
                  className="rounded-2xl border border-border bg-card"
                >
                  <button
                    type="button"
                    onClick={() => handleTap(item)}
                    className="block w-full rounded-2xl px-4 py-3 text-left transition hover:bg-secondary active:scale-[0.99]"
                  >
                    <p
                      className={`text-[14px] text-foreground ${unread ? 'font-extrabold' : 'font-medium'}`}
                    >
                      {text.title}
                    </p>
                    {text.detail && (
                      <p
                        className={`mt-0.5 break-words text-[13px] ${unread ? 'font-bold text-foreground' : 'text-muted-foreground'}`}
                      >
                        {text.detail}
                      </p>
                    )}
                    <p className="mt-1 text-[12px] text-muted-foreground">
                      {formatRelativeTime(item.createdAt, language)}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
