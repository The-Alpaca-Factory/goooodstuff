import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useForm, useSelector } from '@tanstack/react-form';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import { getNotificationsReturn } from '../../../shared/utils/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Link2,
  Loader2,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { storeSavedStudio } from '../../lib/hostQueries';
import { useAuthSession } from '../../store/auth';
import { useMyStudio, useOwnDbStudio } from '../../store/useMyStudio';
import {
  HostSignInPrompt,
  HostStudioOnboardingPrompt,
} from '../../components/host/HostDashboardNotices';
import { LoadingScreen } from '../../components/LoadingScreen';
import { BookedGuestContactSection } from '../../components/host/studioProfile/BookedGuestContactSection';
import { NeighborhoodPicker } from '../../components/host/studioProfile/NeighborhoodPicker';
import { TeachingCategoriesField } from '../../components/host/studioProfile/TeachingCategoriesField';
import { VerificationStatusSection } from '../../components/host/studioProfile/VerificationStatusSection';
import type { StudioVerificationStatus } from '../../../shared/types';
import { isPresetNeighborhood } from '../../utils/neighborhoods';
import { parseCustomCategories } from '../../utils/personalization';
import { getStatusBadgeConfig } from '../../utils/studioApplicationDisplay';
import {
  applyStudioProfileUpdateToUserProfile,
  buildInitialStudioProfileForm,
  getStudioVerificationNotice,
  normalizeStudioProfileInput,
  validateStudioProfileForm,
  type StudioProfileFormValues,
} from '../../utils/studioProfile';
import { clearSubmitErrors, toFormErrors } from '../../utils/tanstackForm';
import { useHostStudioTranslation } from '../../i18n/useHostStudioTranslation';
import { hostErrorText } from '../../i18n/hostText';
import { usePageTitle } from '../../hooks/usePageTitle';

interface StudioProfilePageValues extends StudioProfileFormValues {
  isOtherNeighborhood: boolean;
  customNeighborhood: string;
}

function buildPageValues(
  values: StudioProfileFormValues,
): StudioProfilePageValues {
  const isOtherNeighborhood = !isPresetNeighborhood(values.primaryNeighborhood);
  return {
    ...values,
    isOtherNeighborhood,
    customNeighborhood: isOtherNeighborhood ? values.primaryNeighborhood : '',
  };
}

// One form per User: typed text, errors and the loaded Studio never carry over to the next User
export default function HostStudioProfilePage() {
  const { user } = useAuthSession();
  return <StudioProfileForm key={user?.id ?? 'signed-out'} />;
}

