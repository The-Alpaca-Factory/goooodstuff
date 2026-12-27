import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useForm } from '@tanstack/react-form';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  LogIn,
  Mail,
  MessageCircle,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useProfileTranslation } from '../i18n/useProfileTranslation';
import { useAppStore } from '../store/appStore';
import { useAccount, useAuthSession } from '../store/auth';
import { LoadingScreen } from '../components/LoadingScreen';
import { ProfileLoadError } from '../components/profile/ProfileLoadError';
import { requiresUserSignIn } from '../utils/authStatus';
import { readStoredAuthUserId } from '../lib/storedAuthUser';
import {
  buildContactDetailsUpdate,
  extractContactFormValues,
  validateContactDetailsForm,
  type ContactDetailsFormValues,
} from '../utils/profileDetails';
import { clearSubmitErrors, toFormErrors } from '../utils/tanstackForm';
import { usePageTitle } from '../hooks/usePageTitle';
import type { UserProfile } from '../../shared/types';

export interface ContactDetailsFormProps {
  profile: UserProfile;
  updateProfile: (patch: Partial<UserProfile>) => void;
  showToast: (message: string) => void;
  onSaved?: () => void;
}

export function ContactDetailsForm({
  profile,
  updateProfile,
  showToast,
  onSaved,
}: ContactDetailsFormProps) {
  const { t } = useProfileTranslation();
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const [saving, setSaving] = useState(false);

  // Stable on purpose: new defaultValues would replace the values of an untouched form on a later render
  const [defaultValues] = useState<ContactDetailsFormValues>(() =>
    extractContactFormValues(profile),
  );

  const form = useForm({
    defaultValues,
    validators: {
      onSubmit: ({ value }) => toFormErrors(validateContactDetailsForm(value)),
    },
    onSubmit: ({ value }) => {
      setSaving(true);
      try {
        const update = buildContactDetailsUpdate(profileRef.current, value);
        const nextValues = extractContactFormValues({
          name: update.name ?? profileRef.current.name,
          phone: update.phone ?? '',
          contact: update.contact,
          email: update.email ?? profileRef.current.email,
        });
        // Marks the fields as unchanged, so they follow the saved values again
        form.reset(nextValues, { keepDefaultValues: true });
        updateProfile(update);
        showToast(t('contact.savedToast'));
        onSaved?.();
      } finally {
        setSaving(false);
      }
    },
  });

  const userIdRef = useRef(profile.id);
  useEffect(() => {
    const previousUserId = userIdRef.current;
    userIdRef.current = profile.id;
    const saved = extractContactFormValues({
      name: profile.name,
      phone: profile.phone,
      contact: profile.contact,
      email: profile.email,
    });

    // An id that appears is the same User's profile loading late, so typed text stays
    if (previousUserId && previousUserId !== profile.id) {
      form.reset(saved, { keepDefaultValues: true });
      return;
    }
    for (const field of ['name', 'phone', 'lineId', 'email'] as const) {
      // Not isTouched: a submit marks every field as touched
      if (form.getFieldMeta(field)?.isDirty) continue;
      form.setFieldValue(field, saved[field], { dontUpdateMeta: true });
    }
  }, [
    form,
    profile.id,
    profile.name,
    profile.phone,
    profile.contact,
    profile.email,
  ]);

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    e.stopPropagation();
    clearSubmitErrors(form);
    void form.handleSubmit();
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex-1 space-y-5 overflow-y-auto px-5 pb-6 pt-2">
        <div className="flex items-center gap-2.5 rounded-2xl bg-secondary px-3.5 py-3">
          <ShieldCheck
            size={16}
            strokeWidth={2}
            aria-hidden="true"
            className="shrink-0 text-success"
          />
          <p className="min-w-0 flex-1 text-[12px] font-medium leading-[17px] text-foreground/80">
            {t('contact.privacyNote')}
          </p>
        </div>

        <form.Field name="name">
          {(field) => (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="profile-display-name"
                  className="text-[12px] font-bold leading-4 text-foreground"
                >
                  {t('contact.name')}
                </label>
              </div>
              <div className="relative flex items-center">
                <User
                  size={16}
                  strokeWidth={1.9}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 text-muted-foreground"
                />
                <input
                  id="profile-display-name"
                  type="text"
                  autoComplete="name"
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  placeholder={t('contact.namePlaceholder')}
                  className="h-12 w-full rounded-xl border border-border bg-background pl-10 pr-3.5 text-[16px] font-medium leading-[22px] text-foreground placeholder:text-muted-foreground/75 focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10"
                />
              </div>
              <p className="text-[11px] leading-[15px] text-muted-foreground">
                {t('contact.nameHelper')}
              </p>
            </div>
          )}
        </form.Field>

        <form.Field name="phone">
          {(field) => (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="profile-phone"
                  className="text-[12px] font-bold leading-4 text-foreground"
                >
                  {t('contact.phone')}
                </label>
              </div>
              <div className="relative flex items-center">
                <Phone
                  size={16}
                  strokeWidth={1.9}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 text-muted-foreground"
                />
                <input
                  id="profile-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  placeholder={t('contact.phonePlaceholder')}
                  className="h-12 w-full rounded-xl border border-border bg-background pl-10 pr-3.5 text-[16px] font-medium leading-[22px] text-foreground placeholder:text-muted-foreground/75 focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10"
                />
              </div>
              <p className="text-[11px] leading-[15px] text-muted-foreground">
                {t('contact.phoneHelper')}
              </p>
            </div>
          )}
        </form.Field>

        <form.Field name="lineId">
          {(field) => (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="profile-line-id"
                  className="text-[12px] font-bold leading-4 text-foreground"
                >
                  {t('contact.lineId')}
                </label>
                <span className="text-[11px] font-medium leading-[15px] text-muted-foreground">
                  {t('contact.optional')}
                </span>
              </div>
              <div className="relative flex items-center">
                <MessageCircle
                  size={16}
                  strokeWidth={1.9}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 text-muted-foreground"
                />
                <input
                  id="profile-line-id"
                  type="text"
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  placeholder={t('contact.lineIdPlaceholder')}
                  className="h-12 w-full rounded-xl border border-border bg-background pl-10 pr-3.5 text-[16px] font-medium leading-[22px] text-foreground placeholder:text-muted-foreground/75 focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10"
                />
              </div>
            </div>
          )}
        </form.Field>

        <form.Field name="email">
          {(field) => {
            const error = field.state.meta.errors[0];
            return (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="profile-email"
                    className="text-[12px] font-bold leading-4 text-foreground"
                  >
                    {t('contact.email')}
                  </label>
                </div>
                <div className="relative flex items-center">
                  <Mail
                    size={16}
                    strokeWidth={1.9}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 text-muted-foreground"
                  />
                  <input
                    id="profile-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    placeholder={t('contact.emailPlaceholder')}
                    aria-invalid={Boolean(error)}
                    className="h-12 w-full rounded-xl border border-border bg-background pl-10 pr-3.5 text-[16px] font-medium leading-[22px] text-foreground placeholder:text-muted-foreground/75 focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 aria-invalid:border-destructive"
                  />
                </div>
                {error ? (
                  <p
                    role="alert"
                    className="flex items-center gap-1.5 text-[12px] font-medium text-destructive"
                  >
                    <AlertCircle
                      size={13}
                      aria-hidden="true"
                      className="shrink-0"
                    />
                    <span>{String(error)}</span>
                  </p>
                ) : (
                  <p className="text-[11px] leading-[15px] text-muted-foreground">
                    {t('contact.emailHelper')}
                  </p>
                )}
              </div>
            );
          }}
        </form.Field>
      </div>

      <div className="shrink-0 border-t border-border bg-background px-5 pb-7 pt-3.5">
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <button
              type="submit"
              disabled={saving || isSubmitting}
              className="flex h-12 w-full cursor-pointer items-center justify-center rounded-2xl bg-ink px-4 text-[14px] font-bold text-ink-foreground transition hover:opacity-90 active:scale-[0.99] disabled:pointer-events-none disabled:opacity-50"
            >
              {t('contact.saveChanges')}
            </button>
          )}
        </form.Subscribe>
      </div>
    </form>
  );
}

