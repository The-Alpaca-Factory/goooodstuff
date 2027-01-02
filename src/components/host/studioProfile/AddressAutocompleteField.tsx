import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { Loader2, MapPin, Search } from 'lucide-react';
import type { MapPin as Pin } from '../../../../shared/types';
import {
  searchPlaces,
  type PlaceMatch,
} from '../../../services/placeSearchService';
import { useFeatureFlag } from '../../../hooks/useFeatureFlag';
import { BANGKOK_NEIGHBORHOODS } from '../../../utils/neighborhoods';
import { MIN_PLACE_QUERY_LENGTH } from '../../../utils/placeIndex';

interface AddressSuggestion {
  id: string;
  label: string;
  secondary?: string;
  pin?: Pin;
}

const LOCAL_BANGKOK_PLACES: AddressSuggestion[] = [
  ...BANGKOK_NEIGHBORHOODS.map((n) => ({
    id: `preset-${n.name.toLowerCase()}`,
    label: `${n.name}, Bangkok`,
    secondary: 'Bangkok neighborhood',
  })),
  {
    id: 'local-ekkamai',
    label: 'Ekkamai, Watthana, Bangkok',
    secondary: 'Bangkok',
  },
  {
    id: 'local-silom',
    label: 'Silom, Bang Rak, Bangkok',
    secondary: 'Bangkok',
  },
  {
    id: 'local-charoen-krung',
    label: 'Charoen Krung, Bang Rak, Bangkok',
    secondary: 'Bangkok',
  },
  {
    id: 'local-siam',
    label: 'Siam, Pathum Wan, Bangkok',
    secondary: 'Bangkok',
  },
  { id: 'local-asok', label: 'Asok, Watthana, Bangkok', secondary: 'Bangkok' },
  {
    id: 'local-on-nut',
    label: 'On Nut, Watthana, Bangkok',
    secondary: 'Bangkok',
  },
  {
    id: 'local-phloen-chit',
    label: 'Phloen Chit, Pathum Wan, Bangkok',
    secondary: 'Bangkok',
  },
  {
    id: 'local-chidlom',
    label: 'Chidlom, Pathum Wan, Bangkok',
    secondary: 'Bangkok',
  },
  {
    id: 'local-ratchada',
    label: 'Ratchadaphisek, Din Daeng, Bangkok',
    secondary: 'Bangkok',
  },
  { id: 'local-chatuchak', label: 'Chatuchak, Bangkok', secondary: 'Bangkok' },
  {
    id: 'local-rama9',
    label: 'Rama 9, Huai Khwang, Bangkok',
    secondary: 'Bangkok',
  },
  {
    id: 'local-yaowarat',
    label: 'Yaowarat, Samphanthawong, Bangkok',
    secondary: 'Bangkok',
  },
];

export interface AddressAutocompleteFieldProps {
  id?: string;
  label: string;
  placeholder: string;
  searchingLabel: string;
  noResultsLabel: string;
  value: string;
  error?: string;
  suggest?: boolean;
  onChange: (value: string) => void;
  onSelectPin?: (pin: Pin) => void;
}

