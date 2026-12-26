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
  submitStudioVerification: vi.fn(),
  showToast: vi.fn(),
  refreshProfileAndStudio: vi.fn(),
  auth: {} as Record<string, unknown>,
}));

vi.mock('../../src/services/studioService', () => ({
  fetchMyStudio: mocks.fetchMyStudio,
  submitStudioVerification: mocks.submitStudioVerification,
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({ showToast: mocks.showToast }),
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => mocks.auth,
  useAccount: () => mocks.auth,
}));

import { HostVerifyPage } from '../../src/pages/host/HostVerifyPage';

const studio = {
  id: 's1',
  owner_id: 'u1',
  name: 'Ari Clay',
  bio: null,
  primary_neighborhood: 'Ari',
  verification_status: 'unverified',
  verification_link: 'https://instagram.com/aricayl',
  verification_note: 'Saved note',
  teaching_categories: [],
} as unknown as StudioRow;

const CONTACT = '#verify-contact';
const LINK = '#verify-link';
const NOTE = '#verify-note';
const LINK_REQUIRED = 'Studio link is required.';
const LINK_INVALID =
  'Enter a valid http:// or https:// link (for example, Instagram, Facebook, Google Maps, or your website).';

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

function setAuth(patch: Record<string, unknown> = {}) {
  mocks.auth = {
    authLoading: false,
    user: { id: 'u1' },
    dbProfile: { contact_phone_or_line: '081-234-5678' },
    dbStudio: null,
    refreshProfileAndStudio: mocks.refreshProfileAndStudio,
    ...patch,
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
        createElement(MemoryRouter, null, createElement(HostVerifyPage)),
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

async function submit() {
  await act(async () => {
    container
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
}

function alerts() {
  return [...container.querySelectorAll('form [role="alert"]')].map((a) =>
    a.textContent?.trim(),
  );
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  client = createQueryClient();
  mocks.fetchMyStudio.mockReset().mockResolvedValue({ studio, error: null });
  mocks.submitStudioVerification.mockReset();
  mocks.showToast.mockReset();
  mocks.refreshProfileAndStudio.mockReset().mockResolvedValue(undefined);
  setAuth();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Host Verification form: filling', () => {
  it('fills contact from the profile and link and note from the Studio', async () => {
    await render();
    expect(field(CONTACT).value).toBe('081-234-5678');
    expect(field(LINK).value).toBe('https://instagram.com/aricayl');
    expect(field(NOTE).value).toBe('Saved note');
  });

  it('fills empty values when the Studio has none', async () => {
    mocks.fetchMyStudio.mockResolvedValue({
      studio: { ...studio, verification_link: null, verification_note: null },
      error: null,
    });
    setAuth({ dbProfile: null });
    await render();
    expect(field(CONTACT).value).toBe('');
    expect(field(LINK).value).toBe('');
    expect(field(NOTE).value).toBe('');
  });

  it('keeps typed values when the same Studio and status load again', async () => {
    await render();
    await type(LINK, 'https://typed.example.com');
    mocks.fetchMyStudio.mockResolvedValue({
      studio: { ...studio, verification_link: 'https://reloaded.example.com' },
      error: null,
    });
    await act(async () => void client.invalidateQueries());
    await settle();
    expect(mocks.fetchMyStudio).toHaveBeenCalledTimes(2);
    expect(field(LINK).value).toBe('https://typed.example.com');
  });

  it('fills again and clears the error when the status changes', async () => {
    await render();
    await type(LINK, 'nope');
    await submit();
    expect(alerts()).toEqual([LINK_INVALID]);
    await type(NOTE, 'Typed note');
    setAuth({ user: { id: 'u2' } });
    mocks.fetchMyStudio.mockResolvedValue({
      studio: {
        ...studio,
        verification_status: 'rejected',
        rejection_note: 'Use a real link',
        verification_link: 'https://rejected.example.com',
        verification_note: null,
      },
      error: null,
    });
    await render();
    expect(field(LINK).value).toBe('https://rejected.example.com');
    expect(field(NOTE).value).toBe('');
    expect(field(CONTACT).value).toBe('081-234-5678');
    expect(container.textContent).toContain('Use a real link');
    expect(alerts()).toEqual([]);
  });

  it('fills again for another Studio with the same status', async () => {
    await render();
    await type(LINK, 'https://typed.example.com');
    setAuth({ user: { id: 'u2' } });
    mocks.fetchMyStudio.mockResolvedValue({
      studio: {
        ...studio,
        id: 's2',
        verification_link: 'https://two.example.com',
      },
      error: null,
    });
    await render();
    expect(field(LINK).value).toBe('https://two.example.com');
  });

  it('shows no form for a pending Studio', async () => {
    mocks.fetchMyStudio.mockResolvedValue({
      studio: { ...studio, verification_status: 'pending' },
      error: null,
    });
    await render();
    expect(container.querySelector('form')).toBeNull();
  });
});

describe('Host Verification form: errors', () => {
  it('shows the link error and does not call the service', async () => {
    await render();
    await type(LINK, '   ');
    await submit();
    expect(alerts()).toEqual([LINK_REQUIRED]);
    await type(LINK, 'not a link');
    await submit();
    expect(alerts()).toEqual([LINK_INVALID]);
    expect(mocks.submitStudioVerification).not.toHaveBeenCalled();
  });

  it('keeps the error when the contact or note changes and clears it when the link changes', async () => {
    await render();
    await type(LINK, 'nope');
    await submit();
    await type(CONTACT, '089');
    expect(alerts()).toEqual([LINK_INVALID]);
    await type(NOTE, 'more');
    expect(alerts()).toEqual([LINK_INVALID]);
    await type(LINK, 'nope2');
    expect(alerts()).toEqual([]);
  });

  it('can submit again after a link error', async () => {
    mocks.submitStudioVerification.mockResolvedValue({
      studio: { ...studio, verification_status: 'pending' },
      error: null,
    });
    await render();
    await type(LINK, 'nope');
    await submit();
    await type(NOTE, 'note');
    await submit();
    expect(alerts()).toEqual([LINK_INVALID]);
    await type(LINK, 'https://good.example.com');
    await submit();
    expect(mocks.submitStudioVerification).toHaveBeenCalledTimes(1);
  });

  it('shows the server error and keeps it when the contact or note changes', async () => {
    mocks.submitStudioVerification.mockResolvedValue({
      studio: null,
      error: 'Server says no',
    });
    await render();
    await submit();
    expect(alerts()).toEqual([
      'Could not submit verification request. Please try again.',
    ]);
    await type(NOTE, 'edited');
    await type(CONTACT, '089');
    expect(alerts()).toEqual([
      'Could not submit verification request. Please try again.',
    ]);
    await type(LINK, 'https://other.example.com');
    expect(alerts()).toEqual([]);
  });

  it('uses a default message when the service returns no Studio and no error', async () => {
    mocks.submitStudioVerification.mockResolvedValue({
      studio: null,
      error: null,
    });
    await render();
    await submit();
    expect(alerts()).toEqual([
      'Could not submit verification request. Please try again.',
    ]);
  });

  it('clears the server error on the next submit', async () => {
    mocks.submitStudioVerification
      .mockResolvedValueOnce({ studio: null, error: 'Server says no' })
      .mockResolvedValueOnce({
        studio: { ...studio, verification_status: 'pending' },
        error: null,
      });
    await render();
    await submit();
    expect(alerts()).toEqual([
      'Could not submit verification request. Please try again.',
    ]);
    await submit();
    expect(mocks.submitStudioVerification).toHaveBeenCalledTimes(2);
    expect(alerts()).toEqual([]);
  });

  it('replaces a server error with a link error on the next invalid submit', async () => {
    mocks.submitStudioVerification.mockResolvedValue({
      studio: null,
      error: 'Server says no',
    });
    await render();
    await submit();
    await type(LINK, '');
    await submit();
    expect(alerts()).toEqual([LINK_REQUIRED]);
  });
});

describe('Host Verification form: submitting', () => {
  it('sends normalized values, then shows the pending Studio', async () => {
    mocks.submitStudioVerification.mockResolvedValue({
      studio: { ...studio, verification_status: 'pending' },
      error: null,
    });
    await render();
    await type(CONTACT, '  @ariclay ');
    await type(LINK, ' https://good.example.com ');
    await type(NOTE, '  Hello  ');
    await submit();
    expect(mocks.submitStudioVerification).toHaveBeenCalledExactlyOnceWith(
      'u1',
      {
        verificationLink: 'https://good.example.com',
        verificationNote: 'Hello',
        contact: '@ariclay',
      },
    );
    expect(mocks.refreshProfileAndStudio).toHaveBeenCalledTimes(1);
    expect(mocks.showToast).toHaveBeenCalledExactlyOnceWith(
      'Studio submitted for Host Verification',
    );
    expect(container.querySelector('form')).toBeNull();
  });

  it('sends a blank note as null', async () => {
    mocks.submitStudioVerification.mockResolvedValue({
      studio: { ...studio, verification_status: 'pending' },
      error: null,
    });
    await render();
    await type(NOTE, '   ');
    await submit();
    expect(mocks.submitStudioVerification).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ verificationNote: null }),
    );
  });

  it('shows the submitting state and ignores a second submit', async () => {
    let finish: (v: unknown) => void = () => {};
    mocks.submitStudioVerification.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await render();
    await submit();
    expect(container.textContent).toContain('SUBMITTING...');
    expect(
      container.querySelector<HTMLButtonElement>('button[type="submit"]')!
        .disabled,
    ).toBe(true);
    await submit();
    expect(mocks.submitStudioVerification).toHaveBeenCalledTimes(1);
    await act(async () => finish({ studio: null, error: 'late' }));
    expect(container.textContent).not.toContain('SUBMITTING...');
    expect(alerts()).toEqual([
      'Could not submit verification request. Please try again.',
    ]);
  });

  it('labels a rejected Studio as a resubmission', async () => {
    mocks.fetchMyStudio.mockResolvedValue({
      studio: { ...studio, verification_status: 'rejected' },
      error: null,
    });
    await render();
    expect(container.textContent).toContain('RESUBMIT FOR VERIFICATION');
  });
});
