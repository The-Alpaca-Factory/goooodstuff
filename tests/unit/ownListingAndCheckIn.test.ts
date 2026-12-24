// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBooking } from './fixtures';
import { GuestRowCard } from '../../src/components/host/GuestRowCard';
import { UpcomingSessions } from '../../src/components/listing/UpcomingSessions';
import type { HostGuestBooking } from '../../src/services/hostGuestsService';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOUR_MS = 60 * 60 * 1000;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

const render = (element: ReturnType<typeof createElement>) =>
  act(() => root.render(createElement(MemoryRouter, null, element)));

describe('Check-in button', () => {
  it('turns on at the opening time with the list left open', () => {
    vi.useFakeTimers();
    const booking = {
      ...makeBooking({ id: 'b1', guestName: 'Nok', ticketCode: 'T-1' }),
      source: 'supabase',
      startsAt: new Date(Date.now() + 13 * HOUR_MS).toISOString(),
      dbStatus: 'confirmed',
      status: 'confirmed',
    } as unknown as HostGuestBooking;
    render(createElement(GuestRowCard, { booking, onCheckIn: () => {} }));
    const button = () =>
      [...container.querySelectorAll('button')].find((b) =>
        /check.?in/i.test(b.textContent ?? ''),
      )!;
    expect(button().disabled).toBe(true);

    act(() => vi.advanceTimersByTime(HOUR_MS + 1000));

    expect(button().disabled).toBe(false);
  });
});

describe('Upcoming sessions', () => {
  const sessions = [
    {
      id: 's1',
      dateIso: '2099-08-20',
      startTime: '18:00',
      endTime: '20:00',
      capacity: 8,
      remainingSeats: 8,
      status: 'open',
    },
  ] as Parameters<typeof UpcomingSessions>[0]['sessions'];
  const props = {
    sessions,
    bookPath: '/listings/pottery/book',
    origin: '/discover' as const,
  };

  it('links each open Session to the date step', () => {
    render(createElement(UpcomingSessions, props));
    expect(container.querySelectorAll('a')).toHaveLength(1);
  });

  it('shows plain rows on the Host’s own Listing', () => {
    render(createElement(UpcomingSessions, { ...props, readOnly: true }));
    expect(container.querySelectorAll('a')).toHaveLength(0);
    expect(container.textContent).toContain('18:00');
    expect(container.textContent).toContain('8');
  });
});
