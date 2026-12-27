import { Bell } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuthSession } from '../../store/auth';
import { useUnreadNotificationCount } from '../../hooks/useNotifications';
import {
  createNotificationsNavState,
  type NotificationsOrigin,
} from '../../../shared/utils/navigation';
import { formatUnreadBadge } from '../../utils/unreadBadge';
import { useTranslation } from 'react-i18next';

export function NotificationBell({ from }: { from: NotificationsOrigin }) {
  const { t } = useTranslation('common');
  const { user } = useAuthSession();
  const { data } = useUnreadNotificationCount();
  if (!user) return null;
  const badge = formatUnreadBadge(data ?? 0);
  return (
    <Link
      to="/notifications"
      state={createNotificationsNavState(from)}
      aria-label={
        badge
          ? t('notificationsUnread', { count: data ?? 0 })
          : t('notifications')
      }
      className="relative flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
    >
      <Bell size={19} />
      {badge && (
        <span className="absolute -right-1 -top-1 inline-flex min-w-[1.125rem] items-center justify-center rounded-full bg-brand px-1 py-0.5 text-[10px] font-bold leading-none text-brand-foreground">
          {badge}
        </span>
      )}
    </Link>
  );
}
