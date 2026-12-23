// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { createQueryClient } from '../../src/lib/queryClient';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudioRow } from '../../src/lib/supabase';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  fetchMyStudio: vi.fn(),
  updateStudioProfile: vi.fn(),
  auth: {} as Record<string, unknown>,
}));

vi.mock('../../src/services/studioService', () => ({
  fetchMyStudio: mocks.fetchMyStudio,
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    profile: { name: 'Host' },
    updateStudioProfile: mocks.updateStudioProfile,
  }),
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => mocks.auth,
  useAccount: () => mocks.auth,
}));

import HostStudioProfilePage from '../../src/pages/host/HostStudioProfilePage';

const studio = {
  id: 's1',
  owner_id: 'u1',
  name: 'Ari Clay',
  bio: 'Clay for all',
  primary_neighborhood: 'Ari',
  default_meeting_point: 'Soi Ari 4',
  default_google_maps_url: 'https://maps.app.goo.gl/abc',
  default_meeting_note: 'Green gate',
  host_contact: '081-234-5678',
  verification_status: 'unverified',
  teaching_categories: ['Craft'],
  custom_categories: ['Glazing'],
} as unknown as StudioRow;

const NAME = '#studio-profile-name';
const MAPS = '#studio-profile-google-maps-url';
const CUSTOM = '#studio-profile-custom-neighborhood';
const NAME_ERROR = 'Studio name is required.';
const AREA_ERROR = 'Select or enter your Studio neighborhood.';
const MAPS_ERROR = 'Enter a valid https:// Google Maps link';

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
let scrolledTo: Element[];

function setAuth(userId = 'u1') {
  mocks.auth = {
    authLoading: false,
    user: { id: userId },
    dbProfile: null,
    dbStudio: null,
  };
}

// Query hands results to React through zero-delay timers
async function settle() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

async function render() {
  await act(async () => {
    root.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(MemoryRouter, null, createElement(HostStudioProfilePage)),
      ),
    );
  });
  await settle();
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

function button(label: string) {
  return [...container.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  )!;
}

async function click(label: string) {
  await act(async () => button(label).click());
}

