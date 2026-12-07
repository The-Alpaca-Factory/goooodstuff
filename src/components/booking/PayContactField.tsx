import { Phone } from 'lucide-react';

interface PayContactFieldProps {
  value: string;
  onChange: (value: string) => void;
}

export function PayContactField({ value, onChange }: PayContactFieldProps) {
  return (
    <section aria-label="Contact info">
      <label
        htmlFor="pay-guest-contact"
        className="flex items-center gap-1.5 text-[13px] font-bold text-foreground"
      >
        <Phone size={13} aria-hidden="true" />
        Phone number or LINE ID
      </label>
      <input
        id="pay-guest-contact"
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="081-234-5678 or @lineid"
        className="mt-1.5 w-full rounded-2xl border border-input bg-white px-4 py-3 text-[14px] font-medium text-foreground placeholder:text-muted-foreground/60 focus:border-ink focus:outline-none"
      />
    </section>
  );
}
