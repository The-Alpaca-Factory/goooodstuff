import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Check, MapPin, Plus, Store } from 'lucide-react';
import { FAVORITE_NEIGHBORHOODS } from '../../utils/personalization';

export interface HostStudioStepProps {
  studioName: string;
  primaryArea: string;
  hostBio: string;
  onChangeStudioName: (value: string) => void;
  onChangePrimaryArea: (area: string) => void;
  onChangeHostBio: (value: string) => void;
  onContinue: () => void;
}

export function HostStudioStep({
  studioName,
  primaryArea,
  hostBio,
  onChangeStudioName,
  onChangePrimaryArea,
  onChangeHostBio,
  onContinue,
}: HostStudioStepProps) {
  const isPresetArea = FAVORITE_NEIGHBORHOODS.includes(primaryArea);
  const [isOtherSelected, setIsOtherSelected] = useState<boolean>(
    () => !isPresetArea && primaryArea.trim().length > 0,
  );
  const [customArea, setCustomArea] = useState<string>(() =>
    !isPresetArea ? primaryArea : '',
  );
  const [studioError, setStudioError] = useState<string | null>(null);
  const [areaError, setAreaError] = useState<string | null>(null);
  const customAreaInputRef = useRef<HTMLInputElement>(null);
  const shouldFocusOtherRef = useRef(false);

  useEffect(() => {
    if (isOtherSelected && shouldFocusOtherRef.current) {
      shouldFocusOtherRef.current = false;
      customAreaInputRef.current?.focus();
    }
  }, [isOtherSelected]);

  const handleSelectPresetArea = (area: string) => {
    setIsOtherSelected(false);
    setAreaError(null);
    onChangePrimaryArea(area);
  };

  const handleSelectOtherArea = () => {
    shouldFocusOtherRef.current = true;
    setIsOtherSelected(true);
    setAreaError(null);
    onChangePrimaryArea(customArea);
    if (isOtherSelected) {
      customAreaInputRef.current?.focus();
    }
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    let hasError = false;

    if (!studioName.trim()) {
      setStudioError('Please enter your studio or brand name.');
      hasError = true;
    } else {
      setStudioError(null);
    }

    if (isOtherSelected && !customArea.trim()) {
      setAreaError('Please enter your Bangkok neighborhood.');
      hasError = true;
    } else {
      setAreaError(null);
    }

    if (hasError) return;

    if (isOtherSelected) {
      onChangePrimaryArea(customArea.trim());
    }
    onContinue();
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex-1 overflow-y-auto px-6 pb-6 pt-3">
        <h1 className="gs-title text-[36px] leading-[1.03] text-foreground">
          Tell us about your studio
        </h1>
        <p className="mt-2 text-[14.5px] leading-relaxed text-muted-foreground">
          We&apos;ll pre-fill your workshops and guest tickets with these
          details.
        </p>

        <div className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="host-onboarding-studio-name"
              className="mb-2 block text-[13px] font-bold tracking-tight text-foreground"
            >
              Studio or Brand Name <span className="text-destructive">*</span>
            </label>
            <div className="relative">
              <Store
                size={17}
                strokeWidth={2}
                aria-hidden="true"
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <input
                id="host-onboarding-studio-name"
                type="text"
                value={studioName}
                onChange={(e) => {
                  onChangeStudioName(e.target.value);
                  if (studioError) setStudioError(null);
                }}
                placeholder="e.g. Ari Clay Studio"
                autoFocus
                aria-invalid={Boolean(studioError)}
                aria-describedby={
                  studioError ? 'host-onboarding-studio-error' : undefined
                }
                className={`h-13.5 w-full rounded-2xl border bg-white pl-11 pr-4 text-[15px] font-medium text-foreground placeholder:text-muted-foreground/75 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
                  studioError
                    ? 'border-destructive focus:border-destructive focus:ring-destructive/15'
                    : 'border-border focus:border-[var(--ink)] focus:ring-[var(--ink)]/10'
                }`}
              />
            </div>
            {studioError && (
              <p
                id="host-onboarding-studio-error"
                role="alert"
                className="mt-1.5 text-[12.5px] font-medium text-destructive"
              >
                {studioError}
              </p>
            )}
          </div>

          <div>
            <span className="mb-2.5 block text-[13px] font-bold tracking-tight text-foreground">
              Primary Bangkok Neighborhood
            </span>
            <div
              role="radiogroup"
              aria-label="Primary Bangkok Neighborhood"
              className="flex flex-wrap gap-2"
            >
              {FAVORITE_NEIGHBORHOODS.map((area) => {
                const active = !isOtherSelected && primaryArea === area;
                return (
                  <button
                    key={area}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => handleSelectPresetArea(area)}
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
                    <span>{area}</span>
                  </button>
                );
              })}

              <button
                type="button"
                role="radio"
                aria-checked={isOtherSelected}
                onClick={handleSelectOtherArea}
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
                <label
                  htmlFor="host-onboarding-custom-area"
                  className="sr-only"
                >
                  Custom neighborhood
                </label>
                <div className="relative">
                  <MapPin
                    size={17}
                    strokeWidth={2}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <input
                    ref={customAreaInputRef}
                    id="host-onboarding-custom-area"
                    type="text"
                    value={customArea}
                    onChange={(e) => {
                      const next = e.target.value;
                      setCustomArea(next);
                      onChangePrimaryArea(next);
                      if (areaError && next.trim()) setAreaError(null);
                    }}
                    placeholder="Enter neighborhood (e.g. Ekkamai, Silom, Charoen Krung)"
                    aria-invalid={Boolean(areaError)}
                    aria-describedby={
                      areaError ? 'host-onboarding-area-error' : undefined
                    }
                    className={`h-13 w-full rounded-2xl border bg-white pl-11 pr-4 text-[14.5px] font-medium text-foreground placeholder:text-muted-foreground/75 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
                      areaError
                        ? 'border-destructive focus:border-destructive focus:ring-destructive/15'
                        : 'border-border focus:border-[var(--ink)] focus:ring-[var(--ink)]/10'
                    }`}
                  />
                </div>
                {areaError && (
                  <p
                    id="host-onboarding-area-error"
                    role="alert"
                    className="mt-1.5 text-[12.5px] font-medium text-destructive"
                  >
                    {areaError}
                  </p>
                )}
              </div>
            )}
          </div>

          <div>
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <label
                htmlFor="host-onboarding-bio"
                className="block text-[13px] font-bold tracking-tight text-foreground"
              >
                Short Host Bio
              </label>
              <span className="text-[11.5px] font-medium text-muted-foreground">
                Optional
              </span>
            </div>
            <textarea
              id="host-onboarding-bio"
              rows={3}
              value={hostBio}
              onChange={(e) => onChangeHostBio(e.target.value)}
              placeholder="Small-group stoneware workshops in a sunlit Ari shophouse."
              className="w-full resize-none rounded-2xl border border-border bg-white px-4 py-3 text-[14.5px] leading-relaxed text-foreground placeholder:text-muted-foreground/75 transition focus:border-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/10 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
            />
          </div>
        </div>
      </div>

      <div className="shrink-0 border-t border-border/60 bg-background/95 px-6 pb-7 pt-4 backdrop-blur-sm">
        <button
          type="submit"
          className="gs-btn w-full bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_6px_20px_-6px_rgba(62,240,72,0.55)] hover:opacity-95"
        >
          <span>Continue</span>
          <ArrowRight size={17} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}
