// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Listing, Session } from '../../shared/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  addWalkIn: vi.fn(),
  showToast: vi.fn(),
  track: vi.fn(),
  invalidateListing: vi.fn(),
}));
vi.mock('../../src/services/listingPrefetch', () => ({
  invalidateListingCache: mocks.invalidateListing,
}));

vi.mock('../../src/services/analytics', () => ({ track: mocks.track }));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    bookingActions: { addWalkIn: mocks.addWalkIn },
    showToast: mocks.showToast,
  }),
}));

import { AddWalkInModal } from '../../src/components/host/AddWalkInModal';
import { makeWorkshop } from './fixtures';

function session(
  id: string,
  dateIso: string,
  startTime: string,
  remainingSeats: number,
  status: Session['status'] = 'open',
): Session {
  return {
    id,
    listingId: 'l1',
    startsAt: `${dateIso}T${startTime}:00+07:00`,
    endsAt: `${dateIso}T${startTime}:00+07:00`,
    dateIso,
    startTime,
    endTime: startTime,
    capacity: 10,
    bookedSeats: 10 - remainingSeats,
    remainingSeats,
    status,
  } as Session;
}

const D1 = '2026-12-20';
const D2 = '2026-12-21';
const D3 = '2026-12-22';

function makeSessions(): Session[] {
  return [
    session('d', D2, '14:00', 6),
    session('a', D1, '09:00', 0),
    session('b', D1, '13:00', 5),
    session('c', D2, '10:00', 2),
    session('e', D3, '10:00', 0),
    session('x', '2026-12-19', '10:00', 9, 'cancelled'),
  ];
}

function makeListing(patch: Partial<Listing> = {}): Listing {
  return makeWorkshop({
    title: 'Clay Workshop',
    slug: 'clay',
    price: 500,
    youthAllowed: true,
    youthPrice: 300,
    defaultDate: '2026-12-31',
    sessions: makeSessions(),
    ...patch,
  });
}

const NAME = '#walkin-guest-name';
const CONTACT = '#walkin-guest-contact';
const NOTE = '#walkin-guest-note';
const NAME_ERROR = 'Please enter the guest’s name';
const NO_SESSION = 'Please select a session for this walk-in guest.';

let container: HTMLDivElement;
let root: Root;
let onClose: ReturnType<typeof vi.fn>;
let onAdded: ReturnType<typeof vi.fn>;

async function render(
  props: {
    open?: boolean;
    listing?: Listing;
    defaultDate?: string;
  } = {},
) {
  await act(async () => {
    root.render(
      createElement(AddWalkInModal, {
        open: props.open ?? true,
        listing: props.listing ?? makeListing(),
        defaultDate: props.defaultDate,
        onClose,
        onAdded,
      }),
    );
  });
}

function field(selector: string) {
  return container.querySelector(selector) as HTMLInputElement;
}

