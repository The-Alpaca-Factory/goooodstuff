import { useProfileTranslation } from '../../i18n/useProfileTranslation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useForm } from '@tanstack/react-form';
import { Link } from 'react-router-dom';
import { Check, LogIn, Phone } from 'lucide-react';
import { buildContactUpdate } from '../../utils/profileDetails';
import type { UserProfile } from '../../../shared/types';

interface ContactDetailsSectionProps {
  profile: UserProfile;
  requiresSignIn: boolean;
  updateProfile: (patch: Partial<UserProfile>) => void;
  showToast: (message: string) => void;
}

export function ContactDetailsSection({
  profile,
  requiresSignIn,
  updateProfile,
  showToast,
}: ContactDetailsSectionProps) {
  const { t } = useProfileTranslation();
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const [contactSaved, setContactSaved] = useState(false);

  // Stable on purpose: new defaultValues would replace the values of an untouched form on a later render
  const [defaultValues] = useState(() => ({
    name: profile.name,
    contact: profile.contact ?? '',
  }));
  const form = useForm({
    defaultValues,
    onSubmit: ({ value }) => {
      const update = buildContactUpdate(
        profileRef.current.name,
        value.name,
        value.contact,
      );
      // Marks the fields as unchanged, so they follow the saved values again
      form.reset(
        {
          name: update.name ?? '',
          contact: update.contact ?? '',
        },
        { keepDefaultValues: true },
      );
      updateProfile(update);
      setContactSaved(true);
      window.setTimeout(() => setContactSaved(false), 1800);
      showToast(t('contact.savedToast'));
    },
  });

  const userIdRef = useRef(profile.id);
  useEffect(() => {
    const previousUserId = userIdRef.current;
    userIdRef.current = profile.id;
    const saved = { name: profile.name, contact: profile.contact ?? '' };

    // An id that appears is the same User's profile loading late, so typed text stays
    if (previousUserId && previousUserId !== profile.id) {
      form.reset(saved, { keepDefaultValues: true });
      return;
    }
    for (const field of ['name', 'contact'] as const) {
      // Not isTouched: a submit marks every field as touched
      if (form.getFieldMeta(field)?.isDirty) continue;
      form.setFieldValue(field, saved[field], { dontUpdateMeta: true });
    }
  }, [form, profile.id, profile.name, profile.contact]);

  const handleSaveContactDetails = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    e.stopPropagation();
    void form.handleSubmit();
  };

  return (
    <section aria-label={t('contact.sectionLabel')}>
      <div className="flex items-baseline justify-between">
        <h3 className="text-[15px] font-bold text-foreground">
          {t('contact.title')}
        </h3>
        <span className="text-xs font-medium text-muted-foreground">
          {t('contact.hint')}
        </span>
      </div>

      {requiresSignIn ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-3xl border border-border bg-card p-4">
          <div className="min-w-0">
            <p className="text-[14px] font-bold text-foreground">
              {t('contact.signInTitle')}
            </p>
            <p className="mt-0.5 text-[12px] text-muted-foreground">
              {t('contact.signInBody')}
            </p>
          </div>
          <Link
            to="/login"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--brand)] px-4 py-2 text-xs font-bold text-[var(--brand-foreground)] transition hover:opacity-90"
          >
            <LogIn size={13} strokeWidth={2.3} aria-hidden="true" />
            <span>{t('common:signIn')}</span>
          </Link>
        </div>
      ) : (
        <form
          onSubmit={handleSaveContactDetails}
          className="mt-3 space-y-3 rounded-3xl border border-border bg-card p-4"
        >
          <form.Field name="name">
            {(field) => (
              <div>
                <label
                  htmlFor="profile-display-name"
                  className="mb-1.5 block text-[12px] font-bold text-foreground"
                >
                  {t('contact.name')}
                </label>
                <input
                  id="profile-display-name"
                  type="text"
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  placeholder={t('contact.namePlaceholder')}
                  className="h-11 w-full rounded-xl border border-border bg-white px-3.5 text-[14px] font-medium text-foreground placeholder:text-muted-foreground/75 focus:border-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/10"
                />
              </div>
            )}
          </form.Field>

          <form.Field name="contact">
            {(field) => (
              <div>
                <label
                  htmlFor="profile-contact-phone-line"
                  className="mb-1.5 block text-[12px] font-bold text-foreground"
                >
                  {t('contact.contact')}
                </label>
                <div className="relative">
                  <Phone
                    size={15}
                    strokeWidth={2}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <input
                    id="profile-contact-phone-line"
                    type="text"
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    placeholder={t('contact.contactPlaceholder')}
                    className="h-11 w-full rounded-xl border border-border bg-white pl-10 pr-3.5 text-[14px] font-medium text-foreground placeholder:text-muted-foreground/75 focus:border-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/10"
                  />
                </div>
              </div>
            )}
          </form.Field>

          <button
            type="submit"
            className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--ink)] px-4 text-[13px] font-bold text-[var(--ink-foreground)] transition hover:opacity-90 active:scale-[0.99]"
          >
            {contactSaved ? (
              <>
                <Check size={14} strokeWidth={2.5} aria-hidden="true" />
                <span>{t('contact.saved')}</span>
              </>
            ) : (
              <span>{t('contact.save')}</span>
            )}
          </button>
        </form>
      )}
    </section>
  );
}
