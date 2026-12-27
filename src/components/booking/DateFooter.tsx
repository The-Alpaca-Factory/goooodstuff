import { useLanguage } from '../../i18n/useLanguage';
import type { SelectedBookingOption } from '../../../shared/types';
import {
  formatDateShort,
  formatPartySummary,
  formatPrice,
} from '../../../shared/utils/format';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';

interface DateFooterProps {
  total: number;
  selectedDate: string;
  selectedTime: string;
  adults: number;
  youths: number;
  selectedOptions?: SelectedBookingOption[];
  requiresSignIn: boolean;
  canContinue: boolean;
  onContinue: () => void;
}

export function DateFooter({
  total,
  selectedDate,
  selectedTime,
  adults,
  youths,
  selectedOptions,
  requiresSignIn,
  canContinue,
  onContinue,
}: DateFooterProps) {
  const language = useLanguage();
  const { t } = useBookingTranslation();
  const hasPackages = Boolean(selectedOptions && selectedOptions.length > 0);
  const summaryLabel = hasPackages
    ? formatPartySummary({ adults, youths, selectedOptions }, language)
    : selectedOptions !== undefined
      ? t('date.selectPackage')
      : formatPartySummary({ adults, youths }, language);

  return (
    <div className="shrink-0 border-t border-border bg-background/95 px-5 py-3.5 backdrop-blur-md">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-[20px] font-bold leading-tight text-foreground">
            {formatPrice(total, language)}
          </p>
          <p className="mt-0.5 truncate text-xs font-medium text-muted-foreground">
            {selectedDate
              ? formatDateShort(selectedDate, language)
              : t('date.selectDate')}
            {selectedTime ? ` · ${selectedTime}` : ''} · {summaryLabel}
          </p>
        </div>
        <button
          type="button"
          disabled={!requiresSignIn && !canContinue}
          onClick={onContinue}
          className="gs-btn flex-1 bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98] disabled:opacity-50"
        >
          {requiresSignIn ? t('date.signInToContinue') : t('date.continue')}
        </button>
      </div>
    </div>
  );
}
