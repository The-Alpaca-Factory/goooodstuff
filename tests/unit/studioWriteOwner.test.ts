// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

type Row = Record<string, unknown>;

// Studios behind the same owner rules as RLS: a User reads and writes their own, an Admin all
const db = vi.hoisted(() => {
  const state = {
    sessionUser: 'a' as string,
    admin: false,
    studios: [] as Row[],
  };
  const from = () => {
    const filters: Array<(row: Row) => boolean> = [];
    let patch: Row | null = null;
    let inserted: Row | null = null;
    const allowed = (row: Row) =>
      state.admin || row.owner_id === state.sessionUser;
    const run = async () => {
      if (inserted) {
        if (inserted.owner_id !== state.sessionUser) {
          return { data: null, error: { message: 'row-level security' } };
        }
        state.studios.push(inserted);
        return { data: { ...inserted }, error: null };
      }
      const row = state.studios.find(
        (item) => allowed(item) && filters.every((matches) => matches(item)),
      );
      if (row && patch) Object.assign(row, patch);
      return { data: row ? { ...row } : null, error: null };
    };
    const query = {
      select: () => query,
      update: (fields: Row) => ((patch = fields), query),
      insert: (fields: Row) => ((inserted = { id: 'new', ...fields }), query),
      eq: (column: string, value: unknown) => (
        filters.push((row) => row[column] === value),
        query
      ),
      or: (expression: string) => {
        expect(expression).toBe(
          'default_google_maps_url.is.null,default_google_maps_url.eq.""',
        );
        filters.push((row) => !row.default_google_maps_url);
        return query;
      },
      maybeSingle: run,
      single: run,
    };
    return query;
  };
  const client = {
    from,
    rpc: async () => ({ data: [], error: null }),
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: state.sessionUser } } },
        error: null,
      }),
    },
  };
  return { state, client };
});

const mocks = vi.hoisted(() => ({
  userId: 'a',
  createListing: vi.fn(),
  saveProfileToDb: vi.fn(),
  refreshProfileAndStudio: vi.fn(),
  showToast: vi.fn(),
  track: vi.fn(),
}));

vi.mock('../../src/lib/supabase', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/lib/supabase')>()),
  supabase: db.client,
}));
vi.mock('../../src/services/analytics', () => ({ track: mocks.track }));
vi.mock('../../src/services/hostListingsService', () => ({
  fetchMyListingBySlug: vi.fn(),
  createListingWithSessions: mocks.createListing,
  updateListingWithSessions: vi.fn(),
  uploadListingAsset: vi.fn(),
}));
vi.mock('../../src/hooks/useSignInProviders', () => ({
  useSignInProviders: () => ['google'],
}));
vi.mock('../../src/store/useAuthActions', () => ({
  useAuthActions: () => ({}),
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    profile: { id: 'a' },
    showToast: mocks.showToast,
    clearToast: vi.fn(),
  }),
}));
vi.mock('../../src/store/auth', () => {
  const session = () => ({
    authLoading: false,
    user: { id: mocks.userId },
    getUserId: () => mocks.userId,
    dbProfile: { display_name: 'Ploy' },
    dbStudio: null,
    saveProfileToDb: mocks.saveProfileToDb,
    refreshProfileAndStudio: mocks.refreshProfileAndStudio,
  });
  return { useAuthSession: session, useAccount: session };
});

import HostListingFormPage from '../../src/pages/host/HostListingFormPage';
import HostOnboardingPage from '../../src/pages/HostOnboardingPage';
import {
  saveStudioDefaultLocation,
  submitHostApplication,
  updateStudioProfile,
} from '../../src/services/studioService';
import { makeWorkshop } from './fixtures';

const MAPS = 'https://maps.app.goo.gl/from-the-listing';

function studio(owner: string, over: Row = {}): Row {
  return {
    id: `studio-${owner}`,
    owner_id: owner,
    name: `Studio ${owner}`,
    bio: `Bio ${owner}`,
    primary_neighborhood: 'Ari',
    teaching_categories: ['Craft'],
    custom_categories: [],
    verification_status: 'approved',
    default_meeting_point: '',
    default_meeting_note: '',
    default_google_maps_url: null,
    ...over,
  };
}

