import type { FormEvent } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import type { StudioAddress } from '../../types';

export interface HostLocationStepProps {
  address: StudioAddress;
  submitting: boolean;
  onChangeAddress: (patch: Partial<StudioAddress>) => void;
  onFinish: () => void;
}

export function HostLocationStep({
  address,
  submitting,
  onChangeAddress,
  onFinish,
}: HostLocationStepProps) {
  const canFinish =
    Boolean(
      address.line1.trim() &&
        address.city.trim() &&
        address.postalCode.trim()
    ) && !submitting;

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canFinish) return;
    onFinish();
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex-1 overflow-y-auto px-6 pb-6 pt-4">
        <h1 className="gs-title text-[36px] leading-[1.05] text-foreground">
          Where are you located?
        </h1>
        <p className="mt-2 text-[14px] leading-[1.4] text-muted-foreground">
          We&apos;ll boost your workshop in guests preferred area.
        </p>

        <div className="mt-6 flex flex-col gap-6">
          <div>
            <label
              htmlFor="host-address-line1"
              className="mb-2 block text-[14px] font-bold text-foreground"
            >
              Address line 1
            </label>
            <input
              id="host-address-line1"
              type="text"
              autoComplete="address-line1"
              autoFocus
              value={address.line1}
              onChange={(e) => onChangeAddress({ line1: e.target.value })}
              className="h-14 w-full rounded-2xl border border-border bg-card px-3.5 text-[14px] text-foreground transition focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="host-address-line2"
              className="mb-2 block text-[14px] font-bold text-foreground"
            >
              Address line 2 (optional)
            </label>
            <input
              id="host-address-line2"
              type="text"
              autoComplete="address-line2"
              value={address.line2 ?? ''}
              onChange={(e) => onChangeAddress({ line2: e.target.value })}
              className="h-14 w-full rounded-2xl border border-border bg-card px-3.5 text-[14px] text-foreground transition focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="host-address-city"
              className="mb-2 block text-[14px] font-bold text-foreground"
            >
              City
            </label>
            <input
              id="host-address-city"
              type="text"
              autoComplete="address-level2"
              value={address.city}
              onChange={(e) => onChangeAddress({ city: e.target.value })}
              className="h-14 w-full rounded-2xl border border-border bg-card px-3.5 text-[14px] text-foreground transition focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="host-address-postal"
              className="mb-2 block text-[14px] font-bold text-foreground"
            >
              Postal code
            </label>
            <input
              id="host-address-postal"
              type="text"
              inputMode="numeric"
              autoComplete="postal-code"
              value={address.postalCode}
              onChange={(e) => onChangeAddress({ postalCode: e.target.value })}
              className="h-14 w-full rounded-2xl border border-border bg-card px-3.5 text-[14px] text-foreground transition focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="shrink-0 border-t border-border/70 bg-background px-6 pb-10 pt-4">
        <button
          type="submit"
          disabled={!canFinish}
          className={`gs-btn w-full ${
            canFinish
              ? 'bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_7px_14px_rgba(0,220,60,0.18)] hover:opacity-95'
              : 'bg-border text-muted-foreground opacity-100!'
          }`}
        >
          {submitting ? (
            <>
              <Loader2 size={17} className="animate-spin" aria-hidden="true" />
              <span>FINISHING...</span>
            </>
          ) : (
            <>
              <span>FINISH SETUP</span>
              <ArrowRight size={18} strokeWidth={2.3} aria-hidden="true" />
            </>
          )}
        </button>
      </div>
    </form>
  );
}