async function type(selector: string, value: string) {
  const el = field(selector);
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function button(match: string | RegExp) {
  return [...container.querySelectorAll('button')].find((b) =>
    typeof match === 'string'
      ? (b.getAttribute('aria-label') ?? b.textContent?.trim()) === match
      : match.test(b.getAttribute('aria-label') ?? b.textContent ?? ''),
  )!;
}

async function click(match: string | RegExp) {
  await act(async () => button(match).click());
}

async function submit() {
  await act(async () => {
    container
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
}

function dateButtons() {
  return [...container.querySelectorAll('button[aria-pressed]')].filter(
    (b) => !/left|Full/.test(b.textContent ?? ''),
  ) as HTMLButtonElement[];
}

function sessionButtons() {
  return [...container.querySelectorAll('button[aria-pressed]')].filter((b) =>
    /left|Full/.test(b.textContent ?? ''),
  ) as HTMLButtonElement[];
}

function selectedTime() {
  const b = sessionButtons().find(
    (x) => x.getAttribute('aria-pressed') === 'true',
  );
  return b?.textContent?.slice(0, 5);
}

function counts() {
  const spans = [...container.querySelectorAll('span[aria-live="polite"]')];
  return spans.map((s) => Number(s.textContent));
}

function summary() {
  return /(\d+) \/ (\d+) left|Session is full/.exec(
    container.textContent ?? '',
  )![0];
}

function alertText() {
  return container.querySelector('[role="alert"]')?.textContent?.trim() ?? null;
}

function nameError() {
  return (
    [...container.querySelectorAll('p')].find((p) =>
      p.className.includes('text-destructive'),
    )?.textContent ?? null
  );
}

async function pickDate(index: number) {
  await act(async () => dateButtons()[index].click());
}

async function pickSession(time: string) {
  await act(async () =>
    sessionButtons()
      .find((b) => b.textContent!.startsWith(time))!
      .click(),
  );
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  onClose = vi.fn();
  onAdded = vi.fn();
  mocks.addWalkIn.mockReset().mockResolvedValue({ booking: { id: 'bk1' } });
  mocks.showToast.mockReset();
  mocks.track.mockReset();
  mocks.invalidateListing.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Walk-in Guest form: defaults', () => {
  it('starts on the first date with an open Session and picks that Session', async () => {
    await render();
    expect(dateButtons()).toHaveLength(3);
    expect(dateButtons()[0].getAttribute('aria-pressed')).toBe('true');
    expect(selectedTime()).toBe('13:00');
    expect(sessionButtons()).toHaveLength(2);
    expect(counts()).toEqual([1, 0]);
    expect(summary()).toBe('1 / 5 left');
    expect(field(NAME).value).toBe('');
  });

  it('uses the default date when it has Sessions', async () => {
    await render({ defaultDate: D2 });
    expect(dateButtons()[1].getAttribute('aria-pressed')).toBe('true');
    expect(selectedTime()).toBe('10:00');
  });

  it('ignores a default date without Sessions', async () => {
    await render({ defaultDate: '2026-12-19' });
    expect(dateButtons()[0].getAttribute('aria-pressed')).toBe('true');
  });

  it('picks the first Session of a date when all are full', async () => {
    await render({
      listing: makeListing({ sessions: [session('e', D3, '10:00', 0)] }),
    });
    expect(selectedTime()).toBe('10:00');
    expect(summary()).toBe('Session is full');
    expect(button('SESSION FULL').hasAttribute('disabled')).toBe(true);
  });

  it('shows no dates and a disabled submit when there are no Sessions', async () => {
    await render({ listing: makeListing({ sessions: [] }) });
    expect(container.textContent).toContain('No active sessions scheduled yet');
    expect(button('ADD WALK-IN GUEST').hasAttribute('disabled')).toBe(true);
    expect(container.textContent).not.toContain('SESSION FULL');
  });

  it('prices the estimated total from adults and youth', async () => {
    await render();
    await click('Increase youth');
    await click('Increase adults');
    expect(counts()).toEqual([2, 1]);
    expect(container.textContent).toContain('฿1,300');
  });

  it('hides youth and prices adults only when the listing has no youth', async () => {
    await render({ listing: makeListing({ youthAllowed: false }) });
    expect(counts()).toEqual([1]);
    expect(container.textContent).not.toContain('Youth (8–17)');
  });
});

describe('Walk-in Guest form: counters', () => {
  it('stops at the seats left and at one guest', async () => {
    await render();
    for (let i = 0; i < 8; i++) await click('Increase adults');
    expect(counts()).toEqual([5, 0]);
    expect(summary()).toBe('5 / 5 left');
    expect(button('Increase youth').hasAttribute('disabled')).toBe(true);
    for (let i = 0; i < 8; i++) await click('Decrease adults');
    expect(counts()).toEqual([1, 0]);
    expect(button('Decrease adults').hasAttribute('disabled')).toBe(true);
  });

  it('lets adults go to zero when a youth is present', async () => {
    await render();
    await click('Increase youth');
    await click('Decrease adults');
    expect(counts()).toEqual([0, 1]);
    expect(button('Decrease youth').hasAttribute('disabled')).toBe(true);
  });
});

describe('Walk-in Guest form: choosing a date or Session', () => {
  async function fillFive() {
    await click('Increase adults');
    await click('Increase adults');
    await click('Increase youth');
    await click('Increase youth');
    expect(counts()).toEqual([3, 2]);
  }

  it('lowers the count to the seats of the first open Session on a new date', async () => {
    await render();
    await fillFive();
    await pickDate(1);
    expect(selectedTime()).toBe('10:00');
    expect(counts()).toEqual([2, 0]);
  });

  it('keeps the count on a new date when it fits', async () => {
    await render();
    await click('Increase youth');
    await pickDate(1);
    expect(counts()).toEqual([1, 1]);
    expect(summary()).toBe('2 / 2 left');
  });

  it('lowers a date with only full Sessions to one adult', async () => {
    await render();
    await fillFive();
    await pickDate(2);
    expect(selectedTime()).toBe('10:00');
    expect(counts()).toEqual([1, 0]);
    expect(summary()).toBe('Session is full');
  });

  it('lowers the count to the seats of a chosen Session', async () => {
    await render({ defaultDate: D2 });
    await pickSession('14:00');
    await fillFive();
    await pickSession('10:00');
    expect(counts()).toEqual([2, 0]);
  });

  it('keeps the count when a larger Session is chosen', async () => {
    await render({ defaultDate: D2 });
    await click('Increase adults');
    await pickSession('14:00');
    expect(counts()).toEqual([2, 0]);
  });

  it('keeps the count when a full Session is chosen, then refuses at submit', async () => {
    await render();
    await click('Increase adults');
    await pickSession('09:00');
    expect(selectedTime()).toBe('09:00');
    expect(counts()).toEqual([2, 0]);
    await type(NAME, 'Somchai');
    await submit();
    expect(alertText()).toBe('Only 0 seats remaining for this session.');
    expect(mocks.addWalkIn).not.toHaveBeenCalled();
  });

  it('keeps the typed values when a date or Session is chosen', async () => {
    await render();
    await type(NAME, 'Somchai');
    await type(CONTACT, '081');
    await type(NOTE, 'vegetarian');
    await click('Check in immediately');
    await pickDate(1);
    await pickSession('14:00');
    expect(field(NAME).value).toBe('Somchai');
    expect(field(CONTACT).value).toBe('081');
    expect(field(NOTE).value).toBe('vegetarian');
    expect(button('Check in immediately').getAttribute('aria-checked')).toBe(
      'true',
    );
  });
});

describe('Walk-in Guest form: resetting', () => {
  async function typeEverything() {
    await type(NAME, 'Somchai');
    await type(CONTACT, '081');
    await type(NOTE, 'vegetarian');
    await click('Check in immediately');
    await click('Increase adults');
    await click('Increase youth');
    await pickDate(1);
  }

  it('resets every value when it opens again', async () => {
    await render();
    await typeEverything();
    await render({ open: false });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    await render();
    expect(field(NAME).value).toBe('');
    expect(field(CONTACT).value).toBe('');
    expect(field(NOTE).value).toBe('');
    expect(button('Check in immediately').getAttribute('aria-checked')).toBe(
      'false',
    );
    expect(counts()).toEqual([1, 0]);
    expect(dateButtons()[0].getAttribute('aria-pressed')).toBe('true');
    expect(selectedTime()).toBe('13:00');
  });

  it('clears the errors when it opens again', async () => {
    await render();
    await submit();
    expect(nameError()).toBe(NAME_ERROR);
    await type(NAME, 'Somchai');
    await pickSession('09:00');
    await submit();
    expect(alertText()).toBe('Only 0 seats remaining for this session.');
    await render({ open: false });
    await render();
    expect(nameError()).toBeNull();
    expect(alertText()).toBeNull();
  });

  function sessionsWith(
    change: (sessions: Session[]) => Session[],
  ): Partial<Parameters<typeof render>[0]> {
    return { listing: makeListing({ sessions: change(makeSessions()) }) };
  }

  it('keeps every typed and chosen value when its Sessions change while open', async () => {
    await render();
    await typeEverything();
    await pickSession('14:00');
    await render(
      sessionsWith((all) => [
        ...all.filter((s) => s.id !== 'd'),
        session('d', D2, '14:00', 4),
        session('z', D2, '17:00', 4),
      ]),
    );
    expect(field(NAME).value).toBe('Somchai');
    expect(field(CONTACT).value).toBe('081');
    expect(field(NOTE).value).toBe('vegetarian');
    expect(button('Check in immediately').getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(counts()).toEqual([2, 0]);
    expect(dateButtons()[1].getAttribute('aria-pressed')).toBe('true');
    expect(selectedTime()).toBe('14:00');
    expect(summary()).toBe('2 / 4 left');
    expect(sessionButtons()).toHaveLength(3);
    expect(alertText()).toBeNull();
  });

  it.each([
    ['removed', (all: Session[]) => all.filter((s) => s.id !== 'b')],
    [
      'cancelled',
      (all: Session[]) =>
        all.map((s) =>
          s.id === 'b' ? { ...s, status: 'cancelled' as const } : s,
        ),
    ],
  ])(
    'keeps the text and asks for a Session when the chosen one is %s',
    async (_label, change) => {
      await render();
      await type(NAME, 'Somchai');
      expect(selectedTime()).toBe('13:00');
      await render(sessionsWith(change));
      expect(field(NAME).value).toBe('Somchai');
      expect(selectedTime()).toBeUndefined();
      expect(alertText()).toBe(NO_SESSION);
      expect(button('SELECT A SESSION').hasAttribute('disabled')).toBe(true);
      expect(container.textContent).not.toContain('Session is full');
      await submit();
      expect(mocks.addWalkIn).not.toHaveBeenCalled();
      expect(alertText()).toBe(NO_SESSION);

      await render(
        sessionsWith((all) => [...change(all), session('z', D1, '17:00', 4)]),
      );
      expect(selectedTime()).toBeUndefined();
      expect(alertText()).toBe(NO_SESSION);

      await pickSession('17:00');
      expect(alertText()).toBeNull();
      await submit();
      expect(mocks.addWalkIn).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ sessionId: 'z', guestName: 'Somchai' }),
      );
    },
  );

  it('asks for a Session when the whole chosen date is gone', async () => {
    await render();
    await type(NAME, 'Somchai');
    await render(sessionsWith((all) => all.filter((s) => s.dateIso !== D1)));
    expect(field(NAME).value).toBe('Somchai');
    expect(alertText()).toBe(NO_SESSION);
    expect(sessionButtons()).toHaveLength(0);
    await pickDate(0);
    expect(alertText()).toBeNull();
    expect(selectedTime()).toBe('10:00');
  });

  it('keeps the guest count when fewer Seats are left, then refuses at submit', async () => {
    await render();
    await type(NAME, 'Somchai');
    await click('Increase adults');
    await click('Increase adults');
    await render(
      sessionsWith((all) =>
        all.map((s) => (s.id === 'b' ? session('b', D1, '13:00', 2) : s)),
      ),
    );
    expect(counts()).toEqual([3, 0]);
    expect(summary()).toBe('3 / 2 left');
    await submit();
    expect(alertText()).toBe('Only 2 seats remaining for this session.');
    expect(mocks.addWalkIn).not.toHaveBeenCalled();
  });

  it('picks the default Session and keeps the text when the Sessions load late', async () => {
    await render({ listing: makeListing({ sessions: [] }) });
    await type(NAME, 'Somchai');
    await render();
    expect(field(NAME).value).toBe('Somchai');
    expect(dateButtons()[0].getAttribute('aria-pressed')).toBe('true');
    expect(selectedTime()).toBe('13:00');
    expect(alertText()).toBeNull();
  });

  it('stays busy when its Sessions change during a save', async () => {
    let finish!: (value: unknown) => void;
    mocks.addWalkIn.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await render();
    await type(NAME, 'Somchai');
    await submit();
    await render(sessionsWith((all) => [...all, session('z', D1, '17:00', 4)]));
    expect(button(/ADDING WALK-IN GUEST/).hasAttribute('disabled')).toBe(true);
    await act(async () => finish({ booking: { id: 'bk1' } }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not reset when only its callbacks or default date input stay the same', async () => {
    const listing = makeListing();
    await render({ listing });
    await type(NAME, 'Somchai');
    await render({ listing });
    expect(field(NAME).value).toBe('Somchai');
  });

  it('shows only the empty message when every Session goes away', async () => {
    await render();
    await type(NAME, 'Somchai');
    await render({ listing: makeListing({ sessions: [] }) });
    expect(field(NAME).value).toBe('Somchai');
    expect(alertText()).toBeNull();
    expect(container.textContent).toContain('No active sessions scheduled yet');
    expect(container.textContent).not.toContain('SESSION FULL');
    expect(container.textContent).not.toContain('Session is full');
    expect(button('ADD WALK-IN GUEST').hasAttribute('disabled')).toBe(true);
  });

  it('keeps a server error when its Sessions change, until a field changes', async () => {
    mocks.addWalkIn.mockResolvedValue({ error: 'Network down' });
    await render();
    await type(NAME, 'Somchai');
    await submit();
    expect(alertText()).toBe('Unable to add walk-in guest. Please try again.');
    expect(mocks.invalidateListing).not.toHaveBeenCalled();
    await render({ listing: makeListing() });
    expect(alertText()).toBe('Unable to add walk-in guest. Please try again.');
    await render({ listing: makeListing({ sessions: [] }) });
    expect(alertText()).toBe('Unable to add walk-in guest. Please try again.');
    await render();
    expect(alertText()).toBe('Unable to add walk-in guest. Please try again.');
    await type(NOTE, 'x');
    expect(alertText()).toBeNull();
  });

  it('keeps a server error when a chosen Session goes away, next to the Session message', async () => {
    mocks.addWalkIn.mockResolvedValue({ error: 'Network down' });
    await render();
    await type(NAME, 'Somchai');
    await submit();
    await render(sessionsWith((all) => all.filter((s) => s.id !== 'b')));
    const alerts = [...container.querySelectorAll('[role="alert"]')].map((a) =>
      a.textContent?.trim(),
    );
    expect(alerts).toEqual([
      NO_SESSION,
      'Unable to add walk-in guest. Please try again.',
    ]);
  });

  it('clears a server error when a Session is picked or a stepper is used', async () => {
    mocks.addWalkIn.mockResolvedValue({ error: 'Network down' });
    await render();
    await type(NAME, 'Somchai');
    await submit();
    expect(alertText()).toBe('Unable to add walk-in guest. Please try again.');
    await click('Increase adults');
    expect(alertText()).toBeNull();
    await submit();
    expect(alertText()).toBe('Unable to add walk-in guest. Please try again.');
    await pickSession('09:00');
    expect(alertText()).toBeNull();
    await pickSession('13:00');
    await submit();
    expect(alertText()).toBe('Unable to add walk-in guest. Please try again.');
    await click('Increase youth');
    expect(alertText()).toBeNull();
  });

  it('clears a server error on the next submit', async () => {
    mocks.addWalkIn
      .mockResolvedValueOnce({ error: 'Network down' })
      .mockResolvedValueOnce({ error: 'Still down' });
    await render();
    await type(NAME, 'Somchai');
    await submit();
    expect(alertText()).toBe('Unable to add walk-in guest. Please try again.');
    await submit();
    expect(alertText()).toBe('Unable to add walk-in guest. Please try again.');
  });

  it('keeps the name error and clears the Seat error when its Sessions change', async () => {
    await render();
    await submit();
    expect(nameError()).toBe(NAME_ERROR);
    await render({ listing: makeListing() });
    expect(nameError()).toBe(NAME_ERROR);

    await type(NAME, 'Somchai');
    await pickSession('09:00');
    await submit();
    expect(alertText()).toBe('Only 0 seats remaining for this session.');
    await render({ listing: makeListing() });
    expect(alertText()).toBeNull();
    expect(selectedTime()).toBe('09:00');
  });
});

describe('Walk-in Guest form: checks on submit', () => {
  it('asks for the name first', async () => {
    await render({ listing: makeListing({ sessions: [] }) });
    await submit();
    expect(nameError()).toBe(NAME_ERROR);
    expect(alertText()).toBeNull();
    expect(mocks.addWalkIn).not.toHaveBeenCalled();
  });

  it('treats a blank name as missing', async () => {
    await render();
    await type(NAME, '   ');
    await submit();
    expect(nameError()).toBe(NAME_ERROR);
  });

  it('asks for a Session when there is none', async () => {
    await render({ listing: makeListing({ sessions: [] }) });
    await type(NAME, 'Somchai');
    await submit();
    expect(alertText()).toBe('Please select a session for this walk-in guest.');
    expect(nameError()).toBeNull();
  });

  it('checks the name before the seats and drops the earlier submit error', async () => {
    await render();
    await pickSession('09:00');
    await type(NAME, 'Somchai');
    await submit();
    expect(alertText()).toBe('Only 0 seats remaining for this session.');
    await type(NAME, '');
    await submit();
    expect(nameError()).toBe(NAME_ERROR);
    expect(alertText()).toBeNull();
  });

  it('keeps the name error while other things change and clears it when the name changes', async () => {
    await render();
    await submit();
    await type(CONTACT, '081');
    await type(NOTE, 'note');
    await pickDate(1);
    await pickSession('14:00');
    await click('Increase adults');
    await click('Check in immediately');
    expect(nameError()).toBe(NAME_ERROR);
    await type(NAME, ' ');
    expect(nameError()).toBeNull();
    await submit();
    expect(nameError()).toBe(NAME_ERROR);
    await type(NAME, 'Somchai');
    expect(nameError()).toBeNull();
  });

  it('can submit after a name error', async () => {
    await render();
    await submit();
    await type(NAME, 'Somchai');
    await submit();
    expect(mocks.addWalkIn).toHaveBeenCalledTimes(1);
  });

  it('clears the seat error when a date or Session is chosen, not when the name changes', async () => {
    await render();
    await pickSession('09:00');
    await type(NAME, 'Somchai');
    await submit();
    expect(alertText()).toBe('Only 0 seats remaining for this session.');
    await type(NAME, 'Somchai K');
    await type(CONTACT, '081');
    await click('Increase adults');
    expect(alertText()).toBe('Only 0 seats remaining for this session.');
    await pickSession('13:00');
    expect(alertText()).toBeNull();
    await pickSession('09:00');
    await submit();
    expect(alertText()).not.toBeNull();
    await pickDate(1);
    expect(alertText()).toBeNull();
  });

  it('can submit again after a seat error', async () => {
    await render();
    await pickSession('09:00');
    await type(NAME, 'Somchai');
    await submit();
    await pickSession('13:00');
    await submit();
    expect(mocks.addWalkIn).toHaveBeenCalledTimes(1);
  });
});

describe('Walk-in Guest form: adding', () => {
  it('sends trimmed values and closes without check-in', async () => {
    await render();
    await type(NAME, '  Somchai K. ');
    await type(CONTACT, ' 081-234-5678 ');
    await type(NOTE, '  Paid cash ');
    await click('Increase adults');
    await click('Increase youth');
    await submit();
    expect(mocks.addWalkIn).toHaveBeenCalledExactlyOnceWith({
      sessionId: 'b',
      guestName: 'Somchai K.',
      guestContact: '081-234-5678',
      adults: 2,
      youths: 1,
      guestNote: 'Paid cash',
      checkInNow: false,
    });
    expect(mocks.track).not.toHaveBeenCalled();
    expect(mocks.invalidateListing).toHaveBeenCalledExactlyOnceWith('clay');
    expect(mocks.showToast).toHaveBeenCalledExactlyOnceWith(
      'Added Walk-in Guest Somchai K.',
    );
    expect(onAdded).toHaveBeenCalledExactlyOnceWith({
      date: D1,
      checkedIn: false,
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('sends a blank note as null and checks in when asked', async () => {
    await render({ defaultDate: D2 });
    await type(NAME, 'Somchai');
    await type(NOTE, '  ');
    await click('Check in immediately');
    await submit();
    expect(mocks.addWalkIn).toHaveBeenCalledExactlyOnceWith({
      sessionId: 'c',
      guestName: 'Somchai',
      guestContact: '',
      adults: 1,
      youths: 0,
      guestNote: null,
      checkInNow: true,
    });
    expect(mocks.track).toHaveBeenCalledExactlyOnceWith('guest_checked_in');
    expect(mocks.showToast).toHaveBeenCalledExactlyOnceWith(
      'Added & checked in Somchai',
    );
    expect(onAdded).toHaveBeenCalledExactlyOnceWith({
      date: D2,
      checkedIn: true,
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('sends no youth when the listing does not allow youth', async () => {
    await render({ listing: makeListing({ youthAllowed: false }) });
    await type(NAME, 'Somchai');
    await submit();
    expect(mocks.addWalkIn).toHaveBeenCalledWith(
      expect.objectContaining({ adults: 1, youths: 0 }),
    );
  });

  it('shows the server error and stays open, then clears it on the next submit', async () => {
    mocks.addWalkIn
      .mockResolvedValueOnce({ booking: null, error: 'Server says no' })
      .mockResolvedValueOnce({ booking: null, error: null })
      .mockResolvedValueOnce({ booking: { id: 'bk1' } });
    await render();
    await type(NAME, 'Somchai');
    await submit();
    expect(alertText()).toBe('Unable to add walk-in guest. Please try again.');
    expect(onClose).not.toHaveBeenCalled();
    expect(mocks.showToast).not.toHaveBeenCalled();
    await type(NAME, 'Somchai K');
    expect(alertText()).toBeNull();
    expect(field(NAME).value).toBe('Somchai K');
    await submit();
    expect(alertText()).toBe('Unable to add walk-in guest. Please try again.');
    await submit();
    expect(alertText()).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('disables the form while saving and closes on Escape only afterwards', async () => {
    let finish: (v: unknown) => void = () => {};
    mocks.addWalkIn.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await render();
    await type(NAME, 'Somchai');
    await submit();
    expect(container.textContent).toContain('ADDING WALK-IN GUEST');
    expect(field(NAME).disabled).toBe(true);
    expect(button('Close').hasAttribute('disabled')).toBe(true);
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => finish({ booking: null, error: 'late' }));
    expect(field(NAME).disabled).toBe(false);
    expect(alertText()).toBe('Unable to add walk-in guest. Please try again.');
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not listen for Escape while closed', async () => {
    await render({ open: false });
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(onClose).not.toHaveBeenCalled();
  });
});
