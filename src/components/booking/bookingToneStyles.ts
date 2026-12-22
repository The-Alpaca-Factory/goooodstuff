import {
  CheckCircle2,
  Hourglass,
  RefreshCw,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import type { BookingStatusDisplay } from '../../services/bookingDisplay';

export const BOOKING_TONE_STYLES: Record<
  BookingStatusDisplay['tone'],
  { className: string; Icon: LucideIcon }
> = {
  confirmed: {
    className: 'bg-success/12 text-success-foreground',
    Icon: CheckCircle2,
  },
  checked_in: { className: 'bg-ink text-brand', Icon: CheckCircle2 },
  pending: { className: 'bg-amber-500/15 text-amber-900', Icon: Hourglass },
  warning: { className: 'bg-amber-500/15 text-amber-900', Icon: RefreshCw },
  destructive: {
    className: 'bg-destructive/10 text-destructive',
    Icon: XCircle,
  },
  neutral: { className: 'bg-secondary text-foreground', Icon: RefreshCw },
};
