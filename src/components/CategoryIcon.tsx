import {
  Flower2,
  Landmark,
  Mountain,
  Palette,
  Sparkles,
  ToyBrick,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import type { ListingCategory } from '../../shared/types';

interface CategoryIconProps {
  category: ListingCategory;
  size?: number;
  strokeWidth?: number;
  className?: string;
}

export function CategoryIcon({
  category,
  size = 16,
  strokeWidth = 2,
  className = '',
}: CategoryIconProps) {
  const props = { size, strokeWidth, className, 'aria-hidden': true as const };

  switch (category) {
    case 'Craft':
      return <Palette {...props} />;
    case 'Food':
      return <UtensilsCrossed {...props} />;
    case 'Culture':
      return <Landmark {...props} />;
    case 'Wellness':
      return <Flower2 {...props} />;
    case 'Outdoor':
      return <Mountain {...props} />;
    case 'Social':
      return <Users {...props} />;
    case 'Kids':
      return <ToyBrick {...props} />;
    case 'Other':
      return <Sparkles {...props} />;
  }
}