export function AddressAutocompleteField({
  id = 'studio-profile-address',
  label,
  placeholder,
  searchingLabel,
  noResultsLabel,
  value,
  error,
  suggest = true,
  onChange,
  onSelectPin,
}: AddressAutocompleteFieldProps) {
  const placeSearchEnabled = useFeatureFlag('venue-pin');
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [wantsOpen, setOpen] = useState(false);
  const open = wantsOpen && suggest;
  const [activeIndex, setActiveIndex] = useState(-1);
  const [remoteResults, setRemoteResults] = useState<AddressSuggestion[]>([]);
  const [searching, setSearching] = useState(false);

  const trimmedQuery = value.trim();

  const localResults = useMemo(() => {
    if (!trimmedQuery) return LOCAL_BANGKOK_PLACES.slice(0, 6);
    const q = trimmedQuery.toLowerCase();
    return LOCAL_BANGKOK_PLACES.filter((place) =>
      place.label.toLowerCase().includes(q),
    ).slice(0, 5);
  }, [trimmedQuery]);

  useEffect(() => {
    if (
      !placeSearchEnabled ||
      !open ||
      trimmedQuery.length < MIN_PLACE_QUERY_LENGTH
    ) {
      setRemoteResults([]);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      let places: PlaceMatch[] = [];
      try {
        places = await searchPlaces(trimmedQuery, controller.signal);
      } catch {
        // The typed text stays usable when the search is offline or fails
      }
      if (controller.signal.aborted) return;
      setRemoteResults(
        places.map((place) => ({
          id: place.id,
          label: [place.name, place.address].filter(Boolean).join(', '),
          pin: place.pin,
        })),
      );
      setSearching(false);
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [placeSearchEnabled, open, trimmedQuery]);

  const suggestions = useMemo(() => {
    const seen = new Set<string>();
    const combined: AddressSuggestion[] = [];
    for (const item of [...localResults, ...remoteResults]) {
      const key = item.label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push(item);
    }
    return combined;
  }, [localResults, remoteResults]);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  const selectSuggestion = (suggestion: AddressSuggestion) => {
    onChange(suggestion.label);
    if (suggestion.pin) onSelectPin?.(suggestion.pin);
    setOpen(false);
    setActiveIndex(-1);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open) {
      if (e.key === 'ArrowDown') {
        setOpen(true);
        setActiveIndex(0);
      }
      return;
    }

    if (e.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) =>
        suggestions.length === 0 ? -1 : (prev + 1) % suggestions.length,
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        suggestions.length === 0
          ? -1
          : prev <= 0
            ? suggestions.length - 1
            : prev - 1,
      );
    } else if (
      e.key === 'Enter' &&
      activeIndex >= 0 &&
      suggestions[activeIndex]
    ) {
      e.preventDefault();
      selectSuggestion(suggestions[activeIndex]);
    }
  };

  const showDropdown =
    open &&
    (suggestions.length > 0 ||
      searching ||
      trimmedQuery.length >= MIN_PLACE_QUERY_LENGTH);

  return (
    <div ref={containerRef} className="relative">
      <label
        htmlFor={id}
        className="mb-1.5 block text-[13px] font-semibold text-foreground"
      >
        {label}
      </label>

      <div className="relative">
        <Search
          size={20}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={
            activeIndex >= 0 && suggestions[activeIndex]
              ? `${listboxId}-opt-${activeIndex}`
              : undefined
          }
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
            setActiveIndex(-1);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={`h-[48px] w-full rounded-[16px] border bg-card pl-11 pr-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:border-2 focus:outline-none ${
            error
              ? 'border-destructive focus:border-destructive'
              : 'border-border focus:border-ink/60'
          }`}
        />
      </div>

      {error && (
        <p
          id={`${id}-error`}
          role="alert"
          data-field-error
          className="mt-1 text-[12px] font-semibold text-destructive"
        >
          {error}
        </p>
      )}

      {showDropdown && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={label}
          className="absolute z-20 mt-1.5 max-h-60 w-full overflow-y-auto rounded-[16px] border border-border bg-card py-1.5 shadow-lg"
        >
          {suggestions.map((item, idx) => {
            const isActive = idx === activeIndex;
            return (
              <li
                key={item.id}
                id={`${listboxId}-opt-${idx}`}
                role="option"
                aria-selected={isActive}
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectSuggestion(item);
                }}
                className={`flex cursor-pointer items-start gap-2.5 px-3.5 py-2.5 text-left text-[13px] transition ${
                  isActive
                    ? 'bg-secondary text-foreground'
                    : 'text-foreground hover:bg-secondary/70'
                }`}
              >
                <MapPin
                  size={15}
                  className="mt-0.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="line-clamp-2 leading-snug">{item.label}</span>
              </li>
            );
          })}

          {searching && (
            <li className="flex items-center gap-2 px-3.5 py-2 text-[12px] text-muted-foreground">
              <Loader2
                size={13}
                className="animate-spin shrink-0"
                aria-hidden="true"
              />
              <span>{searchingLabel}</span>
            </li>
          )}

          {!searching &&
            suggestions.length === 0 &&
            trimmedQuery.length >= MIN_PLACE_QUERY_LENGTH && (
              <li className="px-3.5 py-2.5 text-[12px] leading-snug text-muted-foreground">
                {noResultsLabel}
              </li>
            )}
        </ul>
      )}
    </div>
  );
}
