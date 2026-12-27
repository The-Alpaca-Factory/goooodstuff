import { AlertCircle, CheckCircle2, Loader2, UserPlus, X } from 'lucide-react';
import {
  GUEST_CONTACT_MAX,
  GUEST_NAME_MAX,
  GUEST_NOTE_MAX,
} from '../../utils/guestDetails';
import type { Booking, Listing } from '../../../shared/types';
import { useWalkInForm } from './useWalkInForm';
import { WalkInParticipants } from './WalkInParticipants';
import { WalkInSessionPicker } from './WalkInSessionPicker';
import { useHostGuestsTranslation } from '../../i18n/useHostGuestsTranslation';
import { hostErrorText } from '../../i18n/hostText';

interface AddWalkInModalProps {
  open: boolean;
  listing: Listing;
  defaultDate?: string;
  onClose: () => void;
  onAdded?: (info: {
    date: string;
    checkedIn: boolean;
    booking?: Booking;
  }) => void;
}

function WalkInFieldError({ error }: { error: unknown }) {
  if (typeof error !== 'string') return null;
  return (
    <p role="alert" className="mt-1 text-[12px] font-medium text-destructive">
      {hostErrorText(error)}
    </p>
  );
}

export function AddWalkInModal({
  open,
  listing,
  defaultDate,
  onClose,
  onAdded,
}: AddWalkInModalProps) {
  const {
    form,
    availableDates,
    selectedDate,
    selectedLiveSession,
    sessionsForSelectedDate,
    adults,
    youth,
    selectedOptions,
    sessionError,
    serverError,
    submitting,
    maxGuests,
    totalGuests,
    liveTotal,
    clearServerError,
    handleSelectDate,
    handleSelectLiveSession,
    handleChangeOptionQuantity,
    handleSubmit,
  } = useWalkInForm({ open, listing, defaultDate, onClose, onAdded });

  const { t } = useHostGuestsTranslation();

  if (!open) return null;

  const noSession = !selectedLiveSession;
  const needsSession = noSession && availableDates.length > 0;
  const sessionHasNoCapacity = !noSession && maxGuests === 0;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={t('addWalkIn')}
    >
      <div className="relative flex h-full w-full max-w-md items-end justify-center">
        <button
          type="button"
          aria-label={t('host:closeModal')}
          disabled={submitting}
          onClick={onClose}
          className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]"
        />

        <div className="relative z-10 flex max-h-[92vh] w-full flex-col rounded-t-[28px] bg-background pb-[env(safe-area-inset-bottom)] shadow-2xl">
          <div className="shrink-0 px-5 pb-3 pt-3">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border" />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand/20 text-brand-foreground">
                    <UserPlus size={15} aria-hidden="true" />
                  </span>
                  <h2 className="gs-title text-[28px] leading-none text-foreground">
                    {t('walkIn.title')}
                  </h2>
                </div>
                <p className="mt-1 truncate text-[13px] text-muted-foreground">
                  {listing.title}
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                aria-label={t('host:close')}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-border/70 active:scale-95 disabled:opacity-50"
              >
                <X size={17} />
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="flex-1 space-y-4 overflow-y-auto px-5 pb-5 pt-1">
              {(
                [
                  ['session', sessionError],
                  ['server', serverError],
                ] as const
              ).map(
                ([key, message]) =>
                  message && (
                    <div
                      key={key}
                      role="alert"
                      className="flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/6 px-3.5 py-2.5 text-[12px] font-semibold text-destructive"
                    >
                      <AlertCircle size={15} className="mt-0.5 shrink-0" />
                      <span>{hostErrorText(message, t('walkIn.failed'))}</span>
                    </div>
                  ),
              )}

              <div>
                <label
                  htmlFor="walkin-guest-name"
                  className="block text-[13px] font-bold text-foreground"
                >
                  {t('walkIn.name')} <span className="text-destructive">*</span>
                </label>
                <form.Field name="guestName">
                  {(field) => {
                    const nameError = field.state.meta.errors[0] as
                      | string
                      | undefined;
                    return (
                      <>
                        <input
                          id="walkin-guest-name"
                          type="text"
                          autoFocus
                          maxLength={GUEST_NAME_MAX}
                          disabled={submitting}
                          value={field.state.value}
                          onChange={(e) => field.handleChange(e.target.value)}
                          placeholder={t('walkIn.namePlaceholder')}
                          className={`mt-1.5 w-full rounded-2xl border bg-white px-4 py-3 text-[14px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
                            nameError
                              ? 'border-destructive focus:ring-destructive/20'
                              : 'border-border focus:border-ink focus:ring-ink/10'
                          }`}
                        />
                        {nameError && (
                          <p className="mt-1 text-[12px] font-medium text-destructive">
                            {hostErrorText(nameError)}
                          </p>
                        )}
                      </>
                    );
                  }}
                </form.Field>
              </div>

              <div>
                <label
                  htmlFor="walkin-guest-contact"
                  className="block text-[13px] font-bold text-foreground"
                >
                  {t('walkIn.contact')}{' '}
                  <span className="font-normal text-muted-foreground">
                    {t('walkIn.optional')}
                  </span>
                </label>
                <form.Field name="guestContact">
                  {(field) => (
                    <>
                      <input
                        id="walkin-guest-contact"
                        type="text"
                        disabled={submitting}
                        maxLength={GUEST_CONTACT_MAX}
                        aria-invalid={field.state.meta.errors.length > 0}
                        value={field.state.value}
                        onChange={(e) => field.handleChange(e.target.value)}
                        placeholder={t('walkIn.contactPlaceholder')}
                        className="mt-1.5 w-full rounded-2xl border border-border bg-white px-4 py-3 text-[14px] text-foreground placeholder:text-muted-foreground focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
                      />
                      <WalkInFieldError error={field.state.meta.errors[0]} />
                    </>
                  )}
                </form.Field>
              </div>

              <WalkInSessionPicker
                availableDates={availableDates}
                selectedDate={selectedDate}
                sessionsForSelectedDate={sessionsForSelectedDate}
                selectedSessionId={selectedLiveSession?.id}
                submitting={submitting}
                onSelectDate={handleSelectDate}
                onSelectSession={handleSelectLiveSession}
              />

              <WalkInParticipants
                listing={listing}
                form={form}
                adults={adults}
                youth={youth}
                selectedOptions={selectedOptions}
                onChangeOptionQuantity={handleChangeOptionQuantity}
                totalGuests={totalGuests}
                maxGuests={maxGuests}
                liveTotal={liveTotal}
                submitting={submitting}
                sessionHasNoCapacity={sessionHasNoCapacity}
                needsSession={noSession}
                onEdit={clearServerError}
              />

              <div>
                <label
                  htmlFor="walkin-guest-note"
                  className="block text-[13px] font-bold text-foreground"
                >
                  {t('walkIn.notes')}{' '}
                  <span className="font-normal text-muted-foreground">
                    {t('walkIn.optional')}
                  </span>
                </label>
                <form.Field name="guestNote">
                  {(field) => (
                    <>
                      <textarea
                        id="walkin-guest-note"
                        rows={2}
                        disabled={submitting}
                        maxLength={GUEST_NOTE_MAX}
                        value={field.state.value}
                        onChange={(e) => field.handleChange(e.target.value)}
                        placeholder={t('walkIn.notesPlaceholder')}
                        className="mt-1.5 w-full resize-none rounded-2xl border border-border bg-white px-4 py-2.5 text-[14px] text-foreground placeholder:text-muted-foreground focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
                      />
                      <WalkInFieldError error={field.state.meta.errors[0]} />
                    </>
                  )}
                </form.Field>
              </div>

              <form.Field name="checkInNow">
                {(field) => {
                  const checkInNow = field.state.value;
                  return (
                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <CheckCircle2
                          size={18}
                          className={
                            checkInNow
                              ? 'text-brand-foreground'
                              : 'text-muted-foreground'
                          }
                          aria-hidden="true"
                        />
                        <div>
                          <p className="text-[14px] font-bold text-foreground">
                            {t('walkIn.checkInNow')}
                          </p>
                          <p className="text-[12px] text-muted-foreground">
                            {t('walkIn.checkInNowBody')}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        disabled={submitting}
                        aria-checked={checkInNow}
                        aria-label={t('walkIn.checkInNow')}
                        onClick={() => field.setValue((v) => !v)}
                        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                          checkInNow ? 'bg-brand' : 'bg-border'
                        }`}
                      >
                        <span
                          className={`inline-block h-6 w-6 transform rounded-full bg-white shadow-sm transition-transform ${
                            checkInNow ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  );
                }}
              </form.Field>
            </div>

            <div className="shrink-0 border-t border-border bg-background/95 px-5 py-3.5 backdrop-blur-md">
              <button
                type="submit"
                disabled={
                  submitting ||
                  sessionHasNoCapacity ||
                  !selectedLiveSession ||
                  totalGuests < 1
                }
                className="gs-btn w-full bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 size={16} className="animate-spin" />
                    {t('walkIn.adding')}
                  </span>
                ) : needsSession ? (
                  t('walkIn.selectSession')
                ) : sessionHasNoCapacity ? (
                  t('walkIn.sessionFull')
                ) : (
                  t('walkIn.submit')
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
