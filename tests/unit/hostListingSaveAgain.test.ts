// @vitest-environment jsdom
import { Suspense, act, createElement, lazy } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';
import type { DbClient, StudioRow } from '../../src/lib/supabase';
import { mapDbSession } from '../../src/services/listingsService';
import type { HostListingInput } from '../../src/services/hostListingsService';
import { formatDateShort } from '../../shared/utils/format';
import { makeWorkshop } from './fixtures';
import {
  fail,
  ok,
  recordingClient,
  type RecordedCall,
} from './fakes/recordingClient';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  fetchMyListingBySlug: vi.fn(),
  client: null as unknown,
  showToast: vi.fn(),
}));

vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/services/studioService', () => ({
  fetchMyStudio: vi.fn(),
  updateStudioProfile: vi.fn(),
}));
// The real save, on a fake database, so the tests see what each save does to the Sessions
vi.mock('../../src/services/hostListingsService', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/services/hostListingsService')
    >();
  return {
    ...actual,
    fetchMyListingBySlug: mocks.fetchMyListingBySlug,
    updateListingWithSessions: (id: string, input: HostListingInput) =>
      actual.updateListingWithSessions(id, input, {
        client: mocks.client as DbClient,
      }),
  };
});
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({ profile: { id: 'u1' }, showToast: mocks.showToast }),
}));
vi.mock('../../src/store/auth', () => {
  const session = () => ({
    authLoading: false,
    user: { id: 'u1' },
    getUserId: () => 'u1',
    dbProfile: null,
    dbStudio: null,
  });
  return { useAuthSession: session, useAccount: session };
});

import HostListingFormPage from '../../src/pages/host/HostListingFormPage';

const studio = {
  id: 's1',
  owner_id: 'u1',
  name: 'Ari Clay Studio',
  teaching_categories: ['Craft'],
  custom_categories: [],
  verification_status: 'approved',
  default_google_maps_url: 'https://maps.app.goo.gl/ari-clay',
} as unknown as StudioRow;

const OLD = '2099-12-20';
const KEPT = '2099-12-22';
const ADDED = '2099-12-24';

const startsAt = (date: string) => `${date}T03:00:00.000Z`;
const row = (id: string, date: string, over: object = {}) => ({
  id,
  listing_id: 'id-a',
  starts_at: startsAt(date),
  ends_at: `${date}T05:00:00.000Z`,
  capacity: 8,
  booked_seats: 0,
  status: 'open',
  cancel_reason: null,
  host_marked_full: false,
  ...over,
});
type Row = ReturnType<typeof row>;

let sessions: Row[];

function respond({ target, ops }: RecordedCall) {
  const first = ops[0]?.[0];
  const args = ops[0]?.[1][0] as Record<string, unknown>;
  if (target === 'rpc:get_host_payment_details') return ok([]);
  if (target === 'rpc:host_remove_session') {
    sessions = sessions.filter((s) => s.id !== args.p_session_id);
  }
  if (target === 'rpc:host_update_session') {
    sessions = sessions.map((s) =>
      s.id === args.p_session_id
        ? { ...s, capacity: args.p_capacity as number }
        : s,
    );
  }
  if (target === 'from:sessions') {
    if (first !== 'insert') return ok([...sessions]);
    const rows = ops[0][1][0] as Row[];
    if (rows.some((r) => sessions.some((s) => s.starts_at === r.starts_at))) {
      return fail('duplicate Session');
    }
    sessions.push(...rows.map((r) => ({ ...r, booked_seats: 0 })));
  }
  if (target === 'from:listings') {
    return ok({
      id: 'id-a',
      studio_id: 's1',
      slug: 'a',
      title: 'Clay A',
      neighborhood: 'Ari',
      status: 'published',
      sessions: [...sessions],
    });
  }
  return ok();
}

let container: HTMLDivElement;
let root: Root;

