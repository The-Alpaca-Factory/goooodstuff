import { Phone } from 'lucide-react';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';
import { GUEST_CONTACT_MAX } from '../../utils/guestDetails';

interface PayContactFieldProps {
  value: string;
  onChange: (value: string) => void;
}

export function PayContactField({ value, onChange }: PayContactFieldProps) {
  const { t } = useBookingTranslation();
  return (
    <section aria-label={t('pay.contactSection')}>
      <label
        htmlFor="pay-guest-contact"
        className="flex items-center gap-1.5 text-[13px] font-bold text-foreground"
      >
        <Phone size={13} aria-hidden="true" />
        {t('pay.contactLabel')}
      </label>
      <input
        id="pay-guest-contact"
        type="text"
        maxLength={GUEST_CONTACT_MAX}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t('pay.contactPlaceholder')}
        className="mt-1.5 w-full rounded-2xl border border-input bg-white px-4 py-3 text-[14px] font-medium text-foreground placeholder:text-muted-foreground/60 focus:border-ink focus:outline-none"
      />
    </section>
  );
}