export default function ProfileContactPage() {
  const { profile, updateProfile, showToast } = useAppStore();
  const { authLoading, user } = useAuthSession();
  const { profileStatus, retryProfile } = useAccount();
  const navigate = useNavigate();
  const { t } = useProfileTranslation();

  usePageTitle(t('contact.sectionLabel'));

  const requiresSignIn = requiresUserSignIn({
    authLoading,
    hasSupabaseUser: Boolean(user),
  });

  // Before the first session read, only the saved session tells whose the stored profile is
  const foreignProfile =
    Boolean(profile.id) && profile.id !== (user?.id ?? readStoredAuthUserId());

  // The store keeps the placeholder profile until its hydration effect has run for this User
  const showLoading =
    !requiresSignIn &&
    (foreignProfile ||
      profileStatus === 'loading' ||
      (profileStatus === 'ready' && Boolean(user) && profile.id !== user?.id));

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="flex shrink-0 items-center justify-between px-5 pb-3 pt-5">
        <Link
          to="/profile"
          aria-label={t('common:back')}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-secondary/80 active:scale-95"
        >
          <ArrowLeft size={20} strokeWidth={2} aria-hidden="true" />
        </Link>
        <h1 className="gs-title text-[26px] leading-[28px] text-foreground">
          {t('contact.sectionLabel')}
        </h1>
        <div className="h-11 w-11 shrink-0" aria-hidden="true" />
      </header>

      {showLoading ? (
        <LoadingScreen message={t('loading')} />
      ) : profileStatus === 'failed' ? (
        <ProfileLoadError onRetry={retryProfile} />
      ) : requiresSignIn ? (
        <div className="flex flex-1 flex-col px-5 pt-4">
          <div className="rounded-3xl border border-border bg-card p-5">
            <p className="text-[15px] font-bold text-foreground">
              {t('contact.signInTitle')}
            </p>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {t('contact.signInBody')}
            </p>
            <Link
              to="/login?redirect=%2Fprofile%2Fcontact"
              state={{ from: '/profile/contact' }}
              className="gs-btn mt-5 w-full bg-brand text-brand-foreground shadow-sm hover:opacity-95"
            >
              <LogIn size={15} strokeWidth={2.2} aria-hidden="true" />
              <span>{t('common:signInOrCreate')}</span>
            </Link>
          </div>
        </div>
      ) : (
        <ContactDetailsForm
          profile={profile}
          updateProfile={updateProfile}
          showToast={showToast}
          onSaved={() => navigate('/profile')}
        />
      )}
    </div>
  );
}
