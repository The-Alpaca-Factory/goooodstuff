import { WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const ACTIONS = {
  'change a Session': 'offline.reconnect.changeSession',
  'sign in': 'offline.reconnect.signIn',
  'connect a sign-in method': 'offline.reconnect.connect',
  'save or publish': 'offline.reconnect.publish',
  'upload a slip': 'offline.reconnect.uploadSlip',
  cancel: 'offline.reconnect.cancel',
  'approve or reject': 'offline.reconnect.decide',
  'check in, approve or reject': 'offline.reconnect.checkIn',
  'confirm your booking': 'offline.reconnect.confirmBooking',
  'send your Transfer Slip': 'offline.reconnect.sendSlip',
} as const;

// Says why a network action is disabled. Render it next to the button, only while offline.
export function OfflineReason({
  action,
  className = 'mt-2',
}: {
  action: keyof typeof ACTIONS;
  className?: string;
}) {
  const { t } = useTranslation('common');
  return (
    <p
      data-testid="offline-reason"
      className={`${className} flex items-center justify-center gap-1.5 text-center text-[11px] font-semibold text-muted-foreground`}
    >
      <WifiOff size={12} className="shrink-0" aria-hidden="true" />
      <span>{t(ACTIONS[action])}</span>
    </p>
  );
}
