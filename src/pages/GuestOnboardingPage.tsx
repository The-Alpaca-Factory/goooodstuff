import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { parseCustomCategories } from '../utils/personalization';
import { FAVORITE_NEIGHBORHOODS } from '../utils/personalization';
import { useAuth } from '../store/auth';
import { ALL_CATEGORIES } from '../data/listings';
import type { ListingCategory } from '../types';
import { AccountStep } from '../components/onboarding/AccountStep';
import { InterestsStep } from '../components/onboarding/InterestsStep';
import { NeighborhoodsStep } from '../components/onboarding/NeighborhoodsStep';
import { CelebrationStep } from '../components/onboarding/CelebrationStep';

type GuestStep = 1 | 2 | 3 | 4;

export function GuestOnboardingPage() {
  const navigate = useNavigate();
  const { completeSignUpOnboarding, clearToast, showToast } = useAppStore();
  const { dbProfile } = useAuth();
  const hydratedFromDbRef = useRef(false);

  const [step, setStep] = useState<GuestStep>(1);
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [interests, setInterests] = useState<ListingCategory[]>([]);
  const [otherInterestSelected, setOtherInterestSelected] = useState(false);
  const [customInterestText, setCustomInterestText] = useState('');
  const [savedAreas, setSavedAreas] = useState<string[]>([]);

  useEffect(() => {
    if (!dbProfile || hydratedFromDbRef.current) return;
    hydratedFromDbRef.current = true;
    if (dbProfile.display_name.trim()) {
      setName(dbProfile.display_name.trim());
    }
    if (dbProfile.contact_phone_or_line?.trim()) {
      setContact(dbProfile.contact_phone_or_line.trim());
    }
    const valid = new Set<string>(ALL_CATEGORIES);
    const dbInterests = (dbProfile.interests ?? []).filter(
      (c): c is ListingCategory => valid.has(c),
    );
    if (dbInterests.length > 0) {
      setInterests(dbInterests);
    }
    if (dbProfile.custom_categories?.length > 0) {
      setOtherInterestSelected(true);
      setCustomInterestText(dbProfile.custom_categories.join(', '));
    }
    if (dbProfile.favorite_neighborhoods?.length > 0) {
      setSavedAreas(dbProfile.favorite_neighborhoods);
    }
  }, [dbProfile]);

  const handleBack = () => {
    if (step === 1) {
      navigate('/onboarding');
      return;
    }
    if (step > 1 && step <= 3) {
      setStep((prev) => (prev - 1) as GuestStep);
    }
  };

  const handleToggleInterest = (category: ListingCategory) => {
    setInterests((prev) =>
      prev.includes(category)
        ? prev.filter((item) => item !== category)
        : [...prev, category],
    );
  };

  const handleToggleOtherInterest = () => {
    setOtherInterestSelected((prev) => !prev);
  };

  const handleToggleArea = (area: string) => {
    setSavedAreas((prev) =>
      prev.includes(area)
        ? prev.filter((item) => item !== area)
        : [...prev, area],
    );
  };

  const handleToggleAllAreas = () => {
    setSavedAreas((prev) => {
      const allSelected = FAVORITE_NEIGHBORHOODS.every((a) => prev.includes(a));
      return allSelected ? [] : [...FAVORITE_NEIGHBORHOODS];
    });
  };

  const parsedCustomInterests = otherInterestSelected
    ? parseCustomCategories(customInterestText)
    : [];

  const handleFinishSetup = () => {
    completeSignUpOnboarding({
      name: name.trim(),
      contact: contact.trim(),
      role: 'guest',
      interests,
      customCategories: parsedCustomInterests,
      savedAreas,
    });
    clearToast();
    setStep(4);
  };

  const handleSkip = () => {
    if (step === 2) {
      if (otherInterestSelected && !customInterestText.trim()) {
        setOtherInterestSelected(false);
      }
      setStep(3);
    } else if (step === 3) {
      handleFinishSetup();
    }
  };

  if (step === 4) {
    const firstName = name.trim().split(/\s+/)[0] || 'Explorer';
    return (
      <CelebrationStep
        name={name}
        role="guest"
        interests={interests}
        customCategories={parsedCustomInterests}
        savedAreas={savedAreas}
        onPrimaryAction={() => {
          showToast(`Welcome to GOOOODSTUFF, ${firstName}!`);
          navigate('/discover', { replace: true });
        }}
      />
    );
  }

  const progressPercent = step === 1 ? 33 : step === 2 ? 66 : 100;
  const showSkip = step === 2 || step === 3;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="shrink-0 px-5 pb-3 pt-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleBack}
            aria-label={step === 1 ? 'Back to role chooser' : 'Previous step'}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary/85 text-foreground transition hover:bg-secondary active:scale-95"
          >
            <ArrowLeft size={19} strokeWidth={2.2} aria-hidden="true" />
          </button>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-[12px] font-bold tracking-wide text-foreground">
            <Compass
              size={13}
              strokeWidth={2.3}
              className="text-success"
              aria-hidden="true"
            />
            <span>Explorer · Step {step} of 3</span>
          </span>

          {showSkip ? (
            <button
              type="button"
              onClick={handleSkip}
              className="flex h-10 items-center justify-center rounded-full px-3 text-[13px] font-bold text-muted-foreground transition hover:bg-secondary hover:text-foreground active:scale-95"
            >
              Skip
            </button>
          ) : (
            <div className="h-10 w-10 shrink-0" aria-hidden="true" />
          )}
        </div>

        <div
          role="progressbar"
          aria-label="Explorer sign up progress"
          aria-valuenow={step}
          aria-valuemin={1}
          aria-valuemax={3}
          className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary"
        >
          <div
            className="h-full rounded-full bg-[var(--brand)] transition-all duration-300 ease-out"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </header>

      {step === 1 && (
        <AccountStep
          variant="guest"
          name={name}
          contact={contact}
          onChangeName={setName}
          onChangeContact={setContact}
          onContinue={() => setStep(2)}
        />
      )}

      {step === 2 && (
        <InterestsStep
          selectedInterests={interests}
          otherSelected={otherInterestSelected}
          customInterestText={customInterestText}
          onToggleInterest={handleToggleInterest}
          onToggleOther={handleToggleOtherInterest}
          onChangeCustomInterestText={setCustomInterestText}
          onContinue={() => setStep(3)}
        />
      )}

      {step === 3 && (
        <NeighborhoodsStep
          selectedAreas={savedAreas}
          onToggleArea={handleToggleArea}
          onToggleAllAreas={handleToggleAllAreas}
          onFinish={handleFinishSetup}
        />
      )}
    </div>
  );
}

export default GuestOnboardingPage;
