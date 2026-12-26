import { CircleAlert } from 'lucide-react';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';

export function SessionGoneNotice({ className = '' }: { className?: string }) {
  const { t } = useBookingTranslation();
  return (
    <div
      role="alert"
      className={`flex items-start gap-3 rounded-2xl border border-destructive/30 bg-card px-4 py-3.5 text-left ${className}`}
    >
      <CircleAlert
        size={18}
        aria-hidden="true"
        className="mt-px shrink-0 text-destructive"
      />
      <p className="text-[13.5px] font-bold text-foreground">
        {t('date.sessionGone')}
      </p>
    </div>
  );
}
