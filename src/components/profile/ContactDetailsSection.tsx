import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Check, LogIn, Phone } from 'lucide-react';
import { buildContactUpdate } from '../../utils/profileDetails';
import type { UserProfile } from '../../types';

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
  const [displayNameDraft, setDisplayNameDraft] = useState(profile.name);
  const [contactDraft, setContactDraft] = useState(profile.contact ?? '');
  const [contactSaved, setContactSaved] = useState(false);

  useEffect(() => {
    setDisplayNameDraft(profile.name);
    setContactDraft(profile.contact ?? '');
  }, [profile.name, profile.contact]);

  const handleSaveContactDetails = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    updateProfile(
      buildContactUpdate(profile.name, displayNameDraft, contactDraft),
    );
    setContactSaved(true);
    window.setTimeout(() => setContactSaved(false), 1800);
    showToast('Profile details saved');
  };

  return (
    <section aria-label="Contact Details">
      <div className="flex items-baseline justify-between">
        <h3 className="text-[15px] font-bold text-foreground">
          Contact & Display Name
        </h3>
        <span className="text-xs font-medium text-muted-foreground">
          Shared with Hosts on booking
        </span>
      </div>

      {requiresSignIn ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-3xl border border-border bg-card p-4">
          <div className="min-w-0">
            <p className="text-[14px] font-bold text-foreground">
              Sign in to sync your profile
            </p>
            <p className="mt-0.5 text-[12px] text-muted-foreground">
              Save your Thai phone / LINE ID and interests across devices.
            </p>
          </div>
          <Link
            to="/login"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--brand)] px-4 py-2 text-xs font-bold text-[var(--brand-foreground)] transition hover:opacity-90"
          >
            <LogIn size={13} strokeWidth={2.3} aria-hidden="true" />
            <span>Sign In</span>
          </Link>
        </div>
      ) : (
        <form
          onSubmit={handleSaveContactDetails}
          className="mt-3 space-y-3 rounded-3xl border border-border bg-card p-4"
        >
          <div>
            <label
              htmlFor="profile-display-name"
              className="mb-1.5 block text-[12px] font-bold text-foreground"
            >
              Display name
            </label>
            <input
              id="profile-display-name"
              type="text"
              value={displayNameDraft}
              onChange={(e) => setDisplayNameDraft(e.target.value)}
              placeholder="Your name"
              className="h-11 w-full rounded-xl border border-border bg-white px-3.5 text-[14px] font-medium text-foreground placeholder:text-muted-foreground/75 focus:border-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/10"
            />
          </div>

          <div>
            <label
              htmlFor="profile-contact-phone-line"
              className="mb-1.5 block text-[12px] font-bold text-foreground"
            >
              Thai phone number or LINE ID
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
                value={contactDraft}
                onChange={(e) => setContactDraft(e.target.value)}
                placeholder="081-234-5678 or @yourlineid"
                className="h-11 w-full rounded-xl border border-border bg-white pl-10 pr-3.5 text-[14px] font-medium text-foreground placeholder:text-muted-foreground/75 focus:border-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/10"
              />
            </div>
          </div>

          <button
            type="submit"
            className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--ink)] px-4 text-[13px] font-bold text-[var(--ink-foreground)] transition hover:opacity-90 active:scale-[0.99]"
          >
            {contactSaved ? (
              <>
                <Check size={14} strokeWidth={2.5} aria-hidden="true" />
                <span>Saved</span>
              </>
            ) : (
              <span>Save contact details</span>
            )}
          </button>
        </form>
      )}
    </section>
  );
}