async function settle() {
  await act(async () => {
    for (let i = 0; i < 12; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

// Host Studio is never downloaded, so Back returns to the same form
async function openForm() {
  const Pending = lazy(() => new Promise<never>(() => {}));
  window.history.replaceState(null, '', '/host/a/edit?step=preview');
  await act(async () =>
    root.render(
      createElement(
        QueryClientProvider,
        { client: createQueryClient() },
        createElement(
          BrowserRouter,
          null,
          createElement(
            Suspense,
            { fallback: 'LOADING' },
            createElement(
              Routes,
              null,
              createElement(Route, {
                path: '/host/:slug/edit',
                element: createElement(HostListingFormPage),
              }),
              createElement(Route, {
                path: '/host',
                element: createElement(Pending),
              }),
            ),
          ),
        ),
      ),
    ),
  );
  await settle();
}

async function browserBack() {
  await act(async () => {
    const popped = new Promise((r) =>
      window.addEventListener('popstate', r, { once: true }),
    );
    window.history.back();
    await popped;
  });
  await settle();
}

async function click(selector: string) {
  const target = container.querySelector<HTMLButtonElement>(selector);
  expect(target, selector).not.toBeNull();
  await act(async () => target!.click());
  await settle();
}

async function press(label: string) {
  const target = [...container.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  );
  expect(target, label).toBeDefined();
  await act(async () => target!.click());
  await settle();
}

async function selectDay(date: string) {
  const dayNum = String(Number(date.slice(8, 10)));
  const dayBtn = [
    ...container.querySelectorAll(
      '[data-wizard-step="dates"] button[aria-pressed]',
    ),
  ].find((b) => b.textContent?.trim() === dayNum);
  expect(dayBtn, `calendar day ${date}`).toBeDefined();
  await act(async () => (dayBtn as HTMLElement).click());
  await settle();
}

async function addDate(date: string) {
  await selectDay(date);
  await press('Add start time');
  await press('10:00 AM');
  await press('Apply times');
}

async function removeDate(date: string) {
  await selectDay(date);
  await click(
    `button[aria-label="Remove 10:00 on ${formatDateShort(date, 'en')}"]`,
  );
}

async function save() {
  await press('Save changes');
  expect(window.location.pathname).toBe('/host');
}

async function saveAndComeBack() {
  await save();
  await browserBack();
  expect(window.location.pathname).toBe('/host/a/edit');
}

const titleInput = () =>
  container.querySelector<HTMLInputElement>('#wizard-workshop-title')!;

const dates = () => sessions.map((s) => s.starts_at.slice(0, 10)).sort();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2099-12-01T00:00:00.000Z'));
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn();
  sessions = [row('old', OLD), row('kept', KEPT)];
  mocks.client = recordingClient(respond).client;
  mocks.fetchMyListingBySlug.mockImplementation(async () => ({
    listing: makeWorkshop({
      id: 'id-a',
      slug: 'a',
      title: 'Clay A',
      categories: ['Craft'],
      googleMapsUrl: 'https://maps.app.goo.gl/gate-a',
      images: [
        { url: 'https://img.test/a.jpg', alt: 'A' },
        { url: 'https://img.test/b.jpg', alt: 'B' },
        { url: 'https://img.test/c.jpg', alt: 'C' },
      ],
      price: 500,
      cancellationPolicyCode: 'non_refundable',
      slots: { [OLD]: ['10:00'], [KEPT]: ['10:00'] },
      sessions: sessions.map((s) => mapDbSession(s as never)),
      promptPayQr: { qrImageUrl: 'https://img.test/old.png' },
    }),
    studio,
    error: null,
  }));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.history.replaceState(null, '', '/');
  vi.useRealTimers();
});

describe('Listing form: a second save from the same form', () => {
  it('removes a Session that the first save added', async () => {
    await openForm();
    await addDate(ADDED);
    await saveAndComeBack();
    expect(dates()).toEqual([OLD, KEPT, ADDED]);

    await removeDate(ADDED);
    await save();

    expect(dates()).toEqual([OLD, KEPT]);
  });

  it('saves a new Capacity on a Session that the first save added', async () => {
    await openForm();
    await addDate(ADDED);
    await saveAndComeBack();

    await click('button[aria-label="Increase capacity"]');
    await save();

    expect(sessions.map((s) => s.capacity)).toEqual([9, 9, 9]);
  });

  it('removes a Session that was there before the first save', async () => {
    await openForm();
    await addDate(ADDED);
    await saveAndComeBack();

    await removeDate(OLD);
    await save();

    expect(dates()).toEqual([KEPT, ADDED]);
  });

  it('keeps a Session that another device added', async () => {
    await openForm();
    await addDate(ADDED);
    await saveAndComeBack();
    sessions.push(row('other', '2099-12-26'));

    await removeDate(ADDED);
    await save();

    expect(dates()).toEqual([OLD, KEPT, '2099-12-26']);
  });

  it('refuses to remove an added Session that a guest has booked', async () => {
    await openForm();
    await addDate(ADDED);
    await saveAndComeBack();
    sessions.at(-1)!.booked_seats = 1;

    await removeDate(ADDED);
    await press('Save changes');

    expect(window.location.pathname).toBe('/host/a/edit');
    expect(container.textContent).toContain('Cannot remove the session on');
    expect(dates()).toEqual([OLD, KEPT, ADDED]);
  });

  it('keeps what the Host typed after coming back', async () => {
    await openForm();
    await addDate(ADDED);
    await saveAndComeBack();
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )!.set!.call(titleInput(), 'Typed after Back');
      titleInput().dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settle();

    expect(titleInput().value).toBe('Typed after Back');
    await save();
    expect(titleInput().value).toBe('Typed after Back');
  });

  it('inserts no Session twice', async () => {
    await openForm();
    await addDate(ADDED);
    await saveAndComeBack();
    await saveAndComeBack();
    await save();

    expect(dates()).toEqual([OLD, KEPT, ADDED]);
  });

  it('adds a date again after the second save removed it', async () => {
    await openForm();
    await addDate(ADDED);
    await saveAndComeBack();
    await removeDate(ADDED);
    await saveAndComeBack();

    await addDate(ADDED);
    await save();

    expect(dates()).toEqual([OLD, KEPT, ADDED]);
  });

  it('forgets a removal once it is saved', async () => {
    await openForm();
    await removeDate(OLD);
    await addDate(OLD);
    await saveAndComeBack();
    // Another device removes it: this form has no newer wish to add it
    sessions = sessions.filter((s) => s.id !== 'old');

    await save();

    expect(dates()).toEqual([KEPT]);
  });
});