const studioOf = (owner: string) =>
  db.state.studios.find((row) => row.owner_id === owner);

const signInAs = (id: string) => {
  db.state.sessionUser = id;
  mocks.userId = id;
};

let container: HTMLDivElement;
let root: Root;

async function settle() {
  await act(async () => {
    for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

async function mount(path: string, element: React.ReactElement) {
  await act(async () =>
    root.render(
      createElement(
        QueryClientProvider,
        { client: createQueryClient() },
        createElement(
          MemoryRouter,
          { initialEntries: [path] },
          createElement(
            Routes,
            null,
            createElement(Route, { path, element }),
            createElement(Route, { path: '*', element: 'ELSEWHERE' }),
          ),
        ),
      ),
    ),
  );
  await settle();
}

const button = (label: string) =>
  [...container.querySelectorAll('button')].find((b) =>
    b.textContent?.includes(label),
  )!;

async function press(label: string) {
  await act(async () => button(label).click());
  await settle();
}

async function typeInto(selector: string, value: string) {
  const input = container.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    selector,
  )!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(input),
      'value',
    )!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn();
  db.state.studios = [];
  db.state.admin = false;
  signInAs('a');
  mocks.createListing.mockReset().mockImplementation(async () => ({
    listing: makeWorkshop({ id: 'l1', slug: 'l1' }),
    error: null,
  }));
  mocks.saveProfileToDb.mockReset().mockResolvedValue({ error: null });
  mocks.refreshProfileAndStudio.mockReset().mockResolvedValue(undefined);
  mocks.showToast.mockReset();
  mocks.track.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('a Listing save that sets the default location', () => {
  async function fillDraft() {
    await mount('/host/new', createElement(HostListingFormPage));
    await typeInto('#wizard-workshop-title', 'Night market walk');
    await typeInto('#wizard-google-maps-url', MAPS);
    await typeInto('#wizard-meeting-note', 'Ring the bell');
  }

  it('does not write to the Studio of a User who signed in meanwhile', async () => {
    db.state.studios = [studio('a'), studio('b')];
    mocks.createListing.mockImplementation(async () => {
      signInAs('b');
      return { listing: makeWorkshop({ id: 'l1', slug: 'l1' }), error: null };
    });
    await fillDraft();
    await press('Save & exit');

    expect(mocks.createListing).toHaveBeenCalledOnce();
    expect(studioOf('b')).toEqual(studio('b'));
    expect(studioOf('a')).toEqual(studio('a'));
    expect(mocks.showToast).not.toHaveBeenCalledWith(
      expect.stringContaining('Studio'),
    );
  });

  it('keeps a bio that was changed after the form opened', async () => {
    db.state.studios = [studio('a', { bio: 'Old bio' })];
    await fillDraft();
    studioOf('a')!.bio = 'New bio';
    await press('Save & exit');

    expect(studioOf('a')).toEqual(
      studio('a', {
        bio: 'New bio',
        default_google_maps_url: MAPS,
        default_meeting_note: 'Ring the bell',
      }),
    );
  });

  it('keeps a meeting note that was added after the form opened', async () => {
    db.state.studios = [studio('a')];
    await fillDraft();
    studioOf('a')!.default_meeting_note = 'Second floor';
    await press('Save & exit');

    expect(studioOf('a')).toEqual(
      studio('a', {
        default_google_maps_url: MAPS,
        default_meeting_note: 'Second floor',
      }),
    );
  });

  it('keeps a location that was added after the form opened', async () => {
    db.state.studios = [studio('a')];
    await fillDraft();
    const elsewhere = 'https://maps.app.goo.gl/added-elsewhere';
    studioOf('a')!.default_google_maps_url = elsewhere;
    await press('Save & exit');

    expect(studioOf('a')).toEqual(
      studio('a', { default_google_maps_url: elsewhere }),
    );
  });
});

describe('a stored link that is not a Maps link', () => {
  const old = 'https://example.com/a,b("c")';

  async function saveWithOldLink(change?: () => void) {
    db.state.studios = [studio('a', { default_google_maps_url: old })];
    await mount('/host/new', createElement(HostListingFormPage));
    await typeInto('#wizard-workshop-title', 'Night market walk');
    await typeInto('#wizard-google-maps-url', MAPS);
    change?.();
    await press('Save & exit');
  }

  it('is replaced by the location of the Listing', async () => {
    await saveWithOldLink();

    expect(studioOf('a')!.default_google_maps_url).toBe(MAPS);
  });

  it('is left alone when it was changed elsewhere to a valid link', async () => {
    const elsewhere = 'https://maps.app.goo.gl/added-elsewhere';
    await saveWithOldLink(() => {
      studioOf('a')!.default_google_maps_url = elsewhere;
    });

    expect(studioOf('a')!.default_google_maps_url).toBe(elsewhere);
  });

  it('never lets a valid loaded link be replaced', async () => {
    const valid = 'https://maps.app.goo.gl/kept';
    db.state.studios = [studio('a', { default_google_maps_url: valid })];

    await saveStudioDefaultLocation('a', {
      googleMapsUrl: MAPS,
      meetingNote: '',
      loadedGoogleMapsUrl: valid,
    });

    expect(studioOf('a')!.default_google_maps_url).toBe(valid);
  });
});

describe('Host sign-up when the User changes', () => {
  async function finish() {
    await mount('/onboarding/host', createElement(HostOnboardingPage));
    await typeInto('#host-onboarding-studio-name', 'Studio of A');
    await press('CONTINUE');
    await press('Craft');
    await press('CONTINUE');
    await typeInto('#host-address-line1', '1 Soi A');
    await typeInto('#host-address-city', 'Bangkok');
    await typeInto('#host-address-postal', '10400');
    await act(async () => {
      container
        .querySelector('#host-address-line1')!
        .closest('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        );
    });
    await settle();
  }

  const expectNoCelebration = () => {
    expect(container.textContent).not.toContain('CREATE MY WORKSHOP');
    expect(mocks.track).not.toHaveBeenCalled();
  };

  it.each([
    ['has a Studio', [studio('b')]],
    ['is a Guest', []],
  ])('writes no Studio when the next User %s', async (_, existing: Row[]) => {
    db.state.studios = existing.map((row) => ({ ...row }));
    mocks.saveProfileToDb.mockImplementation(async () => {
      signInAs('b');
      return { error: null };
    });
    await finish();

    expect(mocks.saveProfileToDb).toHaveBeenCalledOnce();
    expect(db.state.studios).toEqual(existing);
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'Please sign in first to save your Studio Profile.',
    );
    expectNoCelebration();
  });

  it('does not celebrate when the User changes after the Studio write', async () => {
    mocks.refreshProfileAndStudio.mockImplementation(async () => signInAs('b'));
    await finish();

    expect(studioOf('a')).toMatchObject({ name: 'Studio of A' });
    expectNoCelebration();
  });

  it('still celebrates and tracks with no User change', async () => {
    await finish();

    expect(studioOf('a')).toMatchObject({ name: 'Studio of A' });
    expect(container.textContent).toContain('CREATE MY WORKSHOP');
    expect(mocks.track).toHaveBeenCalledWith('signup_completed', {
      role: 'host',
    });
  });
});

describe('Studio writes by an Admin who signed in meanwhile', () => {
  const input = {
    name: 'Studio of A',
    primaryNeighborhood: 'Ari',
    teachingCategories: ['Craft'],
  };

  it.each([
    ['profile update', () => updateStudioProfile('a', input)],
    ['Host application', () => submitHostApplication('a', input)],
    [
      'default location',
      () =>
        saveStudioDefaultLocation('a', {
          googleMapsUrl: MAPS,
          meetingNote: '',
        }),
    ],
  ])('are refused: %s', async (_, write) => {
    db.state.studios = [studio('a')];
    db.state.sessionUser = 'admin';
    db.state.admin = true;

    const result = await write();

    expect(result.error).toMatch(/sign in/);
    expect(db.state.studios).toEqual([studio('a')]);
  });
});
