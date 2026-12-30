import { useEffect, useRef, useState } from 'react';
import { useForm } from '@tanstack/react-form';
import type { StudioRow } from '../../../lib/supabase';
import {
  submitHostApplication,
  updateStudioProfile,
} from '../../../services/studioService';
import {
  STUDIO_BIO_MAX_LENGTH,
  buildInitialStudioProfileForm,
  normalizeStudioProfileInput,
  validateStudioProfileForm,
  type StudioProfileFormValues,
} from '../../../utils/studioProfile';
import { clearSubmitErrors, toFormErrors } from '../../../utils/tanstackForm';
import { useHostStudioTranslation } from '../../../i18n/useHostStudioTranslation';
import { hostErrorText } from '../../../i18n/hostText';
import { useUploadTracker } from '../useUploadTracker';
import { AddressAutocompleteField } from '../studioProfile/AddressAutocompleteField';
import { HostMembersSection } from '../studioProfile/HostMembersSection';
import { PhotoUploadCard } from '../studioProfile/PhotoUploadCard';
import { SocialLinksField } from '../studioProfile/SocialLinksField';
import { TeachingCategoriesField } from '../studioProfile/TeachingCategoriesField';
import { WizardActions } from './WizardActions';
import { WizardHeader, type WizardSaveStatus } from './WizardHeader';

type StudioGateTab = 'studio' | 'host';

export interface CompleteStudioProfileStepProps {
  studio: StudioRow | null | undefined;
  userId: string;
  fallbackOwnerName?: string;
  onComplete: (savedStudio: StudioRow) => void | Promise<void>;
  onCancel: () => void;
}

