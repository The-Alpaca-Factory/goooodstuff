import type {
  PricingOption,
  SelectedBookingOption,
  SelectedBookingOptionInput,
} from '../../shared/types';

export type OptionQuantities = Record<string, number>;

export function optionQuantitiesToInputs(
  quantities: OptionQuantities,
  pricingOptions: readonly PricingOption[],
): SelectedBookingOptionInput[] {
  const result: SelectedBookingOptionInput[] = [];
  for (const option of pricingOptions) {
    const qty = Math.floor(quantities[option.id] ?? 0);
    if (qty > 0) {
      result.push({ id: option.id, quantity: qty });
    }
  }
  return result;
}

export function resolveSelectedBookingOptions(
  quantities: OptionQuantities,
  pricingOptions: readonly PricingOption[],
): SelectedBookingOption[] {
  const result: SelectedBookingOption[] = [];
  for (const option of pricingOptions) {
    const qty = Math.floor(quantities[option.id] ?? 0);
    if (qty > 0) {
      result.push({
        id: option.id,
        name: option.name,
        unitPrice: Math.max(0, Math.round(option.price)),
        seatsPerUnit: Math.max(1, Math.floor(option.seatsPerUnit)),
        quantity: qty,
      });
    }
  }
  return result;
}

export function getTotalOptionSeats(
  quantities: OptionQuantities,
  pricingOptions: readonly PricingOption[],
): number {
  let total = 0;
  for (const option of pricingOptions) {
    const qty = Math.floor(quantities[option.id] ?? 0);
    if (qty > 0) {
      total += qty * Math.max(1, Math.floor(option.seatsPerUnit));
    }
  }
  return total;
}

export function clampOptionQuantities(
  quantities: OptionQuantities,
  pricingOptions: readonly PricingOption[],
  maxSelectableSeats: number,
): OptionQuantities {
  if (maxSelectableSeats < 1 || pricingOptions.length === 0) {
    return {};
  }
  const next: OptionQuantities = {};
  let usedSeats = 0;
  for (const option of pricingOptions) {
    const rawQty = Math.floor(quantities[option.id] ?? 0);
    if (rawQty <= 0) continue;
    const seatsPerUnit = Math.max(1, Math.floor(option.seatsPerUnit));
    const room = maxSelectableSeats - usedSeats;
    const fitQty = Math.min(rawQty, Math.floor(room / seatsPerUnit));
    if (fitQty > 0) {
      next[option.id] = fitQty;
      usedSeats += fitQty * seatsPerUnit;
    }
  }
  return next;
}

export function parseSelectedOptionsParam(
  raw: string | null,
  pricingOptions: readonly PricingOption[],
): OptionQuantities {
  if (!raw || pricingOptions.length === 0) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return {};
    const validIds = new Set(pricingOptions.map((opt) => opt.id));
    const next: OptionQuantities = {};
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as { id?: unknown; quantity?: unknown };
      if (typeof obj.id !== 'string' || !validIds.has(obj.id)) continue;
      if (typeof obj.quantity !== 'number' || !Number.isFinite(obj.quantity)) {
        continue;
      }
      const qty = Math.floor(obj.quantity);
      if (qty > 0 && next[obj.id] === undefined) {
        next[obj.id] = qty;
      }
    }
    return next;
  } catch {
    return {};
  }
}

export function encodeSelectedOptionsParam(
  quantities: OptionQuantities,
  pricingOptions: readonly PricingOption[],
): string | null {
  const inputs = optionQuantitiesToInputs(quantities, pricingOptions);
  if (inputs.length === 0) return null;
  return JSON.stringify(inputs);
}

export function buildInitialOptionQuantities(
  pricingOptions: readonly PricingOption[],
  maxSelectableSeats: number,
  rawParam: string | null,
): OptionQuantities {
  if (pricingOptions.length === 0 || maxSelectableSeats < 1) {
    return {};
  }
  const parsed = clampOptionQuantities(
    parseSelectedOptionsParam(rawParam, pricingOptions),
    pricingOptions,
    maxSelectableSeats,
  );
  if (getTotalOptionSeats(parsed, pricingOptions) > 0) {
    return parsed;
  }
  const firstFitting = pricingOptions.find(
    (opt) => Math.max(1, Math.floor(opt.seatsPerUnit)) <= maxSelectableSeats,
  );
  return firstFitting ? { [firstFitting.id]: 1 } : {};
}

export function areOptionQuantitiesEqual(
  a: OptionQuantities,
  b: OptionQuantities,
  pricingOptions: readonly PricingOption[],
): boolean {
  for (const opt of pricingOptions) {
    if (Math.floor(a[opt.id] ?? 0) !== Math.floor(b[opt.id] ?? 0)) {
      return false;
    }
  }
  return true;
}

// Identical as create_free_booking sees it: ids and quantities, in any order
export function selectedOptionsKey(
  options: readonly { id: string; quantity: number }[] | null | undefined,
): string {
  return JSON.stringify(
    (options ?? []).map((o) => [o.id.trim(), o.quantity] as const).sort(),
  );
}
