import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Link2,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  Plus,
  QrCode,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { ALL_CATEGORIES } from '../../data/listings';
import { isSupabaseConfigured, type StudioRow } from '../../lib/supabase';
import { fetchMyStudio } from '../../services/studioService';
import { useAppStore } from '../../store/appStore';
import { useAuth } from '../../store/auth';
import { CategoryIcon } from '../../components/CategoryIcon';
import { PromptPayQrUploader } from '../../components/host/PromptPayQrUploader';
import {
  HostSignInPrompt,
  HostStudioLoading,
  HostStudioOnboardingPrompt,
} from '../../components/host/HostDashboardNotices';
import type { ListingCategory, StudioVerificationStatus } from '../../types';
import {
  BANGKOK_NEIGHBORHOODS,
  isPresetNeighborhood,
} from '../../utils/neighborhoods';
import { parseCustomCategories } from '../../utils/personalization';
import { getStatusBadgeConfig } from '../../utils/studioApplicationDisplay';
import {
  applyStudioProfileUpdateToUserProfile,
  buildInitialStudioProfileForm,
  getStudioVerificationNotice,
  hasHostStudioProfile,
  normalizeStudioProfileInput,
  validateStudioProfileForm,
  type StudioProfileFormErrors,
  type StudioProfileFormValues,
} from '../../utils/studioProfile';

