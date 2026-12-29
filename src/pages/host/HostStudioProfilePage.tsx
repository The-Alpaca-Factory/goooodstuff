import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { useForm, useSelector } from '@tanstack/react-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Loader2, Share2 } from 'lucide-react';
import {
  getNotificationsReturn,
  getStudioSchedulePath,
} from '../../../shared/utils/navigation';
import { useAppStore } from '../../store/appStore';
import { hostListingsQuery, storeSavedStudio } from '../../lib/hostQueries';
import { useAuthSession } from '../../store/auth';
import { useMyStudio, useOwnDbStudio } from '../../store/useMyStudio';
import {
  HostSignInPrompt,
  HostStudioOnboardingPrompt,
} from '../../components/host/HostDashboardNotices';
import { ScheduleShareSheet } from '../../components/host/ScheduleShareSheet';
import { ShareFallbackLink } from '../../components/host/ShareFallbackLink';
import { LoadingScreen } from '../../components/LoadingScreen';
import { useUploadTracker } from '../../components/host/useUploadTracker';
import { AddressAutocompleteField } from '../../components/host/studioProfile/AddressAutocompleteField';
import { HostMembersSection } from '../../components/host/studioProfile/HostMembersSection';
import { PhotoUploadCard } from '../../components/host/studioProfile/PhotoUploadCard';
import { SocialLinksField } from '../../components/host/studioProfile/SocialLinksField';
import { TeachingCategoriesField } from '../../components/host/studioProfile/TeachingCategoriesField';
import { VerificationStatusSection } from '../../components/host/studioProfile/VerificationStatusSection';
import type { StudioVerificationStatus } from '../../../shared/types';
import {
  STUDIO_BIO_MAX_LENGTH,
  buildInitialStudioProfileForm,
  normalizeStudioProfileInput,
  validateStudioProfileForm,
  type StudioProfileFormValues,
} from '../../utils/studioProfile';
import { clearSubmitErrors, toFormErrors } from '../../utils/tanstackForm';
import { canShareStudioSchedule } from '../../utils/listingSchedule';
import { useHostDashboardTranslation } from '../../i18n/useHostDashboardTranslation';
import { useHostStudioTranslation } from '../../i18n/useHostStudioTranslation';
import { hostErrorText } from '../../i18n/hostText';
import { usePageTitle } from '../../hooks/usePageTitle';
import { useShareSchedule } from '../../hooks/useShareSchedule';

