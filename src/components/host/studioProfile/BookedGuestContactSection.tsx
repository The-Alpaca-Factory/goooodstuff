import { Lock, MessageCircle } from 'lucide-react';

export function BookedGuestContactSection({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <section
      aria-label="Booked-Guest Contact"
      className="space-y-2.5 rounded-3xl border border-border bg-secondary/30 p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
          <Lock size={14} aria-hidden="true" />
          <span>Booked-Guest Contact</span>
        </h2>
        <span className="rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">
          Tickets only
        </span>
      </div>

      <div>
        <label
          htmlFor="studio-profile-host-contact"
          className="mb-1.5 block text-[13px] font-semibold text-foreground"
        >
          LINE OA, Instagram, or Thai phone
        </label>
        <div className="relative">
          <MessageCircle
            size={16}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id="studio-profile-host-contact"
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="e.g. @studio, instagram.com/studio, or 081-234-5678"
            aria-describedby="studio-profile-host-contact-hint"
            className="h-13 w-full rounded-2xl border border-border bg-card pl-10 pr-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
          />
        </div>
        <p
          id="studio-profile-host-contact-hint"
          className="mt-2 text-[12px] leading-relaxed text-muted-foreground"
        >
          Only revealed to Guests on booked Tickets (for arrival help or ≥48h
          reschedule requests) — never shown on public Discover or Listing
          pages.
        </p>
      </div>
    </section>
  );
}
