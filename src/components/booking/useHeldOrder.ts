import { useState } from 'react';
import type { Listing } from '../../types';
import {
  parseSelectedOptionsParam,
  optionQuantitiesToInputs,
  type OptionQuantities,
} from '../../utils/bookingOptions';
import { computeBookingTotal } from '../../utils/bookingTotal';

export interface HeldOrder {
  key: string;
  // The last read that still sells this order, so its prices stay on screen when a later one does not
  listing: Listing;
  adults: number;
  youths: number;
  quantities: OptionQuantities;
  firstTotal: number;
}

function parseCount(raw: string): number {
  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
}

function readOrder(
  listing: Listing,
  params: URLSearchParams,
  key: string,
): HeldOrder {
  const pricingOptions = listing.pricingOptions ?? [];
  const quantities = parseSelectedOptionsParam(
    params.get('options'),
    pricingOptions,
  );
  let youths = listing.youthAllowed
    ? parseCount(params.get('youth') ?? params.get('youths') ?? '0')
    : 0;
  let adults = parseCount(params.get('adults') ?? '1');
  if (adults + youths === 0) adults = 1;
  // A Listing with Package Options sells no Youth Seats, so each Guest takes one Seat
  if (pricingOptions.length > 0) {
    adults += youths;
    youths = 0;
  }
  const { total } = computeBookingTotal({
    listing,
    session: null,
    adults,
    youths,
    selectedOptions: optionQuantitiesToInputs(quantities, pricingOptions),
  });
  return { key, listing, adults, youths, quantities, firstTotal: total };
}

function orderProblem(order: HeldOrder, listing: Listing): string | null {
  const ids = Object.keys(order.quantities);
  if (ids.length > 0) {
    const seats = (from: Listing, id: string) =>
      from.pricingOptions?.find((option) => option.id === id)?.seatsPerUnit;
    return ids.some((id) => seats(listing, id) !== seats(order.listing, id))
      ? 'The Host changed the Package Options in your order, so you cannot send it. Go back to review your booking.'
      : null;
  }
  return order.youths > 0 && !listing.youthAllowed
    ? 'The Host no longer takes Youth Seats, so you cannot send this order. Go back to review your booking.'
    : null;
}

// The Guest may have paid for this order, so a later Listing read must never change it
export function useHeldOrder(listing: Listing | null, params: URLSearchParams) {
  const key = ['adults', 'youth', 'youths', 'options']
    .map((name) => params.get(name))
    .join('|');
  const [state, setState] = useState<HeldOrder | null>(null);
  let order = state?.key === key ? state : null;
  if (listing && !order) order = readOrder(listing, params, key);
  else if (listing && order && !orderProblem(order, listing)) {
    if (order.listing !== listing) order = { ...order, listing };
  }
  if (order !== state) setState(order);

  return {
    order,
    orderProblem: order && listing ? orderProblem(order, listing) : null,
  };
}
