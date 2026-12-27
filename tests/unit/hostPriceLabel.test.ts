// @vitest-environment jsdom
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DeleteListingModal } from '../../src/components/host/DeleteListingModal';
import { GuestSummaryPanel } from '../../src/components/host/GuestSummaryPanel';
import { HostListingCard } from '../../src/components/host/HostListingCard';
import i18n from '../../src/i18n/i18n';
import type { Listing } from '../../shared/types';
import { makeWorkshop } from './fixtures';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const option = (id: string, price: number) => ({
  id,
  name: id,
  price,
  seatsPerUnit: 1,
});

const mixed = makeWorkshop({
  price: 0,
  pricingOptions: [option('free', 0), option('paid', 500)],
});
const free = makeWorkshop({
  price: 0,
  pricingOptions: [option('a', 0), option('b', 0)],
});

const noop = () => {};

const SCREENS: Array<[string, (listing: Listing) => ReactElement]> = [
  [
    'Host Studio card',
    (listing) =>
      createElement(HostListingCard, {
        listing,
        metrics: {
          bookedGuests: 0,
          checkedInGuests: 0,
          pendingSlipsCount: 0,
          overdueSlipsCount: 0,
        },
        isBusy: false,
        onPublish: noop,
        onDuplicate: noop,
        onDelete: noop,
      }),
  ],
  [
    'Guest List header',
    (listing) =>
      createElement(GuestSummaryPanel, {
        listing,
        summaryStats: {
          bookedSeats: 0,
          capacityForScope: 8,
          checkedInBookings: 0,
          revenue: 1,
          overdueCount: 0,
          refundPendingCount: 0,
        } as never,
        selectedDate: 'all',
        statusFilter: 'all',
        onStatusFilterChange: noop,
      }),
  ],
  [
    'delete modal',
    (listing) =>
      createElement(DeleteListingModal, {
        listing,
        onClose: noop,
        onConfirm: noop,
      }),
  ],
];

describe.each(SCREENS)('price text on the %s', (_, screen) => {
  let container: HTMLDivElement;
  let root: Root;

  const show = async (listing: Listing) => {
    await act(async () =>
      root.render(createElement(MemoryRouter, null, screen(listing))),
    );
    return container.textContent ?? '';
  };

  beforeEach(() => {
    container = document.createElement('div');
    root = createRoot(container);
  });

  afterEach(async () => {
    act(() => root.unmount());
    await act(async () => void (await i18n.changeLanguage('en')));
  });

  it('shows the lowest price for a free and paid mix', async () => {
    const text = await show(mixed);
    expect(text).toContain('From ฿0');
    expect(text).not.toContain('Free');
  });

  it('shows Free for a Free Listing in both languages', async () => {
    expect(await show(free)).toContain('Free');
    await act(async () => void (await i18n.changeLanguage('th')));
    expect(await show(free)).toContain('ฟรี');
  });
});
