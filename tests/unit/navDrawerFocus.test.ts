// @vitest-environment jsdom
// Keyboard focus in the menu (#674). jsdom has no native Tab order; tests/e2e/menu-focus.spec.ts covers it.
import { createElement, act, StrictMode, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';
import { AppStoreProvider } from '../../src/store/AppStoreContext';
import { ToastProvider } from '../../src/store/ToastContext';
import { NavDrawer } from '../../src/components/NavDrawer';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../../src/pwa/useInstall', () => ({
  useInstall: () => ({ offer: 'ios' }),
}));

const visitor = {
  authLoading: false,
  forcedSignOutCount: 0,
  offlineUserId: null,
  user: null,
  dbProfile: null,
  dbStudio: null,
  profileStatus: 'ready',
} as unknown as AuthFakeValue;

const signedIn = {
  ...visitor,
  user: { id: 'u1', email: 'a@example.com' },
  dbProfile: {
    id: 'u1',
    display_name: 'Ann',
    email: 'a@example.com',
    is_admin: false,
  },
} as unknown as AuthFakeValue;

const adminUser = {
  ...signedIn,
  dbProfile: {
    id: 'u1',
    display_name: 'Admin',
    email: 'admin@example.com',
    is_admin: true,
  },
} as unknown as AuthFakeValue;

let container: HTMLDivElement;
let root: Root;
let rerenderParent: () => void;

function Page({ mountWhenOpen }: { mountWhenOpen: boolean }) {
  const [open, setOpen] = useState(false);
  const [, setRenders] = useState(0);
  rerenderParent = () => setRenders((n) => n + 1);
  // Inline on purpose: every caller passes a new onClose on each render
  const drawer = createElement(NavDrawer, {
    open,
    onClose: () => setOpen(false),
  });
  return createElement(
    'div',
    null,
    createElement(
      'button',
      { id: 'opener', onClick: () => setOpen(true) },
      'Open menu',
    ),
    mountWhenOpen ? open && drawer : drawer,
  );
}

const flush = () =>
  act(async () => {
    for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
  });

