import {
  formatDateShort,
  formatPartySummary,
  formatPrice,
} from '../../utils/format';

interface DateFooterProps {
  total: number;
  selectedDate: string;
  selectedTime: string;
  adults: number;
  youths: number;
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
  requiresSignIn,
  canContinue,
  onContinue,
}: DateFooterProps) {
  return (
    <div className="shrink-0 border-t border-border bg-background/95 px-5 py-3.5 backdrop-blur-md">
      <div className="flex items-center gap-4">
        <div className="min-w-0 shrink-0">
          <p className="text-[20px] font-bold leading-tight text-foreground">
            {formatPrice(total)}
          </p>
          <p className="mt-0.5 text-xs font-medium text-muted-foreground">
            {selectedDate ? formatDateShort(selectedDate) : 'Select date'}
            {selectedTime ? ` · ${selectedTime}` : ''} ·{' '}
            {formatPartySummary({ adults, youths })}
          </p>
        </div>
        <button
          type="button"
          disabled={!requiresSignIn && !canContinue}
          onClick={onContinue}
          className="gs-btn flex-1 bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98] disabled:opacity-50"
        >
          {requiresSignIn ? 'SIGN IN TO CONTINUE' : 'CONTINUE'}
        </button>
      </div>
    </div>
  );
}
