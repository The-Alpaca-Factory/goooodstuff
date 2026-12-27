import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAppStore } from '../store/appStore';
import {
  FAVORITE_NEIGHBORHOODS,
  parseCustomCategories,
} from '../utils/personalization';
import { useAuthSession, useAccount } from '../store/auth';
import { ALL_CATEGORIES } from '../../shared/data/listings';
import type { ListingCategory } from '../../shared/types';
import {
  appendRedirectQuery,
  resolveAuthRedirect,
} from '../../shared/utils/navigation';
import {
  FormPerUser,
  type OnboardingFormProps,
} from '../components/onboarding/FormPerUser';
import { NameStep } from '../components/onboarding/NameStep';
import { OnboardingHeader } from '../components/onboarding/OnboardingHeader';
import { InterestsStep } from '../components/onboarding/InterestsStep';
import { NeighborhoodsStep } from '../components/onboarding/NeighborhoodsStep';
import { CelebrationStep } from '../components/onboarding/CelebrationStep';
import { track } from '../services/analytics';
import { useAccountTranslation } from '../i18n/useAccountTranslation';
import { usePageTitle } from '../hooks/usePageTitle';

type GuestStep = 'name' | 'interests' | 'neighborhoods' | 'celebration';

function GuestOnboardingForm({ draft, draftOwner }: OnboardingFormProps) {
  const { t } = useAccountTranslation();
  usePageTitle(t('login.signUp'));
  const location = useLocation();
  const navigate = useNavigate();
  const { completeSignUpOnboarding, clearToast, showToast } = useAppStore();
  const { user } = useAuthSession();
  const { dbProfile } = useAccount();
  const hydratedFromDbRef = useRef(false);

  const redirectPath = resolveAuthRedirect(location.search, null);

  const initialName =
    draft?.name?.trim() || dbProfile?.display_name?.trim() || '';
  const initialEmail =
    draft?.email?.trim() ||
    user?.email?.trim() ||
    dbProfile?.email?.trim() ||
    '';

  const [includeNameStep] = useState<boolean>(() => !initialName);
  const [step, setStep] = useState<GuestStep>(() =>
    initialName ? 'interests' : 'name',
  );
  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState(initialEmail);
  const [interests, setInterests] = useState<ListingCategory[]>([]);
  const [otherInterestSelected, setOtherInterestSelected] = useState(false);
  const [customInterestText, setCustomInterestText] = useState('');
  const [savedAreas, setSavedAreas] = useState<string[]>([]);
  const [otherAreaSelected, setOtherAreaSelected] = useState(false);
  const [customAreaText, setCustomAreaText] = useState('');

  useEffect(() => {
    if (!dbProfile || hydratedFromDbRef.current) return;
    hydratedFromDbRef.current = true;
    if (!name && dbProfile.display_name.trim()) {
      setName(dbProfile.display_name.trim());
    }
    const dbEmail = user?.email?.trim() || dbProfile.email?.trim() || '';
    if (!email && dbEmail) {
      setEmail(dbEmail);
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
      const presets = dbProfile.favorite_neighborhoods.filter((area) =>
        FAVORITE_NEIGHBORHOODS.includes(area),
      );
      const customAreas = dbProfile.favorite_neighborhoods.filter(
        (area) => !FAVORITE_NEIGHBORHOODS.includes(area),
      );
      setSavedAreas(presets);
      if (customAreas.length > 0) {
        setOtherAreaSelected(true);
        setCustomAreaText(customAreas.join(', '));
      }
    }
  }, [dbProfile, user, name, email]);

  const handleBack = () => {
    if (step === 'name') {
      navigate(appendRedirectQuery('/onboarding', redirectPath), {
        state: {
          step: 'name',
          name,
          email,
          authMethod: draft?.authMethod,
          ...draftOwner,
        },
      });
      return;
    }
    if (step === 'interests') {
      if (includeNameStep) {
        setStep('name');
      } else {
        navigate(appendRedirectQuery('/onboarding', redirectPath), {
          state: {
            step: 'role',
            name,
            email,
            authMethod: draft?.authMethod,
            ...draftOwner,
          },
        });
      }
      return;
    }
    if (step === 'neighborhoods') {
      setStep('interests');
    }
  };

  const handleToggleInterest = (category: ListingCategory) => {
    setInterests((prev) =>
      prev.includes(category)
        ? prev.filter((item) => item !== category)
        : [...prev, category],
    );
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

  const parsedCustomAreas = otherAreaSelected
    ? parseCustomCategories(customAreaText)
    : [];

  const combinedAreas = Array.from(
    new Set([...savedAreas, ...parsedCustomAreas]),
  );

  const handleFinishSetup = () => {
    completeSignUpOnboarding({
      name: name.trim(),
      email: email.trim(),
      role: 'guest',
      interests,
      customCategories: parsedCustomInterests,
      savedAreas: combinedAreas,
    });
    track('signup_completed', { role: 'guest' });
    clearToast();
    setStep('celebration');
  };

  if (step === 'celebration') {
    const firstName = name.trim().split(/\s+/)[0] || t('celebration.explorer');
    const nextPath = redirectPath ?? '/discover';
    const isBookingRedirect = Boolean(redirectPath?.startsWith('/listings/'));

    return (
      <CelebrationStep
        name={name}
        role="guest"
        interests={interests}
        customCategories={parsedCustomInterests}
        savedAreas={combinedAreas}
        primaryActionLabel={
          isBookingRedirect ? t('celebration.continueBooking') : undefined
        }
        onPrimaryAction={() => {
          showToast(t('celebration.welcomeToast', { name: firstName }));
          navigate(nextPath, { replace: true });
        }}
      />
    );
  }

  const progressPercent =
    step === 'name' ? 33 : step === 'interests' ? 76 : 100;
  const loginHref = appendRedirectQuery('/login', redirectPath);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <OnboardingHeader
        onBack={handleBack}
        backLabel={t(
          step === 'interests' && !includeNameStep
            ? 'back.choosePath'
            : 'back.previous',
        )}
        progressPercent={progressPercent}
        progressLabel={t('header.explorerProgress')}
      />

      {step === 'name' && (
        <NameStep
          name={name}
          onChangeName={setName}
          onContinue={() => setStep('interests')}
          loginHref={loginHref}
        />
      )}

      {step === 'interests' && (
        <InterestsStep
          selectedInterests={interests}
          otherSelected={otherInterestSelected}
          customInterestText={customInterestText}
          onToggleInterest={handleToggleInterest}
          onToggleOther={() => setOtherInterestSelected((prev) => !prev)}
          onChangeCustomInterestText={setCustomInterestText}
          onContinue={() => setStep('neighborhoods')}
        />
      )}

      {step === 'neighborhoods' && (
        <NeighborhoodsStep
          selectedAreas={savedAreas}
          otherSelected={otherAreaSelected}
          customAreaText={customAreaText}
          onToggleArea={handleToggleArea}
          onToggleAllAreas={handleToggleAllAreas}
          onToggleOther={() => setOtherAreaSelected((prev) => !prev)}
          onChangeCustomAreaText={setCustomAreaText}
          onFinish={handleFinishSetup}
        />
      )}
    </div>
  );
}

export function GuestOnboardingPage() {
  return <FormPerUser form={GuestOnboardingForm} />;
}

export default GuestOnboardingPage;