export function CompleteStudioProfileStep({
  studio,
  userId,
  fallbackOwnerName,
  onComplete,
  onCancel,
}: CompleteStudioProfileStepProps) {
  const { t } = useHostStudioTranslation();
  const { isUploading, runningRef, startUpload } = useUploadTracker();

  const [activeTab, setActiveTab] = useState<StudioGateTab>('studio');
  const activeTabRef = useRef<StudioGateTab>(activeTab);
  activeTabRef.current = activeTab;

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const exitAfterSaveRef = useRef(false);

  const fallbackOwnerNameRef = useRef(fallbackOwnerName);
  fallbackOwnerNameRef.current = fallbackOwnerName;

  const nameInputRef = useRef<HTMLInputElement>(null);
  const bioInputRef = useRef<HTMLTextAreaElement>(null);
  const socialLinkInputRef = useRef<HTMLInputElement>(null);
  const hostsSectionRef = useRef<HTMLDivElement>(null);

  const [defaultValues] = useState<StudioProfileFormValues>(() =>
    buildInitialStudioProfileForm(studio, fallbackOwnerName),
  );

  const scrollToField = (element: HTMLElement | null) =>
    element?.scrollIntoView({ behavior: 'smooth', block: 'center' });

  const focusInTab = (targetTab: StudioGateTab, run: () => void) => {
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
    onSubmitInvalid: ({ value }) => {
      exitAfterSaveRef.current = false;
      focusFirstError(value);
    },
    onSubmit: async ({ value }) => {
      const shouldExit = exitAfterSaveRef.current;
      exitAfterSaveRef.current = false;
      setIsSaving(true);
      try {
        const normalized = normalizeStudioProfileInput(value);
        const res = studio
          ? await updateStudioProfile(userId, normalized)
          : await submitHostApplication(userId, normalized);
        if (res.error || !res.studio) {
          setSubmitError(res.error ?? t('profile.saveFailed'));
          return;
        }
        if (shouldExit) {
          onCancel();
          return;
        }
        await onComplete(res.studio);
      } finally {
        setIsSaving(false);
      }
    },
  });

  useEffect(() => {
    if (!studio) return;
    const values = buildInitialStudioProfileForm(
      studio,
      fallbackOwnerNameRef.current,
    );
    for (const name of Object.keys(values) as Array<keyof typeof values>) {
      if (form.getFieldMeta(name)?.isDirty) continue;
      form.setFieldValue(name, values[name] as never, {
        dontUpdateMeta: true,
        dontValidate: true,
      });
    }
  }, [studio, form]);

  const guardedStartUpload = () => {
    if (isSaving || form.state.isSubmitting) return null;
    return startUpload();
  };

  const handleContinue = async () => {
    if (form.state.isSubmitting || isSaving || runningRef.current > 0) return;
    exitAfterSaveRef.current = false;
    setSubmitError(null);
    clearSubmitErrors(form);
    await form.handleSubmit();
  };

  const handleSaveAndExit = async () => {
    if (form.state.isSubmitting || isSaving || runningRef.current > 0) return;
    if (!form.state.values.name.trim()) {
      onCancel();
      return;
    }
    exitAfterSaveRef.current = true;
    setSubmitError(null);
    clearSubmitErrors(form);
    await form.handleSubmit();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => {
          const saveStatus: WizardSaveStatus =
            isSaving || isSubmitting ? 'saving' : studio ? 'saved' : 'draft';
          return (
            <WizardHeader
              isEditMode={false}
              activeStep="about"
              includeHostProfile={false}
              hideStepper={true}
              saveStatus={saveStatus}
              isSaving={isSaving || isSubmitting}
              isUploading={isUploading}
              onBack={onCancel}
              onSaveAndExit={() => void handleSaveAndExit()}
            />
          );
        }}
      </form.Subscribe>

      <div
        role="region"
        aria-label={t('completeGate.formArea')}
        className="relative flex-1 overflow-y-auto px-5 pt-5 pb-8"
      >
        <div className="flex flex-col gap-6">
          <div className="rounded-[8px] bg-slate-50 p-3">
            <h2 className="gs-title text-[24px] leading-snug text-foreground">
              {t('completeGate.introTitle')}
            </h2>
          </div>

          <div
            role="tablist"
            aria-label={t('profile.title')}
            className="flex h-[52px] items-center rounded-full border border-border bg-secondary p-1"
          >
            <button
              type="button"
              role="tab"
              id="complete-studio-tab-studio"
              aria-selected={activeTab === 'studio'}
              aria-controls="complete-studio-panel-studio"
              onClick={() => setActiveTab('studio')}
              className={`min-h-[44px] flex-1 cursor-pointer rounded-full px-3 text-sm font-semibold transition ${
                activeTab === 'studio'
                  ? 'bg-ink text-ink-foreground'
                  : 'text-slate-700 hover:text-foreground'
              }`}
            >
              {t('profile.tabs.studio')}
            </button>
            <button
              type="button"
              role="tab"
              id="complete-studio-tab-host"
              aria-selected={activeTab === 'host'}
              aria-controls="complete-studio-panel-host"
              onClick={() => setActiveTab('host')}
              className={`min-h-[44px] flex-1 cursor-pointer rounded-full px-3 text-sm font-semibold transition ${
                activeTab === 'host'
                  ? 'bg-ink text-ink-foreground'
                  : 'text-slate-700 hover:text-foreground'
              }`}
            >
              {t('profile.tabs.host')}
            </button>
          </div>

          {/* Both tab panels stay mounted so form.Field preserves values and errors across tab switches */}
          <div
            id="complete-studio-panel-studio"
            role="tabpanel"
            aria-labelledby="complete-studio-tab-studio"
            hidden={activeTab !== 'studio'}
            className="flex flex-col gap-6"
          >
            <form.Field name="photoUrl">
              {(field) => (
                <PhotoUploadCard
                  photoUrl={field.state.value}
                  ownerId={userId || undefined}
                  variant="studio"
                  title={t('profile.studioPhoto.title')}
                  emptyHint={t('profile.studioPhoto.emptyHint')}
                  selectedHint={t('profile.studioPhoto.selectedHint')}
                  uploadLabel={t('profile.studioPhoto.upload')}
                  changeLabel={t('profile.studioPhoto.change')}
                  uploadingLabel={t('profile.studioPhoto.uploading')}
                  startUpload={guardedStartUpload}
                  disabled={isSaving}
                  onUploaded={(url) => field.handleChange(url)}
                />
              )}
            </form.Field>

            <div className="flex flex-col gap-3">
              <form.Field name="name">
                {(field) => {
                  const error = field.state.meta.errors[0];
                  return (
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="complete-studio-name"
                        className="text-[14px] font-medium leading-[18px] text-foreground"
                      >
                        {t('profile.name')}
                      </label>
                      <input
                        ref={nameInputRef}
                        id="complete-studio-name"
                        type="text"
                        value={field.state.value}
                        onChange={(e) => {
                          const next = e.target.value;
                          field.setValue(next, { dontValidate: !next.trim() });
                        }}
                        placeholder={t('profile.namePlaceholder')}
                        aria-invalid={Boolean(error)}
                        aria-describedby={
                          error ? 'complete-studio-name-error' : undefined
                        }
                        className={`h-12 w-full rounded-[16px] border bg-background px-4 text-[14px] leading-[21px] text-foreground placeholder:text-muted-foreground focus:outline-none ${
                          error
                            ? 'border-destructive focus:border-destructive'
                            : 'border-border focus:border-ink'
                        }`}
                      />
                      {error && (
                        <p
                          id="complete-studio-name-error"
                          role="alert"
                          className="text-[12px] font-medium text-destructive"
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
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="complete-studio-bio"
                        className="text-[14px] font-medium leading-[18px] text-foreground"
                      >
                        {t('profile.bio')}
                      </label>
                      <div
                        className={`flex min-h-[120px] flex-col justify-between rounded-[16px] border bg-background px-4 py-3 transition-colors ${
                          error || bioOverLimit
                            ? 'border-destructive focus-within:border-destructive'
                            : 'border-border focus-within:border-ink'
                        }`}
                      >
                        <textarea
                          ref={bioInputRef}
                          id="complete-studio-bio"
                          value={field.state.value}
                          onChange={(e) => field.handleChange(e.target.value)}
                          placeholder={t('profile.bioPlaceholder')}
                          aria-invalid={Boolean(error) || bioOverLimit}
                          aria-describedby={
                            error ? 'complete-studio-bio-error' : undefined
                          }
                          className="min-h-[76px] w-full flex-1 resize-none bg-transparent text-[14px] leading-[21px] text-foreground placeholder:text-muted-foreground focus:outline-none"
                        />
                        <p
                          className={`pt-2 text-right text-[12px] leading-[18px] tabular-nums ${
                            bioOverLimit
                              ? 'text-destructive'
                              : 'text-muted-foreground'
                          }`}
                        >
                          {bioLength}/{STUDIO_BIO_MAX_LENGTH}
                        </p>
                      </div>
                      {error && (
                        <p
                          id="complete-studio-bio-error"
                          role="alert"
                          className="text-[12px] font-medium text-destructive"
                        >
                          {hostErrorText(error)}
                        </p>
                      )}
                    </div>
                  );
                }}
              </form.Field>
            </div>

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
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="complete-studio-line-oa"
                    className="text-[14px] font-medium leading-[18px] text-foreground"
                  >
                    {t('profile.lineOa')}
                  </label>
                  <input
                    id="complete-studio-line-oa"
                    type="text"
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    placeholder={t('profile.lineOaPlaceholder')}
                    className="h-12 w-full rounded-[16px] border border-border bg-background px-4 text-[14px] leading-[21px] text-foreground placeholder:text-muted-foreground focus:border-ink focus:outline-none"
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
            id="complete-studio-panel-host"
            role="tabpanel"
            aria-labelledby="complete-studio-tab-host"
            hidden={activeTab !== 'host'}
          >
            <form.Field name="hosts">
              {(field) => {
                const error = field.state.meta.errors[0];
                return (
                  <HostMembersSection
                    hosts={field.state.value}
                    ownerId={userId || undefined}
                    startUpload={guardedStartUpload}
                    disabled={isSaving}
                    error={error ? hostErrorText(error) : undefined}
                    onChange={field.handleChange}
                  />
                );
              }}
            </form.Field>
          </div>
        </div>
      </div>

      <form.Subscribe
        selector={(state) => ({
          name: state.values.name,
          bio: state.values.bio,
          teachingCategories: state.values.teachingCategories,
          isSubmitting: state.isSubmitting,
        })}
      >
        {({ name, bio, teachingCategories, isSubmitting }) => {
          const continueDisabled =
            !name.trim() || !bio.trim() || teachingCategories.length === 0;
          return (
            <WizardActions
              showBack={true}
              isFirstStep={true}
              backDisabled={isSaving || isSubmitting}
              onBack={onCancel}
              primaryVariant="continue"
              primaryDisabled={continueDisabled}
              onPrimary={handleContinue}
              submitError={submitError}
              isSubmitting={isSaving || isSubmitting}
              isUploading={isUploading}
            />
          );
        }}
      </form.Subscribe>
    </div>
  );
}
