import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type { ListingCategory } from '../../shared/types';
import { neighborhoodLabel } from '../../shared/utils/neighborhoodLabel';

// Labels only: stored values, filters and analytics stay in English.
export function useCategoryLabel() {
  const { t } = useTranslation('common');
  return useCallback(
    (category: ListingCategory): string => t(`category.${category}`),
    [t],
  );
}

export function useListingCategoryLabel() {
  const categoryLabel = useCategoryLabel();
  return useCallback(
    (listing: {
      category: ListingCategory;
      customCategoryLabel?: string;
    }): string =>
      listing.customCategoryLabel?.trim() || categoryLabel(listing.category),
    [categoryLabel],
  );
}

export function useNeighborhoodLabel() {
  const { t } = useTranslation('common');
  return useCallback(
    (name: string): string =>
      neighborhoodLabel(name, t('neighborhood', { returnObjects: true })),
    [t],
  );
}
