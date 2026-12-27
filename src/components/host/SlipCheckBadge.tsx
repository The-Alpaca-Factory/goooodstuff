import {
  AlertTriangle,
  BadgeCheck,
  CircleHelp,
  ShieldAlert,
} from 'lucide-react';
import type { SlipBadge } from '../../../shared/utils/slipCheck';
import { useHostGuestsTranslation } from '../../i18n/useHostGuestsTranslation';
import { hostErrorText } from '../../i18n/hostText';

const TONE_CLASSES: Record<SlipBadge['tone'], string> = {
  success: 'border-emerald-200/90 bg-emerald-50 text-emerald-900',
  warning: 'border-amber-300/80 bg-amber-50 text-amber-950',
  danger: 'border-destructive/40 bg-destructive/10 text-destructive',
  neutral: 'border-border bg-secondary/60 text-foreground/80',
};

const TONE_ICONS = {
  success: BadgeCheck,
  warning: AlertTriangle,
  danger: ShieldAlert,
  neutral: CircleHelp,
};

export function SlipCheckBadge({ badge }: { badge: SlipBadge }) {
  const Icon = TONE_ICONS[badge.tone];
  // Draws again on a language change
  useHostGuestsTranslation();
  const review = hostErrorText('Slip needs your review');
  return (
    <div
      role="status"
      data-testid="slip-check-badge"
      className={`mt-2.5 flex items-start gap-2 rounded-2xl border px-3 py-2 text-[12px] leading-relaxed ${TONE_CLASSES[badge.tone]}`}
    >
      <Icon size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 break-words">
        <p className="font-bold">{hostErrorText(badge.label, review)}</p>
        {badge.detail && (
          <p className="mt-0.5 text-[11px]">
            {badge.detail
              .split(' · ')
              .map((part) => hostErrorText(part, review))
              .join(' · ')}
          </p>
        )}
      </div>
    </div>
  );
}