type StudioProfileTab = 'studio' | 'host';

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
  const { t: tDashboard } = useHostDashboardTranslation();
  usePageTitle(t('profile.title'));
  const { share, fallback } = useShareSchedule();

  const profileRef = useRef(profile);
  profileRef.current = profile;

  const { studio, formStudio, loading, error: loadError } = useMyStudio();
  const userId = user?.id ?? '';
  const listingsQuery = useQuery({
    ...hostListingsQuery(userId),
    enabled: !authLoading && Boolean(user),
  });
  const listings = listingsQuery.data?.listings ?? [];

  const [shareOpen, setShareOpen] = useState(false);
  const closeShareSheet = useCallback(() => setShareOpen(false), []);
  const { isUploading, runningRef, startUpload } = useUploadTracker();

  const [activeTab, setActiveTab] = useState<StudioProfileTab>('studio');
  const activeTabRef = useRef<StudioProfileTab>(activeTab);
  activeTabRef.current = activeTab;
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Stable on purpose: new defaultValues would replace the values of an untouched form on a later render
  const [defaultValues] = useState<StudioProfileFormValues>(() =>
    buildInitialStudioProfileForm(dbStudio, profile.name),
  );

  const nameInputRef = useRef<HTMLInputElement>(null);
  const bioInputRef = useRef<HTMLTextAreaElement>(null);
  const socialLinkInputRef = useRef<HTMLInputElement>(null);
  const hostsSectionRef = useRef<HTMLDivElement>(null);

  const scrollToField = (element: HTMLElement | null) =>
    element?.scrollIntoView({ behavior: 'smooth', block: 'center' });

  const focusInTab = (targetTab: StudioProfileTab, run: () => void) => {
    if (activeTabRef.current === targetTab) {
      run();
      return;
    }
    setActiveTab(targetTab);
    requestAnimationFrame(run);
  };

  const focusFirstError = (values: StudioProfileFormValues) => {
    const errors = validateStudioProfileForm(values);
    if (errors.name) {
      focusInTab('studio', () => {
        scrollToField(nameInputRef.current);
        nameInputRef.current?.focus();
      });
    } else if (errors.bio) {
      focusInTab('studio', () => {
        scrollToField(bioInputRef.current);
        bioInputRef.current?.focus();
      });
    } else if (errors.socialLinks) {
      focusInTab('studio', () => {
        scrollToField(socialLinkInputRef.current);
        socialLinkInputRef.current?.focus();
      });
    } else if (errors.hosts) {
      focusInTab('host', () => {
        scrollToField(hostsSectionRef.current);
      });
    }
  };

  const form = useForm({
    defaultValues,
    validators: {
      onSubmit: ({ value }) => toFormErrors(validateStudioProfileForm(value)),
    },
    onSubmitInvalid: ({ value }) => focusFirstError(value),
    onSubmit: async ({ value, formApi }) => {
      setIsSaving(true);
      try {
        const normalized = normalizeStudioProfileInput(value);
        const res = await updateStudioProfile(normalized);
        if (res.error) {
          setSubmitError(res.error);
          return;
        }

        if (res.studio && user) {
          await storeSavedStudio(queryClient, user.id, res.studio);
        }

        const resetValues: StudioProfileFormValues = res.studio
          ? buildInitialStudioProfileForm(res.studio, profileRef.current.name)
          : {
              photoUrl: normalized.photoUrl ?? '',
              name: normalized.name,
              bio: normalized.bio,
              address: normalized.address,
              primaryNeighborhood: normalized.primaryNeighborhood,
              lineOfficialAccount: normalized.lineOfficialAccount ?? '',
              socialLinks:
                normalized.socialLinks.length > 0
                  ? normalized.socialLinks
                  : [''],
              teachingCategories: normalized.teachingCategories,
              hosts:
                normalized.hosts.length > 0
                  ? normalized.hosts
                  : buildInitialStudioProfileForm(null, profileRef.current.name)
                      .hosts,
            };
        formApi.reset(resetValues, { keepDefaultValues: true });
      } finally {
        setIsSaving(false);
      }
    },
  });

  const isSubmitting = useSelector(form.store, (state) => state.isSubmitting);
  const saveDisabled = isSubmitting || isSaving || isUploading;

  // Late data fills each field on its own and skips the ones the Host typed in
  useEffect(() => {
    if (!formStudio) return;
    const values = buildInitialStudioProfileForm(
      formStudio,
      profileRef.current.name,
    );
    for (const name of Object.keys(values) as Array<keyof typeof values>) {
      if (form.getFieldMeta(name)?.isDirty) continue;
      form.setFieldValue(name, values[name] as never, {
        dontUpdateMeta: true,
        dontValidate: true,
      });
    }
  }, [formStudio, form]);

  const guardedStartUpload = () => {
    if (isSaving || form.state.isSubmitting) return null;
    return startUpload();
  };

  const needsAuth = !authLoading && !user;
  const activeStudio = studio;
  const hasStudio = Boolean(activeStudio);
  const studioSlug = activeStudio?.slug ?? '';
  const studioId = activeStudio?.id ?? '';
  const canShareSchedule =
    !loading &&
    !authLoading &&
    !needsAuth &&
    Boolean(studioSlug) &&
    Boolean(studioId) &&
    Boolean(userId) &&
    canShareStudioSchedule(listings, activeStudio?.verification_status);
  const studioSchedulePath = studioSlug
    ? getStudioSchedulePath(studioSlug)
    : '';

  const verificationStatus: StudioVerificationStatus =
    activeStudio?.verification_status ?? 'unverified';
  const rejectionNote = activeStudio?.rejection_note;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (form.state.isSubmitting || isSaving || runningRef.current > 0) return;
    setSubmitError(null);
    clearSubmitErrors(form);
    await form.handleSubmit();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="flex shrink-0 items-center justify-between border-b border-border bg-background px-5 pb-3 pt-5">
        <Link
          to={notificationsReturn ? '/notifications' : '/host'}
          state={notificationsReturn ?? undefined}
          replace={Boolean(notificationsReturn)}
          aria-label={
            notificationsReturn
              ? t('profile.backToNotifications')
              : t('backToStudio')
          }
          className="flex h-[44px] w-[44px] items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
        >
          <ArrowLeft size={18} aria-hidden="true" />
        </Link>

        <h1 className="gs-title text-[26px] leading-[27px] tracking-[-0.26px] text-foreground">
          {t('profile.title')}
        </h1>

        {canShareSchedule ? (
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            aria-label={tDashboard('shareStudioSchedule')}
            className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
          >
            <Share2 size={18} aria-hidden="true" />
          </button>
        ) : (
          <span className="h-[44px] w-[44px] shrink-0" aria-hidden="true" />
        )}
      </header>

      {fallback?.path === studioSchedulePath && (
        <div className="shrink-0 px-5 pb-2">
          <ShareFallbackLink url={fallback.url} />
        </div>
      )}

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
              className="mt-4 inline-flex items-center justify-center rounded-full bg-ink px-5 py-2.5 text-[12px] font-bold text-ink-foreground transition hover:opacity-90"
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
            />

            <div
              role="tablist"
              aria-label={t('profile.title')}
              className="flex h-[52px] items-center rounded-full border border-border bg-secondary p-1"
            >
              <button
                type="button"
                role="tab"
                id="studio-tab-about-studio"
                aria-selected={activeTab === 'studio'}
                aria-controls="studio-panel-about-studio"
                onClick={() => setActiveTab('studio')}
                className={`min-h-[44px] flex-1 cursor-pointer rounded-full text-sm font-semibold transition ${
                  activeTab === 'studio'
                    ? 'bg-ink text-ink-foreground'
                    : 'text-foreground/80 hover:text-foreground'
                }`}
              >
                {t('profile.tabs.studio')}
              </button>
              <button
                type="button"
                role="tab"
                id="studio-tab-about-host"
                aria-selected={activeTab === 'host'}
                aria-controls="studio-panel-about-host"
                onClick={() => setActiveTab('host')}
                className={`min-h-[44px] flex-1 cursor-pointer rounded-full text-sm font-semibold transition ${
                  activeTab === 'host'
                    ? 'bg-ink text-ink-foreground'
                    : 'text-foreground/80 hover:text-foreground'
                }`}
              >
                {t('profile.tabs.host')}
              </button>
            </div>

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

            {/* Both tab panels stay mounted so form.Field never drops errors across tab switches */}
            <div
              id="studio-panel-about-studio"
              role="tabpanel"
              aria-labelledby="studio-tab-about-studio"
              hidden={activeTab !== 'studio'}
              className="space-y-5"
            >
              <form.Field name="photoUrl">
                {(field) => (
                  <PhotoUploadCard
                    photoUrl={field.state.value}
                    ownerId={user?.id}
                    variant="studio"
                    title={t('profile.studioPhoto.title')}
                    emptyHint={t('profile.studioPhoto.emptyHint')}
                    selectedHint={t('profile.studioPhoto.selectedHint')}
                    uploadLabel={t('profile.studioPhoto.upload')}
                    changeLabel={t('profile.studioPhoto.change')}
                    uploadingLabel={t('profile.studioPhoto.uploading')}
                    startUpload={guardedStartUpload}
                    disabled={isSaving || isSubmitting}
                    onUploaded={(url) => field.handleChange(url)}
                  />
                )}
              </form.Field>

              <form.Field name="name">
                {(field) => {
                  const error = field.state.meta.errors[0];
                  return (
                    <div>
                      <label
                        htmlFor="studio-profile-name"
                        className="mb-1.5 block text-[13px] font-semibold text-foreground"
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
                        className={`h-[48px] w-full rounded-[16px] border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:outline-none ${
                          error
                            ? 'border-destructive focus:border-destructive'
                            : 'border-border focus:border-2 focus:border-ink/60'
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
                {(field) => {
                  const error = field.state.meta.errors[0];
                  const bioLength = field.state.value.length;
                  const bioOverLimit = bioLength > STUDIO_BIO_MAX_LENGTH;
                  return (
                    <div>
                      <label
                        htmlFor="studio-profile-bio"
                        className="mb-1.5 block text-[13px] font-semibold text-foreground"
                      >
                        {t('profile.bio')}
                      </label>
                      <div className="relative">
                        <textarea
                          ref={bioInputRef}
                          id="studio-profile-bio"
                          value={field.state.value}
                          onChange={(e) => field.handleChange(e.target.value)}
                          placeholder={t('profile.bioPlaceholder')}
                          aria-invalid={Boolean(error) || bioOverLimit}
                          aria-describedby={
                            error ? 'studio-profile-bio-error' : undefined
                          }
                          className={`min-h-[120px] w-full resize-none rounded-[16px] border bg-card px-3.5 pb-7 pt-3 text-[14px] leading-relaxed text-foreground placeholder:text-muted-foreground/80 transition focus:outline-none ${
                            error || bioOverLimit
                              ? 'border-destructive focus:border-destructive'
                              : 'border-border focus:border-2 focus:border-ink/60'
                          }`}
                        />
                        <span
                          className={`pointer-events-none absolute bottom-2.5 right-3.5 text-[11px] font-medium tabular-nums ${
                            bioOverLimit
                              ? 'text-destructive'
                              : 'text-muted-foreground'
                          }`}
                        >
                          {bioLength}/{STUDIO_BIO_MAX_LENGTH}
                        </span>
                      </div>
                      {error && (
                        <p
                          id="studio-profile-bio-error"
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

              <form.Field name="address">
                {(field) => (
                  <AddressAutocompleteField
                    label={t('profile.address')}
                    placeholder={t('profile.addressPlaceholder')}
                    searchingLabel={t('profile.addressSearching')}
                    noResultsLabel={t('profile.addressNoResults')}
                    value={field.state.value}
                    onChange={field.handleChange}
                  />
                )}
              </form.Field>

              <form.Field name="lineOfficialAccount">
                {(field) => (
                  <div>
                    <label
                      htmlFor="studio-profile-line-oa"
                      className="mb-1.5 block text-[13px] font-semibold text-foreground"
                    >
                      {t('profile.lineOa')}
                    </label>
                    <input
                      id="studio-profile-line-oa"
                      type="text"
                      value={field.state.value}
                      onChange={(e) => field.handleChange(e.target.value)}
                      placeholder={t('profile.lineOaPlaceholder')}
                      className="h-[48px] w-full rounded-[16px] border border-border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:border-2 focus:border-ink/60 focus:outline-none"
                    />
                  </div>
                )}
              </form.Field>

              <form.Field name="socialLinks">
                {(field) => {
                  const error = field.state.meta.errors[0];
                  return (
                    <SocialLinksField
                      links={field.state.value}
                      inputRef={socialLinkInputRef}
                      error={error ? hostErrorText(error) : undefined}
                      onChange={field.handleChange}
                    />
                  );
                }}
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
            </div>

            <div
              ref={hostsSectionRef}
              id="studio-panel-about-host"
              role="tabpanel"
              aria-labelledby="studio-tab-about-host"
              hidden={activeTab !== 'host'}
            >
              <form.Field name="hosts">
                {(field) => {
                  const error = field.state.meta.errors[0];
                  return (
                    <HostMembersSection
                      hosts={field.state.value}
                      ownerId={user?.id}
                      startUpload={guardedStartUpload}
                      disabled={isSaving || isSubmitting}
                      error={error ? hostErrorText(error) : undefined}
                      onChange={field.handleChange}
                    />
                  );
                }}
              </form.Field>
            </div>
          </div>

          <div className="sticky bottom-0 shrink-0 border-t border-border bg-background px-5 pb-8 pt-4">
            <button
              type="submit"
              disabled={saveDisabled}
              className="inline-flex h-[56px] w-full cursor-pointer items-center justify-center gap-2 rounded-[24px] bg-brand text-[15px] font-bold uppercase tracking-[1.2px] text-brand-foreground shadow-[0_7px_14px_0_rgba(0,220,60,0.18)] transition hover:brightness-95 active:scale-[0.985] disabled:pointer-events-none disabled:opacity-50"
            >
              {isSubmitting || isSaving ? (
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

      {shareOpen && canShareSchedule && (
        <ScheduleShareSheet
          slug={studioSlug}
          studioId={studioId}
          userId={userId}
          onShareLink={() =>
            void share('studio', activeStudio?.name ?? '', studioSchedulePath)
          }
          onClose={closeShareSheet}
        />
      )}
    </div>
  );
}
