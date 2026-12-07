import { MessageSquare, Phone, User as UserIcon } from 'lucide-react';

interface ReviewGuestDetailsFormProps {
  hostName: string;
  guestName: string;
  guestContact: string;
  guestNote: string;
  contactError: string | null;
  onGuestNameChange: (value: string) => void;
  onGuestContactChange: (value: string) => void;
  onGuestNoteChange: (value: string) => void;
}

export function ReviewGuestDetailsForm({
  hostName,
  guestName,
  guestContact,
  guestNote,
  contactError,
  onGuestNameChange,
  onGuestContactChange,
  onGuestNoteChange,
}: ReviewGuestDetailsFormProps) {
  return (
    <section aria-label="Guest details" className="space-y-3">
      <h2 className="text-[15px] font-bold text-foreground">
        Your contact details
      </h2>

      <div className="space-y-3.5 rounded-3xl border border-border bg-card p-4">
        <div>
          <label
            htmlFor="booking-guest-name"
            className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-bold text-foreground"
          >
            <UserIcon size={13} aria-hidden="true" />
            Guest name
          </label>
          <input
            id="booking-guest-name"
            type="text"
            value={guestName}
            onChange={(e) => onGuestNameChange(e.target.value)}
            placeholder="Your name for the guest list"
            className="h-11 w-full rounded-2xl border border-border bg-white px-3.5 text-[14px] font-medium text-foreground placeholder:text-muted-foreground/75 transition focus:border-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/10"
          />
        </div>

        <div>
          <label
            htmlFor="booking-guest-contact"
            className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-bold text-foreground"
          >
            <Phone size={13} aria-hidden="true" />
            Thai Phone Number or LINE ID{' '}
            <span className="text-destructive" aria-hidden="true">
              *
            </span>
          </label>
          <input
            id="booking-guest-contact"
            type="text"
            required
            value={guestContact}
            onChange={(e) => onGuestContactChange(e.target.value)}
            placeholder="081-234-5678 or @yourlineid"
            aria-invalid={Boolean(contactError)}
            aria-describedby={
              contactError ? 'booking-contact-error' : 'booking-contact-hint'
            }
            className={`h-11 w-full rounded-2xl border bg-white px-3.5 text-[14px] font-medium text-foreground placeholder:text-muted-foreground/75 transition focus:outline-none focus:ring-2 ${
              contactError
                ? 'border-destructive focus:border-destructive focus:ring-destructive/15'
                : 'border-border focus:border-[var(--ink)] focus:ring-[var(--ink)]/10'
            }`}
          />
          {contactError ? (
            <p
              id="booking-contact-error"
              role="alert"
              className="mt-1.5 text-[12px] font-medium text-destructive"
            >
              {contactError}
            </p>
          ) : (
            <p
              id="booking-contact-hint"
              className="mt-1 text-[11.5px] text-muted-foreground"
            >
              Shared only with {hostName} for session updates or directions.
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="booking-guest-note"
            className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-bold text-foreground"
          >
            <MessageSquare size={13} aria-hidden="true" />
            Note for the Host{' '}
            <span className="font-normal text-muted-foreground">
              (optional)
            </span>
          </label>
          <textarea
            id="booking-guest-note"
            rows={2}
            maxLength={280}
            value={guestNote}
            onChange={(e) => onGuestNoteChange(e.target.value)}
            placeholder="Dietary notes, skill level, or anything the Host should know"
            className="w-full resize-none rounded-2xl border border-border bg-white px-3.5 py-2.5 text-[14px] font-medium text-foreground placeholder:text-muted-foreground/75 transition focus:border-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/10"
          />
        </div>
      </div>
    </section>
  );
}
