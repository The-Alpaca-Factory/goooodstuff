// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContactDetailsSection } from '../../src/components/profile/ContactDetailsSection';
import type { UserProfile } from '../../shared/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const NAME = '#profile-display-name';
const CONTACT = '#profile-contact-phone-line';

let container: HTMLDivElement;
let root: Root;
const updateProfile = vi.fn();
const showToast = vi.fn();

function profile(overrides: Partial<UserProfile> = {}): UserProfile {
  return { name: 'Ann', contact: '081-234-5678', ...overrides } as UserProfile;
}

async function render(p: UserProfile, requiresSignIn = false) {
  await act(async () => {
    root.render(
      createElement(
        MemoryRouter,
        null,
        createElement(ContactDetailsSection, {
          profile: p,
          requiresSignIn,
          updateProfile,
          showToast,
        }),
      ),
    );
  });
}

function field(selector: string) {
  return container.querySelector(selector) as HTMLInputElement;
}

async function type(selector: string, value: string) {
  const el = field(selector);
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(el, value);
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

function saveButton() {
  return container.querySelector('button[type="submit"]')!;
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  updateProfile.mockReset();
  showToast.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  act(() => root.unmount());
  container.remove();
});

describe('Profile contact form', () => {
  it('starts from the saved name and contact', async () => {
    await render(profile());
    expect(field(NAME).value).toBe('Ann');
    expect(field(CONTACT).value).toBe('081-234-5678');
  });

  it('starts with an empty contact when none is saved', async () => {
    await render(profile({ contact: undefined }));
    expect(field(CONTACT).value).toBe('');
  });

  it('shows the saved values when the profile loads late', async () => {
    await render(profile({ name: '', contact: undefined }));
    expect(field(NAME).value).toBe('');
    await render(profile({ name: 'Late', contact: '@late' }));
    expect(field(NAME).value).toBe('Late');
    expect(field(CONTACT).value).toBe('@late');
  });

  it('keeps typed text when the saved values load late or change', async () => {
    await render(profile({ name: '', contact: undefined }));
    await type(NAME, 'Typed');
    await type(CONTACT, 'Typed contact');
    await render(profile({ id: 'u1', name: 'Late', contact: '@late' }));
    await render(profile({ id: 'u1', name: 'Later', contact: '0999' }));
    expect(field(NAME).value).toBe('Typed');
    expect(field(CONTACT).value).toBe('Typed contact');
  });

  it('keeps a cleared field empty when the saved values change', async () => {
    await render(profile());
    await type(CONTACT, '');
    await render(profile({ contact: '0999' }));
    expect(field(CONTACT).value).toBe('');
  });

  it('keeps what the User typed while the saved values stay the same', async () => {
    await render(profile());
    await type(NAME, 'Typed');
    await render(profile());
    expect(field(NAME).value).toBe('Typed');
  });

  it('updates only the field that the User has not changed', async () => {
    await render(profile());
    await type(NAME, 'Typed');
    await render(profile({ contact: '0999' }));
    await render(profile({ name: 'Saved', contact: '0888' }));
    expect(field(NAME).value).toBe('Typed');
    expect(field(CONTACT).value).toBe('0888');
  });

  it("shows another User's values and drops typed text", async () => {
    await render(profile({ id: 'u1' }));
    await type(NAME, 'Typed');
    await type(CONTACT, 'Typed contact');
    await render(profile({ id: 'u2', name: 'Bo', contact: '@bo' }));
    expect(field(NAME).value).toBe('Bo');
    expect(field(CONTACT).value).toBe('@bo');
  });

  it('drops typed text on sign-out, even when the saved values stay the same', async () => {
    await render(profile({ id: 'u1' }));
    await type(NAME, 'Typed');
    await render(profile({ id: undefined }), true);
    await render(profile({ id: 'u1' }));
    expect(field(NAME).value).toBe('Ann');
  });

  it('follows the saved values again after a save', async () => {
    await render(profile());
    await type(NAME, '  Bea ');
    await type(CONTACT, ' 0812345678 ');
    await submit();
    expect(field(NAME).value).toBe('Bea');
    expect(field(CONTACT).value).toBe('0812345678');
    await render(profile({ name: 'Bea', contact: '0812345678' }));
    await render(profile({ name: 'Cleo', contact: '@cleo' }));
    expect(field(NAME).value).toBe('Cleo');
    expect(field(CONTACT).value).toBe('@cleo');
  });

  it('shows the kept name after a save with a blank name', async () => {
    await render(profile());
    await type(NAME, '   ');
    await submit();
    expect(field(NAME).value).toBe('Ann');
  });

  it('saves trimmed details, shows Saved, then goes back to the label', async () => {
    vi.useFakeTimers();
    await render(profile());
    await type(NAME, '  Bea ');
    await type(CONTACT, ' 0812345678 ');
    await submit();
    expect(updateProfile).toHaveBeenCalledExactlyOnceWith({
      name: 'Bea',
      contact: '0812345678',
      phone: '0812345678',
    });
    expect(showToast).toHaveBeenCalledWith('Profile details saved');
    expect(saveButton().textContent).toBe('Saved');
    await act(async () => vi.advanceTimersByTime(1799));
    expect(saveButton().textContent).toBe('Saved');
    await act(async () => vi.advanceTimersByTime(2));
    expect(saveButton().textContent).toBe('Save contact details');
  });

  it('keeps the saved name when the name is blank and drops an empty contact', async () => {
    await render(profile());
    await type(NAME, '   ');
    await type(CONTACT, '');
    await submit();
    expect(updateProfile).toHaveBeenCalledWith({
      name: 'Ann',
      contact: undefined,
    });
  });

  it('does not set a phone for a LINE ID', async () => {
    await render(profile());
    await type(CONTACT, '@line');
    await submit();
    expect(updateProfile).toHaveBeenCalledWith({
      name: 'Ann',
      contact: '@line',
    });
  });

  it('shows the form again with the new saved values after a save', async () => {
    await render(profile());
    await type(NAME, 'Bea');
    await submit();
    await render(profile({ name: 'Bea' }));
    expect(field(NAME).value).toBe('Bea');
    expect(field(CONTACT).value).toBe('081-234-5678');
  });

  it('shows a sign-in prompt and no form when signed out', async () => {
    await render(profile(), true);
    expect(container.querySelector('form')).toBeNull();
    expect(container.textContent).toContain('Sign in to sync your profile');
  });

  it('shows the saved values again after sign-in', async () => {
    await render(profile(), true);
    await render(profile(), false);
    expect(field(NAME).value).toBe('Ann');
  });
});
