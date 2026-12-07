import { CategoryIcon } from '../CategoryIcon';
import { formatPrice } from '../../data/listings';
import { mapPinTopPercent } from '../../utils/mapPinPosition';
import type { Listing } from '../../types';

interface DiscoverMapProps {
  listings: Listing[];
  selectedSlug: string | null;
  onSelect: (slug: string) => void;
}

// Original stylised art: a river bend, a few arterial roads and park blocks.
function BangkokBackdrop() {
  return (
    <svg
      viewBox="0 0 400 700"
      preserveAspectRatio="xMidYMid slice"
      className="absolute inset-0 h-full w-full"
      aria-hidden="true"
    >
      <rect width="400" height="700" fill="var(--secondary)" />
      <g fill="var(--brand)" opacity="0.14">
        <rect x="250" y="60" width="110" height="70" rx="18" />
        <rect x="40" y="430" width="90" height="80" rx="18" />
        <rect x="290" y="520" width="80" height="60" rx="16" />
      </g>
      <path
        d="M-10 120 C 90 150, 130 260, 100 360 S 40 520, 140 620 S 260 700, 330 730"
        fill="none"
        stroke="var(--ink)"
        strokeOpacity="0.12"
        strokeWidth="34"
        strokeLinecap="round"
      />
      <g
        fill="none"
        stroke="var(--background)"
        strokeWidth="9"
        strokeLinecap="round"
      >
        <path d="M150 -10 L 230 330 L 410 450" />
        <path d="M-10 300 L 230 330 L 330 -10" />
        <path d="M230 330 L 250 720" />
      </g>
      <g
        fill="none"
        stroke="var(--background)"
        strokeWidth="4"
        strokeLinecap="round"
      >
        <path d="M0 200 L 400 240" />
        <path d="M0 470 L 400 420" />
        <path d="M320 120 L 360 400" />
        <path d="M60 80 L 100 260" />
      </g>
      <g
        fill="var(--ink)"
        fillOpacity="0.35"
        fontSize="11"
        fontWeight="700"
        letterSpacing="2"
      >
        <text x="24" y="352" transform="rotate(-72 24 352)">
          CHAO PHRAYA
        </text>
      </g>
    </svg>
  );
}

export function DiscoverMap({
  listings,
  selectedSlug,
  onSelect,
}: DiscoverMapProps) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-secondary">
      <BangkokBackdrop />
      {listings.map((listing) => {
        const selected = listing.slug === selectedSlug;
        return (
          <button
            key={listing.slug}
            type="button"
            onClick={() => onSelect(listing.slug)}
            aria-pressed={selected}
            aria-label={`${listing.title}, ${listing.category}, ${formatPrice(listing.price)}`}
            style={{
              left: `${listing.mapPos.x}%`,
              top: `${mapPinTopPercent(listing.mapPos.y)}%`,
            }}
            className={`absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 shadow-md transition-all ${
              selected
                ? 'z-10 scale-110 border-[var(--ink)] bg-[var(--brand)] text-[var(--brand-foreground)] ring-4 ring-[var(--brand)]/40'
                : 'border-border bg-white text-foreground hover:scale-105'
            }`}
          >
            <CategoryIcon category={listing.category} size={18} />
          </button>
        );
      })}
    </div>
  );
}
