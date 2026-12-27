import { useEffect, useRef, useState } from 'react';
import { ALL_CATEGORIES } from '../../shared/data/listings';
import type { StudioRow } from '../lib/supabase';
import type { ListingCategory, StudioAddress } from '../../shared/types';
import { parseCustomCategories } from '../utils/personalization';

export function useStudioOnboardingForm(dbStudio: StudioRow | null) {
  const hydratedRef = useRef(false);
  const [studioName, setStudioName] = useState('');
  const [teachingCategories, setTeachingCategories] = useState<
    ListingCategory[]
  >([]);
  const [otherCategorySelected, setOtherCategorySelected] = useState(false);
  const [customCategoryText, setCustomCategoryText] = useState('');
  const [studioAddress, setStudioAddress] = useState<StudioAddress>({
    line1: '',
    line2: '',
    city: '',
    postalCode: '',
  });

  useEffect(() => {
    if (!dbStudio || hydratedRef.current) return;
    hydratedRef.current = true;
    if (dbStudio.name.trim()) {
      setStudioName(dbStudio.name.trim());
    }
    if (dbStudio.primary_neighborhood.trim() && !studioAddress.city) {
      setStudioAddress((prev) => ({
        ...prev,
        city: prev.city || dbStudio.primary_neighborhood.trim(),
      }));
    }
    const valid = new Set<string>(ALL_CATEGORIES);
    const dbCategories = (dbStudio.teaching_categories ?? []).filter(
      (cat): cat is ListingCategory => valid.has(cat),
    );
    if (dbCategories.length > 0) {
      setTeachingCategories(dbCategories);
    }
    if (dbStudio.custom_categories?.length > 0) {
      setOtherCategorySelected(true);
      setCustomCategoryText(dbStudio.custom_categories.join(', '));
    }
  }, [dbStudio, studioAddress.city]);

  const toggleCategory = (category: ListingCategory) => {
    setTeachingCategories((prev) =>
      prev.includes(category)
        ? prev.filter((item) => item !== category)
        : [...prev, category],
    );
  };

  const parsedCustomCategories = otherCategorySelected
    ? parseCustomCategories(customCategoryText)
    : [];

  return {
    studioName,
    setStudioName,
    teachingCategories,
    otherCategorySelected,
    toggleOtherCategory: () => setOtherCategorySelected((prev) => !prev),
    customCategoryText,
    setCustomCategoryText,
    studioAddress,
    patchStudioAddress: (patch: Partial<StudioAddress>) =>
      setStudioAddress((prev) => ({ ...prev, ...patch })),
    toggleCategory,
    parsedCustomCategories,
  };
}