async function submit() {
  await act(async () => {
    container
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  client = createQueryClient();
  scrolledTo = [];
  Element.prototype.scrollIntoView = function () {
    scrolledTo.push(this);
  };
  mocks.fetchMyStudio.mockReset().mockResolvedValue({ studio, error: null });
  mocks.updateStudioProfile
    .mockReset()
    .mockResolvedValue({ studio: null, error: null });
  setAuth();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Studio Profile form: loading', () => {
  it('fills every field from the loaded Studio', async () => {
    await render();
    expect(field(NAME).value).toBe('Ari Clay');
    expect(field('#studio-profile-bio').value).toBe('Clay for all');
    expect(field('#studio-profile-meeting-point').value).toBe('Soi Ari 4');
    expect(field(MAPS).value).toBe('https://maps.app.goo.gl/abc');
    expect(field('#studio-profile-meeting-note').value).toBe('Green gate');
    expect(field('#studio-profile-custom-categories').value).toBe('Glazing');
    expect(button('Ari').getAttribute('aria-checked')).toBe('true');
    expect(field(CUSTOM)).toBeNull();
  });

  it('opens Other for a custom neighborhood', async () => {
    mocks.fetchMyStudio.mockResolvedValue({
      studio: { ...studio, primary_neighborhood: 'Silom Soi 3' },
      error: null,
    });
    await render();
    expect(button('Other').getAttribute('aria-checked')).toBe('true');
    expect(field(CUSTOM).value).toBe('Silom Soi 3');
  });

  it('keeps the form as it is when the Studio loads again for the same User', async () => {
    await render();
    await type(NAME, 'Typed name');
    mocks.fetchMyStudio.mockResolvedValue({
      studio: { ...studio, name: 'Reloaded', bio: 'Reloaded bio' },
      error: null,
    });
    await act(async () => void client.invalidateQueries());
    await settle();
    expect(mocks.fetchMyStudio).toHaveBeenCalledTimes(2);
    expect(field(NAME).value).toBe('Typed name');
    // A field the Host did not touch may take the new value
    expect(field('#studio-profile-bio').value).toBe('Reloaded bio');
  });

  it('fills the form again for another User', async () => {
    await render();
    await type(NAME, 'Typed name');
    setAuth('u2');
    mocks.fetchMyStudio.mockResolvedValue({
      studio: { ...studio, name: 'Second Studio' },
      error: null,
    });
    await render();
    expect(field(NAME).value).toBe('Second Studio');
  });
});

describe('Studio Profile form: saving', () => {
  it('sends normalized values and then shows the saved Studio', async () => {
    const saved = { ...studio, name: 'Saved Studio', bio: 'Saved bio' };
    mocks.updateStudioProfile.mockResolvedValue({ studio: saved, error: null });
    await render();
    await type(NAME, '  New name ');
    await type('#studio-profile-custom-categories', 'Glazing, Matcha');
    await click('Culture');
    await submit();
    expect(mocks.updateStudioProfile).toHaveBeenCalledExactlyOnceWith({
      name: 'New name',
      bio: 'Clay for all',
      primaryNeighborhood: 'Ari',
      defaultMeetingPoint: 'Soi Ari 4',
      defaultGoogleMapsUrl: 'https://maps.app.goo.gl/abc',
      defaultMeetingNote: 'Green gate',
      hostContact: '081-234-5678',
      teachingCategories: ['Craft', 'Culture'],
      customCategories: ['Glazing', 'Matcha'],
    });
    expect(field(NAME).value).toBe('Saved Studio');
    await render();
    expect(field(NAME).value).toBe('Saved Studio');
    expect(field('#studio-profile-bio').value).toBe('Saved bio');
  });

  it('shows the normalized values when the save returns no Studio', async () => {
    await render();
    await type(NAME, '  New name ');
    await submit();
    expect(field(NAME).value).toBe('New name');
    expect(field('#studio-profile-bio').value).toBe('Clay for all');
  });

  it('keeps Other open after a custom neighborhood is saved', async () => {
    await render();
    await click('Other');
    await type(CUSTOM, 'Ari');
    mocks.updateStudioProfile.mockResolvedValue({ studio, error: null });
    await submit();
    expect(button('Other').getAttribute('aria-checked')).toBe('true');
    expect(field(CUSTOM).value).toBe('Ari');
  });

  it('shows a server error, keeps the typed values and can save again', async () => {
    mocks.updateStudioProfile.mockResolvedValueOnce({
      studio: null,
      error: 'Server said no',
    });
    await render();
    await type(NAME, 'Typed name');
    await submit();
    expect(container.textContent).toContain(
      'Could not update your Studio profile.',
    );
    expect(field(NAME).value).toBe('Typed name');
    await submit();
    expect(container.textContent).not.toContain(
      'Could not update your Studio profile.',
    );
    expect(mocks.updateStudioProfile).toHaveBeenCalledTimes(2);
  });

  it('disables the button while saving and ignores a second submit', async () => {
    let finish!: (value: unknown) => void;
    mocks.updateStudioProfile.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await render();
    await submit();
    expect(button('SAVING...').disabled).toBe(true);
    await submit();
    expect(mocks.updateStudioProfile).toHaveBeenCalledTimes(1);
    await act(async () => finish({ studio, error: null }));
    expect(button('SAVE STUDIO PROFILE').disabled).toBe(false);
  });
});

describe('Studio Profile form: errors', () => {
  it('shows the name error, focuses the field and clears it on real text', async () => {
    await render();
    await type(NAME, '');
    await submit();
    expect(container.textContent).toContain(NAME_ERROR);
    expect(document.activeElement).toBe(field(NAME));
    expect(scrolledTo).toEqual([field(NAME)]);
    expect(mocks.updateStudioProfile).not.toHaveBeenCalled();
    await type(NAME, '  ');
    expect(container.textContent).toContain(NAME_ERROR);
    await type(NAME, 'Clay');
    expect(container.textContent).not.toContain(NAME_ERROR);
  });

  it('shows the neighborhood error and clears it on text or on a preset', async () => {
    await render();
    await click('Other');
    await submit();
    expect(container.textContent).toContain(AREA_ERROR);
    expect(document.activeElement).toBe(field(CUSTOM));
    await type(CUSTOM, ' ');
    expect(container.textContent).toContain(AREA_ERROR);
    await type(CUSTOM, 'Silom');
    expect(container.textContent).not.toContain(AREA_ERROR);
    await type(CUSTOM, '');
    await submit();
    expect(container.textContent).toContain(AREA_ERROR);
    await click('Ari');
    expect(container.textContent).not.toContain(AREA_ERROR);
    await submit();
    expect(mocks.updateStudioProfile).toHaveBeenCalledTimes(1);
  });

  it('keeps the custom neighborhood text when the Host switches to a preset and back', async () => {
    await render();
    await click('Other');
    await type(CUSTOM, 'Silom');
    await click('Ari');
    expect(field(CUSTOM)).toBeNull();
    await click('Other');
    expect(field(CUSTOM).value).toBe('Silom');
    await submit();
    expect(mocks.updateStudioProfile.mock.calls[0][0].primaryNeighborhood).toBe(
      'Silom',
    );
  });

  it('shows the Google Maps error and clears it on any change', async () => {
    await render();
    await type(MAPS, 'http://bad');
    await submit();
    expect(container.textContent).toContain(MAPS_ERROR);
    expect(document.activeElement).toBe(field(MAPS));
    await type(MAPS, 'still bad');
    expect(container.textContent).not.toContain(MAPS_ERROR);
  });

  it('keeps a shown error while the Studio loads again', async () => {
    await render();
    await type(MAPS, 'http://bad');
    await submit();
    let finish!: (value: unknown) => void;
    mocks.fetchMyStudio.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await act(async () => void client.invalidateQueries());
    // The form stays on screen while the Studio loads again
    expect(container.textContent).not.toContain('Loading your Host Studio...');
    expect(container.textContent).toContain(MAPS_ERROR);
    await act(async () => finish({ studio, error: null }));
    await settle();
    expect(field(MAPS).value).toBe('http://bad');
    expect(container.textContent).toContain(MAPS_ERROR);
  });

  it('shows all errors at once and scrolls to the first', async () => {
    await render();
    await type(NAME, '');
    await type(MAPS, 'http://bad');
    await submit();
    expect(container.textContent).toContain(NAME_ERROR);
    expect(container.textContent).toContain(MAPS_ERROR);
    expect(scrolledTo).toEqual([field(NAME)]);
    await type(NAME, 'Clay');
    expect(container.textContent).toContain(MAPS_ERROR);
    await submit();
    expect(scrolledTo).toEqual([field(NAME), field(MAPS)]);
  });
});
