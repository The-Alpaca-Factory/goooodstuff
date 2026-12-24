import { MessageSquare, Phone, User as UserIcon } from 'lucide-react';
import type { GuestDetailsForm } from './useGuestDetailsForm';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';
import { bookingErrorText, filledText } from './bookingText';
import {
  GUEST_CONTACT_MAX,
  GUEST_NAME_MAX,
  GUEST_NOTE_MAX,
} from '../../utils/guestDetails';

function FieldError({ error }: { error: unknown }) {
  const { t } = useBookingTranslation();
  if (typeof error !== 'string') return null;
  return (
    <p role="alert" className="mt-1.5 text-[12px] font-medium text-destructive">
      {bookingErrorText(t, error)}
    </p>
  );
}

interface ReviewGuestDetailsFormProps {
  hostName: string;
  form: GuestDetailsForm;
}

export function ReviewGuestDetailsForm({
  hostName,
  form,
}: ReviewGuestDetailsFormProps) {
  const { t } = useBookingTranslation();
  return (
    <section aria-label={t('review.guestDetails')} className="space-y-3">
      <h2 className="text-[15px] font-bold text-foreground">
        {t('review.contactTitle')}
      </h2>

      <div className="space-y-3.5 rounded-3xl border border-border bg-card p-4">
        <form.Field name="name">
          {(field) => (
            <div>
              <label
                htmlFor="booking-guest-name"
                className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-bold text-foreground"
              >
                <UserIcon size={13} aria-hidden="true" />
                {t('review.guestName')}
              </label>
              <input
                id="booking-guest-name"
                type="text"
                maxLength={GUEST_NAME_MAX}
                aria-invalid={field.state.meta.errors.length > 0}
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                placeholder={t('review.guestNamePlaceholder')}
                className="h-11 w-full rounded-2xl border border-border bg-white px-3.5 text-[14px] font-medium text-foreground placeholder:text-muted-foreground/75 transition focus:border-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/10"
              />
              <FieldError error={field.state.meta.errors[0]} />
            </div>
          )}
        </form.Field>

        <form.Field name="contact">
          {(field) => {
            const contactError = field.state.meta.errors[0];
            return (
              <div>
                <label
                  htmlFor="booking-guest-contact"
                  className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-bold text-foreground"
                >
                  <Phone size={13} aria-hidden="true" />
                  {t('review.contactLabel')}{' '}
                  <span className="text-destructive" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  id="booking-guest-contact"
                  type="text"
                  required
                  maxLength={GUEST_CONTACT_MAX}
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  placeholder={t('review.contactPlaceholder')}
                  aria-invalid={Boolean(contactError)}
                  aria-describedby={
                    contactError
                      ? 'booking-contact-error'
                      : 'booking-contact-hint'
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
                    {bookingErrorText(t, contactError)}
                  </p>
                ) : (
                  <p
                    id="booking-contact-hint"
                    className="mt-1 text-[11.5px] text-muted-foreground"
                  >
                    {t('review.contactHint', {
                      hostName: filledText(t, 'hostName', hostName),
                    })}
                  </p>
                )}
              </div>
            );
          }}
        </form.Field>

        <form.Field name="note">
          {(field) => (
            <div>
              <label
                htmlFor="booking-guest-note"
                className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-bold text-foreground"
              >
                <MessageSquare size={13} aria-hidden="true" />
                {t('review.noteLabel')}{' '}
                <span className="font-normal text-muted-foreground">
                  {t('review.optional')}
                </span>
              </label>
              <textarea
                id="booking-guest-note"
                rows={2}
                maxLength={GUEST_NOTE_MAX}
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                placeholder={t('review.notePlaceholder')}
                className="w-full resize-none rounded-2xl border border-border bg-white px-3.5 py-2.5 text-[14px] font-medium text-foreground placeholder:text-muted-foreground/75 transition focus:border-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/10"
              />
              <FieldError error={field.state.meta.errors[0]} />
            </div>
          )}
        </form.Field>
      </div>
    </section>
  );
}