async function openMenu({
  mountWhenOpen = false,
  auth = visitor,
  initialEntries = ['/discover'],
}: {
  mountWhenOpen?: boolean;
  auth?: AuthFakeValue;
  initialEntries?: string[];
} = {}) {
  await act(async () =>
    root.render(
      createElement(
        StrictMode,
        null,
        createElement(
          MemoryRouter,
          { initialEntries },
          createElement(
            AuthFake,
            { value: auth },
            createElement(
              ToastProvider,
              null,
              createElement(
                QueryClientProvider,
                { client: createQueryClient() },
                createElement(
                  AppStoreProvider,
                  null,
                  createElement(Page, { mountWhenOpen }),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
  opener().focus();
  await act(async () => opener().click());
  await flush();
}

const opener = () => document.getElementById('opener') as HTMLButtonElement;
const menu = () => container.querySelector('[role="dialog"]');
const panel = () => container.querySelector('aside') as HTMLElement;
const closeButton = () =>
  panel().querySelector<HTMLElement>('button[aria-label="Close menu"]')!;
const backdrop = () =>
  container.querySelector<HTMLElement>(
    'button[aria-label="Close navigation menu"]',
  )!;
const stops = () => [
  ...panel().querySelectorAll<HTMLElement>('a[href], button'),
];
const menuButton = (text: string) =>
  stops().find((el) => el.textContent === text)!;
const sheet = () =>
  document.body.querySelector<HTMLElement>(
    '[role="dialog"][aria-labelledby$="-sheet-title"]',
  );

async function press(key: string, shiftKey = false) {
  const event = new KeyboardEvent('keydown', {
    key,
    shiftKey,
    bubbles: true,
    cancelable: true,
  });
  await act(async () => {
    (document.activeElement ?? document.body).dispatchEvent(event);
  });
  return event;
}

async function click(element: HTMLElement) {
  element.focus();
  await act(async () => element.click());
  await flush();
}

beforeEach(() => {
  window.localStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe.each([
  ['stays mounted', false],
  ['mounts when opened', true],
])('menu focus when the drawer %s', (_, mountWhenOpen) => {
  it('moves to the close button on open', async () => {
    await openMenu({ mountWhenOpen });
    expect(document.activeElement).toBe(closeButton());
  });

  it.each([
    ['Escape', () => press('Escape')],
    ['the close button', () => click(closeButton())],
    ['the backdrop', () => click(backdrop())],
  ])('returns to the opener after %s', async (_, close) => {
    await openMenu({ mountWhenOpen });
    await close();
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(opener());
  });
});

describe('menu Tab order', () => {
  it('wraps at both ends', async () => {
    await openMenu();
    const items = stops();
    items.at(-1)!.focus();
    expect((await press('Tab')).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(items[0]);
    await press('Tab', true);
    expect(document.activeElement).toBe(items.at(-1));
  });

  it('moves one stop at a time', async () => {
    await openMenu();
    const items = stops();
    const start = items.indexOf(closeButton());
    await press('Tab');
    expect(document.activeElement).toBe(items[start + 1]);
    await press('Tab', true);
    expect(document.activeElement).toBe(items[start]);
  });

  it('comes back into the panel from outside it', async () => {
    await openMenu();
    opener().focus();
    await press('Tab');
    expect(document.activeElement).toBe(stops()[0]);
  });

  it('leaves the backdrop out', async () => {
    await openMenu();
    expect(backdrop().tabIndex).toBe(-1);
  });

  it('keeps focus where it is when the parent re-renders', async () => {
    await openMenu();
    menuButton('My Profile').focus();
    await act(async () => rerenderParent());
    expect(document.activeElement).toBe(menuButton('My Profile'));
    await press('Escape');
    expect(document.activeElement).toBe(opener());
  });
});

describe('menu links', () => {
  it('do not pull focus back to the opener', async () => {
    await openMenu({ auth: signedIn });
    await click(menuButton('My Bookings'));
    expect(menu()).toBeNull();
    expect(document.activeElement).not.toBe(opener());
  });
});

describe('sheets opened from the menu', () => {
  it('leave focus and Escape to the install guide', async () => {
    await openMenu({ auth: signedIn });
    await click(menuButton('Install app'));
    expect(sheet()!.contains(document.activeElement)).toBe(true);
    await press('Tab');
    expect(sheet()!.contains(document.activeElement)).toBe(true);
    await press('Escape');
    expect(sheet()).toBeNull();
    expect(menu()).not.toBeNull();
    expect(document.activeElement).toBe(menuButton('Install app'));
  });

  it('keep focus in the feedback sheet when the parent re-renders', async () => {
    await openMenu();
    await click(menuButton('Something to tell us?'));
    const close = sheet()!.querySelector<HTMLElement>('form button')!;
    close.focus();
    await act(async () => rerenderParent());
    expect(document.activeElement).toBe(close);
  });

  it('return focus to the opener when feedback closes the menu', async () => {
    await openMenu();
    await click(menuButton('Something to tell us?'));
    expect(document.activeElement?.tagName).toBe('TEXTAREA');
    await press('Escape');
    expect(sheet()).toBeNull();
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(opener());
  });

  it('opens the feedback sheet from Contact us for corporate events', async () => {
    await openMenu();
    await click(menuButton('Contact us for corporate events'));
    expect(sheet()).not.toBeNull();
    expect(document.activeElement?.tagName).toBe('TEXTAREA');
    await press('Escape');
    expect(sheet()).toBeNull();
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(opener());
  });
});

describe('menu layout by auth state', () => {
  it('shows explorer, profile, utility, and auth links when logged out', async () => {
    await openMenu({ auth: visitor });
    const text = panel().textContent ?? '';
    expect(text).toContain('Discover');
    expect(text).toContain('My Profile');
    expect(text).toContain('Something to tell us?');
    expect(text).toContain('Contact us for corporate events');
    expect(text).not.toContain('For explorers');
    expect(text).not.toContain('For Hosts');
    expect(text).not.toContain('My Bookings');
    expect(text).not.toContain('Studio Dashboard');
    expect(text).not.toContain('Install app');
    expect(text).not.toContain('Platform Admin');
    expect(text).not.toContain('Notifications');

    const logIn = panel().querySelector<HTMLAnchorElement>('a[href="/login"]');
    const signUp = panel().querySelector<HTMLAnchorElement>(
      'a[href="/onboarding"]',
    );
    expect(logIn?.textContent).toBe('Log in');
    expect(signUp?.textContent).toBe('Sign up');
  });

  it('shows explorer, host, and install items when logged in without CRM or Notifications', async () => {
    await openMenu({ auth: signedIn });
    const text = panel().textContent ?? '';
    expect(text).toContain('For explorers');
    expect(text).toContain('Discover');
    expect(text).toContain('My Bookings');
    expect(text).toContain('My Profile');
    expect(text).toContain('For Hosts');
    expect(text).toContain('Studio Dashboard');
    expect(text).toContain('Something to tell us?');
    expect(text).toContain('Install app');
    expect(text).toContain('Contact us for corporate events');
    expect(text).not.toContain('CRM');
    expect(text).not.toContain('Notifications');
    expect(text).not.toContain('Platform Admin');
    expect(panel().querySelector('a[href="/login"]')).toBeNull();
    expect(panel().querySelector('a[href="/onboarding"]')).toBeNull();
  });

  it('shows Platform Admin only for admins', async () => {
    await openMenu({ auth: adminUser });
    const text = panel().textContent ?? '';
    expect(text).toContain('Platform Admin');
    expect(text).toContain('Admin Verification');
    expect(panel().querySelector('a[href="/admin"]')).not.toBeNull();
  });

  it('marks My Profile active on nested profile routes', async () => {
    await openMenu({ auth: visitor, initialEntries: ['/profile/saved'] });
    const profileLink =
      panel().querySelector<HTMLAnchorElement>('a[href="/profile"]');
    expect(profileLink?.className).toContain('bg-ink');
  });
});