function StudioProfileForm() {
  const notificationsReturn = getNotificationsReturn(useLocation().state);
  const { profile, updateStudioProfile } = useAppStore();
  const { user, authLoading } = useAuthSession();
  const dbStudio = useOwnDbStudio();
  const queryClient = useQueryClient();
  const { t } = useHostStudioTranslation();
  usePageTitle(t('profile.title'));

  const profileRef = useRef(profile);
  profileRef.current = profile;

  const { studio, formStudio, loading, error: loadError } = useMyStudio();

  const [submitError, setSubmitError] = useState<string | null>(null);
  // Stable on purpose: new defaultValues would replace the values of an untouched form on a later render
  const [defaultValues] = useState(() =>
    buildPageValues(buildInitialStudioProfileForm(profile, dbStudio)),
  );

  const form = useForm({
    defaultValues,
    validators: {
      onSubmit: ({ value }) => toFormErrors(validateStudioProfileForm(value)),
    },
    onSubmitInvalid: ({ value }) => focusFirstError(value),
    onSubmit: async ({ value, formApi }) => {
      const normalized = normalizeStudioProfileInput(value);
      const res = await updateStudioProfile(normalized);
      if (res.error) {
        setSubmitError(res.error);
        return;
      }

      if (res.studio && user) {
        await storeSavedStudio(queryClient, user.id, res.studio);
      }
      const savedProfile = res.studio
        ? profileRef.current
        : applyStudioProfileUpdateToUserProfile(profileRef.current, normalized);
      const { isOtherNeighborhood, customNeighborhood } = formApi.state.values;
      formApi.reset(
        {
          ...buildInitialStudioProfileForm(savedProfile, res.studio ?? null),
          isOtherNeighborhood,
          customNeighborhood,
        },
        { keepDefaultValues: true },
      );
    },
  });
  const saving = useSelector(form.store, (state) => state.isSubmitting);
  const isOtherNeighborhood = useSelector(
    form.store,
    (state) => state.values.isOtherNeighborhood,
  );
  const customNeighborhood = useSelector(
    form.store,
    (state) => state.values.customNeighborhood,
  );

  const customNeighborhoodInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const neighborhoodSectionRef = useRef<HTMLDivElement>(null);
  const googleMapsInputRef = useRef<HTMLInputElement>(null);

  // Late data fills each field on its own and skips the ones the Host typed in
  useEffect(() => {
    if (!formStudio) return;
    const values = buildPageValues(
      buildInitialStudioProfileForm(profileRef.current, formStudio),
    );
    for (const name of Object.keys(values) as Array<keyof typeof values>) {
      if (form.getFieldMeta(name)?.isDirty) continue;
      form.setFieldValue(name, values[name] as never, {
        dontUpdateMeta: true,
        dontValidate: true,
      });
    }
  }, [formStudio, form]);

  const needsAuth = !authLoading && !user;
  const activeStudio = studio;
  const hasStudio = Boolean(activeStudio);

  const verificationStatus: StudioVerificationStatus =
    activeStudio?.verification_status ?? 'unverified';
  const rejectionNote = activeStudio?.rejection_note;

  const statusBadge = {
    ...getStatusBadgeConfig(verificationStatus),
    label: t(`host:status.${verificationStatus}`),
  };
  const verificationNotice = getStudioVerificationNotice(
    verificationStatus,
    rejectionNote,
  );

  const scrollToField = (element: HTMLElement | null) =>
    element?.scrollIntoView({ behavior: 'smooth', block: 'center' });

  const focusFirstError = (values: StudioProfilePageValues) => {
    const errors = validateStudioProfileForm(values);
    if (errors.name) {
      scrollToField(nameInputRef.current);
      nameInputRef.current?.focus();
    } else if (errors.primaryNeighborhood) {
      if (values.isOtherNeighborhood) {
        scrollToField(customNeighborhoodInputRef.current);
        customNeighborhoodInputRef.current?.focus();
      } else {
        scrollToField(neighborhoodSectionRef.current);
      }
    } else if (errors.defaultGoogleMapsUrl) {
      scrollToField(googleMapsInputRef.current);
      googleMapsInputRef.current?.focus();
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (form.state.isSubmitting) return;
    setSubmitError(null);
    clearSubmitErrors(form);
    await form.handleSubmit();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="flex shrink-0 items-center justify-between border-b border-border/70 bg-background px-5 pb-3 pt-5">
        <Link
          to={notificationsReturn ? '/notifications' : '/host'}
          state={notificationsReturn ?? undefined}
          replace={Boolean(notificationsReturn)}
          aria-label={
            notificationsReturn
              ? t('profile.backToNotifications')
              : t('backToStudio')
          }
          className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
        >
          <ArrowLeft size={18} />
        </Link>

        <h1 className="gs-title text-[26px] text-foreground">
          {t('profile.title')}
        </h1>

        <span className="h-10 w-10 shrink-0" aria-hidden="true" />
      </header>

      {loading || authLoading ? (
        <LoadingScreen message={t('profile.loading')} />
      ) : needsAuth ? (
        <HostSignInPrompt />
      ) : loadError && !hasStudio ? (
        <div className="flex flex-1 flex-col items-center justify-center px-5 pb-10 text-center">
          <div
            role="alert"
            className="w-full rounded-3xl border border-destructive/30 bg-destructive/5 p-6 text-destructive"
          >
            <AlertCircle
              size={24}
              className="mx-auto mb-2.5"
              aria-hidden="true"
            />
            <p className="text-[14px] font-bold">
              {t('profile.loadFailedTitle')}
            </p>
            <p className="mt-1 text-[13px]">{hostErrorText(loadError)}</p>
            <Link
              to="/host"
              className="mt-4 inline-flex items-center justify-center rounded-full bg-[var(--ink)] px-5 py-2.5 text-[12px] font-bold text-[var(--ink-foreground)] transition hover:opacity-90"
            >
              {t('backToStudio')}
            </Link>
          </div>
        </div>
      ) : !hasStudio ? (
        <HostStudioOnboardingPrompt />
      ) : null}

      {/* Hidden, not unmounted, during a reload: a form.Field drops its error when it unmounts */}
      {hasStudio && !needsAuth && (
        <form
          hidden={loading || authLoading}
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="relative flex-1 space-y-5 overflow-y-auto px-5 pb-8 pt-5">
            {loadError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-[12.5px] font-medium text-destructive"
              >
                <AlertCircle
                  size={15}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{hostErrorText(loadError)}</span>
              </div>
            )}

            <VerificationStatusSection
              status={verificationStatus}
              rejectionNote={rejectionNote}
              statusBadge={statusBadge}
              verificationNotice={verificationNotice}
            />

            {submitError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-[12.5px] font-medium text-destructive"
              >
                <AlertCircle
                  size={15}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  {hostErrorText(submitError, t('profile.saveFailed'))}
                </span>
              </div>
            )}

            <form.Field name="name">
              {(field) => {
                const error = field.state.meta.errors[0];
                return (
                  <div>
                    <label
                      htmlFor="studio-profile-name"
                      className="mb-1.5 block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
                    >
                      {t('profile.name')}{' '}
                      <span className="text-destructive">*</span>
                    </label>
                    <input
                      ref={nameInputRef}
                      id="studio-profile-name"
                      type="text"
                      value={field.state.value}
                      onChange={(e) => {
                        const next = e.target.value;
                        // Blank text keeps the required error on screen
                        field.setValue(next, { dontValidate: !next.trim() });
                      }}
                      placeholder={t('profile.namePlaceholder')}
                      aria-invalid={Boolean(error)}
                      aria-describedby={
                        error ? 'studio-profile-name-error' : undefined
                      }
                      className={`h-13 w-full rounded-2xl border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:outline-none ${
                        error
                          ? 'border-destructive focus:border-destructive'
                          : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
                      }`}
                    />
                    {error && (
                      <p
                        id="studio-profile-name-error"
                        role="alert"
                        className="mt-1.5 text-[12.5px] font-medium text-destructive"
                      >
                        {hostErrorText(error)}
                      </p>
                    )}
                  </div>
                );
              }}
            </form.Field>

            <form.Field name="bio">
              {(field) => (
                <div>
                  <label
                    htmlFor="studio-profile-bio"
                    className="mb-1.5 block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
                  >
                    {t('profile.bio')}
                  </label>
                  <textarea
                    id="studio-profile-bio"
                    rows={4}
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    placeholder={t('profile.bioPlaceholder')}
                    className="w-full rounded-2xl border border-border bg-card px-3.5 py-3 text-[14px] leading-relaxed text-foreground placeholder:text-muted-foreground/80 transition focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
                  />
                </div>
              )}
            </form.Field>

            <section
              aria-label={t('profile.location')}
              className="space-y-4 rounded-3xl border border-border bg-secondary/30 p-4"
            >
              <div>
                <h2 className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                  <MapPin size={14} aria-hidden="true" />
                  <span>{t('profile.location')}</span>
                </h2>
                <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
                  {t('profile.locationHint')}
                </p>
              </div>

              <form.Field name="primaryNeighborhood">
                {(field) => (
                  <NeighborhoodPicker
                    sectionRef={neighborhoodSectionRef}
                    customInputRef={customNeighborhoodInputRef}
                    primaryNeighborhood={field.state.value}
                    isOtherNeighborhood={isOtherNeighborhood}
                    customNeighborhood={customNeighborhood}
                    error={
                      field.state.meta.errors[0]
                        ? hostErrorText(field.state.meta.errors[0])
                        : undefined
                    }
                    onSelectPreset={(presetName) => {
                      form.setFieldValue('isOtherNeighborhood', false);
                      field.handleChange(presetName);
                    }}
                    onSelectOther={() => {
                      form.setFieldValue('isOtherNeighborhood', true);
                      field.handleChange(customNeighborhood);
                      setTimeout(
                        () => customNeighborhoodInputRef.current?.focus(),
                        0,
                      );
                    }}
                    onCustomChange={(next) => {
                      form.setFieldValue('customNeighborhood', next);
                      field.setValue(next, { dontValidate: !next.trim() });
                    }}
                  />
                )}
              </form.Field>

              <form.Field name="defaultMeetingPoint">
                {(field) => (
                  <div>
                    <label
                      htmlFor="studio-profile-meeting-point"
                      className="mb-1.5 block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
                    >
                      {t('profile.venue')}
                    </label>
                    <input
                      id="studio-profile-meeting-point"
                      type="text"
                      value={field.state.value}
                      onChange={(e) => field.handleChange(e.target.value)}
                      placeholder={t('profile.venuePlaceholder')}
                      className="h-13 w-full rounded-2xl border border-border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
                    />
                  </div>
                )}
              </form.Field>

              <form.Field name="defaultGoogleMapsUrl">
                {(field) => {
                  const error = field.state.meta.errors[0];
                  return (
                    <div>
                      <label
                        htmlFor="studio-profile-google-maps-url"
                        className="mb-1.5 block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
                      >
                        {t('profile.mapsLink')}
                      </label>
                      <div className="relative">
                        <Link2
                          size={16}
                          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <input
                          ref={googleMapsInputRef}
                          id="studio-profile-google-maps-url"
                          type="url"
                          inputMode="url"
                          value={field.state.value}
                          onChange={(e) => field.handleChange(e.target.value)}
                          placeholder="https://maps.app.goo.gl/..."
                          aria-invalid={Boolean(error)}
                          aria-describedby={
                            error
                              ? 'studio-profile-google-maps-error'
                              : 'studio-profile-google-maps-hint'
                          }
                          className={`h-13 w-full rounded-2xl border bg-card pl-10 pr-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:outline-none ${
                            error
                              ? 'border-destructive focus:border-destructive'
                              : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
                          }`}
                        />
                      </div>
                      {error ? (
                        <p
                          id="studio-profile-google-maps-error"
                          role="alert"
                          className="mt-1.5 text-[12.5px] font-medium text-destructive"
                        >
                          {hostErrorText(error)}
                        </p>
                      ) : (
                        <p
                          id="studio-profile-google-maps-hint"
                          className="mt-1.5 text-[12px] text-muted-foreground"
                        >
                          {t('profile.mapsHint')}
                        </p>
                      )}
                    </div>
                  );
                }}
              </form.Field>

              <form.Field name="defaultMeetingNote">
                {(field) => (
                  <div>
                    <label
                      htmlFor="studio-profile-meeting-note"
                      className="mb-1.5 block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
                    >
                      {t('profile.note')}
                    </label>
                    <textarea
                      id="studio-profile-meeting-note"
                      rows={3}
                      value={field.state.value}
                      onChange={(e) => field.handleChange(e.target.value)}
                      placeholder={t('profile.notePlaceholder')}
                      className="w-full rounded-2xl border border-border bg-card px-3.5 py-3 text-[14px] leading-relaxed text-foreground placeholder:text-muted-foreground/80 transition focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
                    />
                  </div>
                )}
              </form.Field>
            </section>

            <form.Field name="hostContact">
              {(field) => (
                <BookedGuestContactSection
                  value={field.state.value}
                  onChange={field.handleChange}
                />
              )}
            </form.Field>

            <form.Field name="teachingCategories">
              {(field) => (
                <TeachingCategoriesField
                  selectedCategories={field.state.value}
                  onToggle={(category) =>
                    field.handleChange((prev) =>
                      prev.includes(category)
                        ? prev.filter((item) => item !== category)
                        : [...prev, category],
                    )
                  }
                />
              )}
            </form.Field>

            <form.Field name="customCategoriesText">
              {(field) => {
                const customPreview = parseCustomCategories(field.state.value);
                return (
                  <div>
                    <label
                      htmlFor="studio-profile-custom-categories"
                      className="mb-1.5 block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
                    >
                      {t('profile.specialties')}
                    </label>
                    <input
                      id="studio-profile-custom-categories"
                      type="text"
                      value={field.state.value}
                      onChange={(e) => field.handleChange(e.target.value)}
                      placeholder={t('profile.specialtiesPlaceholder')}
                      className="h-13 w-full rounded-2xl border border-border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
                    />
                    <p className="mt-1.5 text-[12px] text-muted-foreground">
                      {t('profile.specialtiesHint')}
                    </p>

                    {customPreview.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {customPreview.map((item) => (
                          <span
                            key={item}
                            className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-[11.5px] font-semibold text-foreground"
                          >
                            <Sparkles
                              size={11}
                              className="text-muted-foreground"
                              aria-hidden="true"
                            />
                            <span>{item}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              }}
            </form.Field>
          </div>

          <div className="shrink-0 border-t border-border/70 bg-background px-5 pb-8 pt-4">
            <button
              type="submit"
              disabled={saving}
              className="gs-btn w-full bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_7px_14px_rgba(0,220,60,0.18)] hover:brightness-95 disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2
                    size={17}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                  <span>{t('profile.saving')}</span>
                </>
              ) : (
                <span>{t('profile.save')}</span>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
