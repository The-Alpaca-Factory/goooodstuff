import { useEffect, useRef } from 'react';
import { Check, MapPin, Plus } from 'lucide-react';
import { BANGKOK_NEIGHBORHOODS } from '../../utils/neighborhoods';

interface LocationFieldsProps {
  neighborhood: string;
  isOtherSelected: boolean;
  customNeighborhood: string;
  meetingPoint: string;
  meetingNote: string;
  neighborhoodError?: string;
  meetingPointError?: string;
  onSelectPresetNeighborhood: (name: string) => void;
  onSelectOtherNeighborhood: () => void;
  onChangeCustomNeighborhood: (value: string) => void;
  onChangeMeetingPoint: (meetingPoint: string) => void;
  onChangeMeetingNote: (meetingNote: string) => void;
}

export function LocationFields({
  neighborhood,
  isOtherSelected,
  customNeighborhood,
  meetingPoint,
  meetingNote,
  neighborhoodError,
  meetingPointError,
  onSelectPresetNeighborhood,
  onSelectOtherNeighborhood,
  onChangeCustomNeighborhood,
  onChangeMeetingPoint,
  onChangeMeetingNote,
}: LocationFieldsProps) {
  const customInputRef = useRef<HTMLInputElement>(null);
  const shouldFocusCustomRef = useRef(false);

  useEffect(() => {
    if (isOtherSelected && shouldFocusCustomRef.current) {
      shouldFocusCustomRef.current = false;
      customInputRef.current?.focus();
    }
  }, [isOtherSelected]);

  const handleOtherClick = () => {
    shouldFocusCustomRef.current = true;
    onSelectOtherNeighborhood();
    if (isOtherSelected) {
      customInputRef.current?.focus();
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <span className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
          Neighborhood <span className="text-destructive">*</span>
        </span>

        <div
          role="radiogroup"
          aria-label="Workshop neighborhood"
          className="mt-2 flex flex-wrap gap-2"
        >
          {BANGKOK_NEIGHBORHOODS.map((preset) => {
            const active =
              !isOtherSelected &&
              neighborhood.trim().toLowerCase() === preset.name.toLowerCase();
            return (
              <button
                key={preset.name}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onSelectPresetNeighborhood(preset.name)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-bold transition active:scale-95 ${
                  active
                    ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                    : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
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
            aria-checked={isOtherSelected}
            onClick={handleOtherClick}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-bold transition active:scale-95 ${
              isOtherSelected
                ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
            }`}
          >
            {isOtherSelected ? (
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

        {isOtherSelected && (
          <div className="mt-3">
            <label htmlFor="host-custom-neighborhood" className="sr-only">
              Custom Bangkok neighborhood
            </label>
            <div className="relative">
              <MapPin
                size={16}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                ref={customInputRef}
                id="host-custom-neighborhood"
                type="text"
                value={customNeighborhood}
                onChange={(e) => onChangeCustomNeighborhood(e.target.value)}
                placeholder="Enter neighborhood (e.g. Ekkamai, Silom, Charoen Krung)"
                aria-label="Custom neighborhood name"
                aria-invalid={Boolean(neighborhoodError)}
                aria-describedby={
                  neighborhoodError
                    ? 'host-custom-neighborhood-error'
                    : undefined
                }
                className={`w-full rounded-2xl border bg-white py-3 pl-10 pr-4 text-[14px] font-medium text-foreground placeholder:text-muted-foreground/65 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
                  neighborhoodError
                    ? 'border-destructive focus:border-destructive focus:ring-destructive/15'
                    : 'border-border focus:border-[var(--ink)] focus:ring-[var(--ink)]/10'
                }`}
              />
            </div>
            {neighborhoodError && (
              <p
                id="host-custom-neighborhood-error"
                role="alert"
                className="mt-1.5 text-[12px] font-semibold text-destructive"
              >
                {neighborhoodError}
              </p>
            )}
          </div>
        )}
      </div>

      <div>
        <label
          htmlFor="host-meeting-point"
          className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
        >
          Meeting point <span className="text-destructive">*</span>
        </label>
        <div className="relative mt-1.5">
          <MapPin
            size={16}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id="host-meeting-point"
            type="text"
            value={meetingPoint}
            onChange={(e) => onChangeMeetingPoint(e.target.value)}
            placeholder="e.g. Soi Ari 4, 2 min from BTS Ari"
            aria-invalid={Boolean(meetingPointError)}
            className={`w-full rounded-2xl border bg-white py-3 pl-10 pr-4 text-[14px] font-medium text-foreground placeholder:text-muted-foreground/65 focus:outline-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
              meetingPointError
                ? 'border-destructive focus:border-destructive'
                : 'border-border focus:border-[var(--ink)]'
            }`}
          />
        </div>
        {meetingPointError && (
          <p className="mt-1.5 text-[12px] font-semibold text-destructive">
            {meetingPointError}
          </p>
        )}

        <input
          type="text"
          value={meetingNote}
          onChange={(e) => onChangeMeetingNote(e.target.value)}
          placeholder="Arrival directions (optional — e.g. look for the green gate)"
          aria-label="Arrival directions"
          className="mt-2 w-full rounded-2xl border border-border bg-white px-4 py-2.5 text-[13px] text-foreground placeholder:text-muted-foreground/65 focus:border-[var(--ink)] focus:outline-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
        />
      </div>
    </div>
  );
}