export default function HostStudioProfilePage() {
  const { profile, updateStudioProfile } = useAppStore();
  const { user, dbStudio, authLoading } = useAuth();

  const [studio, setStudio] = useState<StudioRow | null>(dbStudio);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [loadError, setLoadError] = useState<string | null>(null);

  const initialForm = buildInitialStudioProfileForm(profile, dbStudio);
  const [form, setForm] = useState<StudioProfileFormValues>(initialForm);
  const [isOtherNeighborhood, setIsOtherNeighborhood] = useState<boolean>(
    () => !isPresetNeighborhood(initialForm.primaryNeighborhood),
  );
  const [customNeighborhood, setCustomNeighborhood] = useState<string>(() =>
    isPresetNeighborhood(initialForm.primaryNeighborhood)
      ? ''
      : initialForm.primaryNeighborhood,
  );
  const [errors, setErrors] = useState<StudioProfileFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const hydratedRef = useRef(false);
  const lastUserIdRef = useRef<string | null>(null);
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const customNeighborhoodInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const neighborhoodSectionRef = useRef<HTMLDivElement>(null);
  const googleMapsInputRef = useRef<HTMLInputElement>(null);
  const promptPaySectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    if (authLoading) return;
    if (!user) {
      lastUserIdRef.current = null;
      hydratedRef.current = false;
      setStudio(null);
      setLoading(false);
      return;
    }

    if (lastUserIdRef.current !== user.id) {
      lastUserIdRef.current = user.id;
      hydratedRef.current = false;
    }

    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    void fetchMyStudio().then((res) => {
      if (cancelled) return;
      if (res.error) {
        setLoadError(res.error);
      } else {
        setStudio(res.studio);
        if (res.studio && !hydratedRef.current) {
          hydratedRef.current = true;
          const nextForm = buildInitialStudioProfileForm(
            profileRef.current,
            res.studio,
          );
          setForm(nextForm);
          const isCustom = !isPresetNeighborhood(nextForm.primaryNeighborhood);
          setIsOtherNeighborhood(isCustom);
          setCustomNeighborhood(isCustom ? nextForm.primaryNeighborhood : '');
        }
      }
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  const needsAuth = isSupabaseConfigured && !authLoading && !user;
  const activeStudio = isSupabaseConfigured ? (studio ?? dbStudio) : null;
  const hasStudio = hasHostStudioProfile(
    isSupabaseConfigured,
    profile,
    activeStudio,
  );

  const verificationStatus: StudioVerificationStatus =
    (isSupabaseConfigured
      ? activeStudio?.verification_status
      : profile.studioVerificationStatus) ?? 'unverified';
  const rejectionNote = isSupabaseConfigured
    ? activeStudio?.rejection_note
    : profile.studioRejectionNote;

  const statusBadge = getStatusBadgeConfig(verificationStatus);
  const verificationNotice = getStudioVerificationNotice(
    verificationStatus,
    rejectionNote,
  );
  const parsedCustomPreview = parseCustomCategories(form.customCategoriesText);

  const handleToggleCategory = (category: ListingCategory) => {
    setForm((prev) => ({
      ...prev,
      teachingCategories: prev.teachingCategories.includes(category)
        ? prev.teachingCategories.filter((item) => item !== category)
        : [...prev.teachingCategories, category],
    }));
  };

  const handleSelectPresetNeighborhood = (presetName: string) => {
    setIsOtherNeighborhood(false);
    setForm((prev) => ({ ...prev, primaryNeighborhood: presetName }));
    setErrors((prev) => ({ ...prev, primaryNeighborhood: undefined }));
  };

  const handleSelectOtherNeighborhood = () => {
    setIsOtherNeighborhood(true);
    setForm((prev) => ({ ...prev, primaryNeighborhood: customNeighborhood }));
    setErrors((prev) => ({ ...prev, primaryNeighborhood: undefined }));
    setTimeout(() => customNeighborhoodInputRef.current?.focus(), 0);
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (saving) return;

    setSubmitError(null);
    const nextErrors = validateStudioProfileForm(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      if (nextErrors.name) {
        nameInputRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
        nameInputRef.current?.focus();
      } else if (nextErrors.primaryNeighborhood) {
        if (isOtherNeighborhood) {
          customNeighborhoodInputRef.current?.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          });
          customNeighborhoodInputRef.current?.focus();
        } else {
          neighborhoodSectionRef.current?.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          });
        }
      } else if (nextErrors.defaultGoogleMapsUrl) {
        googleMapsInputRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
        googleMapsInputRef.current?.focus();
      } else if (nextErrors.defaultPromptPayQr) {
        promptPaySectionRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }
      return;
    }

    setSaving(true);
    const normalized = normalizeStudioProfileInput(form);
    const res = await updateStudioProfile(normalized);
    setSaving(false);

    if (res.error) {
      setSubmitError(res.error);
      return;
    }

    if (res.studio) {
      setStudio(res.studio);
      setForm(buildInitialStudioProfileForm(profileRef.current, res.studio));
    } else {
      setForm(
        buildInitialStudioProfileForm(
          applyStudioProfileUpdateToUserProfile(profileRef.current, normalized),
          null,
        ),
      );
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="flex shrink-0 items-center justify-between border-b border-border/70 bg-background px-5 pb-3 pt-5">
        <Link
          to="/host"
          aria-label="Back to Host Studio"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
        >
          <ArrowLeft size={18} />
        </Link>

        <h1 className="gs-title text-[26px] text-foreground">Studio Profile</h1>

        <span className="h-10 w-10 shrink-0" aria-hidden="true" />
      </header>

      {loading || (isSupabaseConfigured && authLoading) ? (
        <HostStudioLoading />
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
              Could not load your Studio Profile
            </p>
            <p className="mt-1 text-[13px]">{loadError}</p>
            <Link
              to="/host"
              className="mt-4 inline-flex items-center justify-center rounded-full bg-[var(--ink)] px-5 py-2.5 text-[12px] font-bold text-[var(--ink-foreground)] transition hover:opacity-90"
            >
              Back to Host Studio
            </Link>
          </div>
        </div>
      ) : !hasStudio ? (
        <HostStudioOnboardingPrompt />
      ) : (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 space-y-5 overflow-y-auto px-5 pb-8 pt-5">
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
                <span>{loadError}</span>
              </div>
            )}

            <section
              aria-label="Host Verification status"
              className="rounded-3xl border border-border bg-secondary/45 p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                  <ShieldCheck size={14} aria-hidden="true" />
                  <span>Host Verification</span>
                </span>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusBadge.className}`}
                >
                  {statusBadge.label}
                </span>
              </div>

              <p className="mt-2.5 text-[14px] font-bold text-foreground">
                {verificationNotice.title}
              </p>
              <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                {verificationNotice.description}
              </p>

              {verificationNotice.showVerifyLink &&
                verificationNotice.ctaLabel && (
                  <Link
                    to="/host/verify"
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] px-3.5 py-2 text-[12px] font-bold text-[var(--ink-foreground)] transition hover:opacity-90 active:scale-95"
                  >
                    <span>{verificationNotice.ctaLabel}</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                )}
            </section>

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
                <span>{submitError}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="studio-profile-name"
                className="mb-1.5 block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
              >
                Studio name <span className="text-destructive">*</span>
              </label>
              <input
                ref={nameInputRef}
                id="studio-profile-name"
                type="text"
                value={form.name}
                onChange={(e) => {
                  const next = e.target.value;
                  setForm((prev) => ({ ...prev, name: next }));
                  if (errors.name && next.trim()) {
                    setErrors((prev) => ({ ...prev, name: undefined }));
                  }
                }}
                placeholder="e.g. Ari Clay Collective"
                aria-invalid={Boolean(errors.name)}
                aria-describedby={
                  errors.name ? 'studio-profile-name-error' : undefined
                }
                className={`h-13 w-full rounded-2xl border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:outline-none ${
                  errors.name
                    ? 'border-destructive focus:border-destructive'
                    : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
                }`}
              />
              {errors.name && (
                <p
                  id="studio-profile-name-error"
                  role="alert"
                  className="mt-1.5 text-[12.5px] font-medium text-destructive"
                >
                  {errors.name}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="studio-profile-bio"
                className="mb-1.5 block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
              >
                Studio bio
              </label>
              <textarea
                id="studio-profile-bio"
                rows={4}
                value={form.bio}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, bio: e.target.value }))
                }
                placeholder="Share your Bangkok studio story, teaching approach, and neighborhood landmarks."
                className="w-full rounded-2xl border border-border bg-card px-3.5 py-3 text-[14px] leading-relaxed text-foreground placeholder:text-muted-foreground/80 transition focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
              />
            </div>

            <section
              aria-label="Default Workshop Location"
              className="space-y-4 rounded-3xl border border-border bg-secondary/30 p-4"
            >
              <div>
                <h2 className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                  <MapPin size={14} aria-hidden="true" />
                  <span>Default Workshop Location</span>
                </h2>
                <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
                  Pre-fills new workshops so you do not have to re-enter your
                  venue every time.
                </p>
              </div>

              <div ref={neighborhoodSectionRef}>
                <span className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                  Primary neighborhood{' '}
                  <span className="text-destructive">*</span>
                </span>

                <div
                  role="radiogroup"
                  aria-label="Primary Bangkok neighborhood"
                  className="mt-2 flex flex-wrap gap-2"
                >
                  {BANGKOK_NEIGHBORHOODS.map((preset) => {
                    const active =
                      !isOtherNeighborhood &&
                      form.primaryNeighborhood.trim().toLowerCase() ===
                        preset.name.toLowerCase();
                    return (
                      <button
                        key={preset.name}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() =>
                          handleSelectPresetNeighborhood(preset.name)
                        }
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-bold transition active:scale-95 ${
                          active
                            ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                            : 'border-border bg-card text-foreground hover:border-[var(--ink)]/40'
                        }`}
                      >
                        {active ? (
                          <Check
                            size={13}
                            strokeWidth={2.8}
                            className="text-[var(--brand)]"
                            aria-hidden="true"
                          />
                        ) : (
                          <MapPin
                            size={13}
                            strokeWidth={2.2}
                            className="text-muted-foreground"
                            aria-hidden="true"
                          />
                        )}
                        <span>{preset.name}</span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    role="radio"
                    aria-checked={isOtherNeighborhood}
                    onClick={handleSelectOtherNeighborhood}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-bold transition active:scale-95 ${
                      isOtherNeighborhood
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                        : 'border-border bg-card text-foreground hover:border-[var(--ink)]/40'
                    }`}
                  >
                    {isOtherNeighborhood ? (
                      <Check
                        size={13}
                        strokeWidth={2.8}
                        className="text-[var(--brand)]"
                        aria-hidden="true"
                      />
                    ) : (
                      <Plus
                        size={13}
                        strokeWidth={2.4}
                        className="text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                    <span>Other</span>
                  </button>
                </div>

                {isOtherNeighborhood && (
                  <div className="mt-3">
                    <label
                      htmlFor="studio-profile-custom-neighborhood"
                      className="sr-only"
                    >
                      Custom Bangkok neighborhood
                    </label>
                    <div className="relative">
                      <MapPin
                        size={16}
                        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <input
                        ref={customNeighborhoodInputRef}
                        id="studio-profile-custom-neighborhood"
                        type="text"
                        value={customNeighborhood}
                        onChange={(e) => {
                          const next = e.target.value;
                          setCustomNeighborhood(next);
                          setForm((prev) => ({
                            ...prev,
                            primaryNeighborhood: next,
                          }));
                          if (next.trim() && errors.primaryNeighborhood) {
                            setErrors((prev) => ({
                              ...prev,
                              primaryNeighborhood: undefined,
                            }));
                          }
                        }}
                        placeholder="Enter neighborhood (e.g. Ekkamai, Silom)"
                        aria-invalid={Boolean(errors.primaryNeighborhood)}
                        className={`h-13 w-full rounded-2xl border bg-card pl-10 pr-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:outline-none ${
                          errors.primaryNeighborhood
                            ? 'border-destructive focus:border-destructive'
                            : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
                        }`}
                      />
                    </div>
                  </div>
                )}

                {errors.primaryNeighborhood && (
                  <p
                    role="alert"
                    className="mt-1.5 text-[12.5px] font-medium text-destructive"
                  >
                    {errors.primaryNeighborhood}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="studio-profile-meeting-point"
                  className="mb-1.5 block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
                >
                  Default venue / meeting point
                </label>
                <input
                  id="studio-profile-meeting-point"
                  type="text"
                  value={form.defaultMeetingPoint}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      defaultMeetingPoint: e.target.value,
                    }))
                  }
                  placeholder="Ari Clay Studio, Soi Ari 4 (2 min from BTS Ari)"
                  className="h-13 w-full rounded-2xl border border-border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="studio-profile-google-maps-url"
                  className="mb-1.5 block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
                >
                  Default Google Maps link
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
                    value={form.defaultGoogleMapsUrl}
                    onChange={(e) => {
                      const next = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        defaultGoogleMapsUrl: next,
                      }));
                      if (errors.defaultGoogleMapsUrl) {
                        setErrors((prev) => ({
                          ...prev,
                          defaultGoogleMapsUrl: undefined,
                        }));
                      }
                    }}
                    placeholder="https://maps.app.goo.gl/..."
                    aria-invalid={Boolean(errors.defaultGoogleMapsUrl)}
                    aria-describedby={
                      errors.defaultGoogleMapsUrl
                        ? 'studio-profile-google-maps-error'
                        : 'studio-profile-google-maps-hint'
                    }
                    className={`h-13 w-full rounded-2xl border bg-card pl-10 pr-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:outline-none ${
                      errors.defaultGoogleMapsUrl
                        ? 'border-destructive focus:border-destructive'
                        : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
                    }`}
                  />
                </div>
                {errors.defaultGoogleMapsUrl ? (
                  <p
                    id="studio-profile-google-maps-error"
                    role="alert"
                    className="mt-1.5 text-[12.5px] font-medium text-destructive"
                  >
                    {errors.defaultGoogleMapsUrl}
                  </p>
                ) : (
                  <p
                    id="studio-profile-google-maps-hint"
                    className="mt-1.5 text-[12px] text-muted-foreground"
                  >
                    Optional · Must be a valid https:// link.
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="studio-profile-meeting-note"
                  className="mb-1.5 block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
                >
                  Default arrival directions / note
                </label>
                <textarea
                  id="studio-profile-meeting-note"
                  rows={3}
                  value={form.defaultMeetingNote}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      defaultMeetingNote: e.target.value,
                    }))
                  }
                  placeholder="2nd floor above the matcha cafe, ring green gate"
                  className="w-full rounded-2xl border border-border bg-card px-3.5 py-3 text-[14px] leading-relaxed text-foreground placeholder:text-muted-foreground/80 transition focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
                />
              </div>
            </section>

            <section
              ref={promptPaySectionRef}
              aria-label="Default PromptPay Checkout QR"
              className="space-y-3 rounded-3xl border border-border bg-secondary/30 p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                  <QrCode size={14} className="shrink-0" aria-hidden="true" />
                  <span>Default PromptPay QR</span>
                </h2>
                <span className="shrink-0 rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">
                  Optional
                </span>
              </div>

              <PromptPayQrUploader
                value={form.defaultPromptPayQr}
                onChange={(next) => {
                  setForm((prev) => ({ ...prev, defaultPromptPayQr: next }));
                  if (errors.defaultPromptPayQr) {
                    setErrors((prev) => ({
                      ...prev,
                      defaultPromptPayQr: undefined,
                    }));
                  }
                }}
                accountNamePlaceholder={form.name.trim() || 'Panisara Studio'}
                idPrefix="studio-default-promptpay-qr"
                error={errors.defaultPromptPayQr}
                hintText="Saved as your Studio default Static PromptPay QR for paid workshops — guests scan and transfer directly to your account."
              />
            </section>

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
                    value={form.hostContact}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        hostContact: e.target.value,
                      }))
                    }
                    placeholder="e.g. @studio, instagram.com/studio, or 081-234-5678"
                    aria-describedby="studio-profile-host-contact-hint"
                    className="h-13 w-full rounded-2xl border border-border bg-card pl-10 pr-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
                  />
                </div>
                <p
                  id="studio-profile-host-contact-hint"
                  className="mt-2 text-[12px] leading-relaxed text-muted-foreground"
                >
                  Only revealed to Guests on booked Tickets (for arrival help or
                  ≥48h reschedule requests) — never shown on public Discover or
                  Listing pages.
                </p>
              </div>
            </section>

            <div>
              <span className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                Teaching categories
              </span>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {ALL_CATEGORIES.map((category) => {
                  const selected = form.teachingCategories.includes(category);
                  return (
                    <button
                      key={category}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handleToggleCategory(category)}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 text-left transition active:scale-[0.98] ${
                        selected
                          ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)]'
                          : 'border-border bg-card text-foreground hover:border-[var(--ink)]/40'
                      }`}
                    >
                      <span className="flex items-center gap-2 text-[13px] font-bold">
                        <CategoryIcon
                          category={category}
                          size={15}
                          strokeWidth={2}
                          className={
                            selected
                              ? 'text-[var(--brand)]'
                              : 'text-muted-foreground'
                          }
                        />
                        <span>{category}</span>
                      </span>
                      <span
                        aria-hidden="true"
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                          selected
                            ? 'bg-[var(--brand)] text-[var(--brand-foreground)]'
                            : 'border border-border bg-card'
                        }`}
                      >
                        {selected && <Check size={10} strokeWidth={3} />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="studio-profile-custom-categories"
                className="mb-1.5 block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
              >
                Custom specialties
              </label>
              <input
                id="studio-profile-custom-categories"
                type="text"
                value={form.customCategoriesText}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    customCategoriesText: e.target.value,
                  }))
                }
                placeholder="e.g. Wheel Throwing, Glazing, Matcha"
                className="h-13 w-full rounded-2xl border border-border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
              />
              <p className="mt-1.5 text-[12px] text-muted-foreground">
                Separate multiple specialties with commas.
              </p>

              {parsedCustomPreview.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {parsedCustomPreview.map((item) => (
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
                  <span>SAVING...</span>
                </>
              ) : (
                <span>SAVE STUDIO PROFILE</span>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
