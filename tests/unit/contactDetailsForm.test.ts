// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ProfileContactPage, {
  ContactDetailsForm,
} from '../../src/pages/ProfileContactPage';
import {
  buildContactDetailsUpdate,
  extractContactFormValues,
  validateContactDetailsForm,
} from '../../src/utils/profileDetails';
import type { UserProfile } from '../../shared/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mockStore = {
  profile: {
    id: 'u1',
    name: 'Ann',
    phone: '081-234-5678',
    contact: '081-234-5678',
    email: 'ann@example.com',
  } as UserProfile,
  updateProfile: vi.fn(),
  showToast: vi.fn(),
};

const mockAuth = {
  authLoading: false,
  user: { id: 'u1', email: 'ann@example.com' } as {
    id: string;
    email?: string;
  } | null,
};

const mockAccount = {
  profileStatus: 'ready' as 'loading' | 'ready' | 'failed',
  retryProfile: vi.fn(),
};

vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => mockStore,
}));

vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => mockAuth,
  useAccount: () => mockAccount,
}));

const NAME = '#profile-display-name';
const PHONE = '#profile-phone';
const LINE_ID = '#profile-line-id';
const EMAIL = '#profile-email';

let container: HTMLDivElement;
let root: Root;
const updateProfile = vi.fn();
const showToast = vi.fn();
const onSaved = vi.fn();

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 'u1',
    name: 'Ann',
    phone: '081-234-5678',
    contact: '081-234-5678',
    email: 'ann@example.com',
    ...overrides,
  } as UserProfile;
}

async function renderForm(p: UserProfile) {
  await act(async () => {
    root.render(
      createElement(
        MemoryRouter,
        null,
        createElement(ContactDetailsForm, {
          profile: p,
          updateProfile,
          showToast,
          onSaved,
        }),
      ),
    );
  });
}

async function renderPage() {
  await act(async () => {
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/profile/contact'] },
        createElement(
          Routes,
          null,
          createElement(Route, {
            path: '/profile/contact',
            element: createElement(ProfileContactPage),
          }),
          createElement(Route, {
            path: '/profile',
            element: createElement(
              'div',
              { 'data-testid': 'profile-home' },
              'Profile Home',
            ),
          }),
        ),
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

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  updateProfile.mockReset();
  showToast.mockReset();
  onSaved.mockReset();
  mockStore.updateProfile.mockReset();
  mockStore.showToast.mockReset();
  mockAccount.retryProfile.mockReset();
  mockStore.profile = makeProfile();
  mockAuth.authLoading = false;
  mockAuth.user = { id: 'u1', email: 'ann@example.com' };
  mockAccount.profileStatus = 'ready';
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('profileDetails contact helpers', () => {
  it('extracts phone-only, LINE-only, and combined contact values', () => {
    expect(
      extractContactFormValues(
        makeProfile({ phone: '081-234-5678', contact: '081-234-5678' }),
      ),
    ).toEqual({
      name: 'Ann',
      phone: '081-234-5678',
      lineId: '',
      email: 'ann@example.com',
    });

    expect(
      extractContactFormValues(
        makeProfile({ phone: '', contact: '@annline', email: '' }),
      ),
    ).toEqual({
      name: 'Ann',
      phone: '',
      lineId: '@annline',
      email: '',
    });

    expect(
      extractContactFormValues(
        makeProfile({
          phone: '081-234-5678 · LINE: LineID123',
          contact: '081-234-5678 · LINE: LineID123',
        }),
      ),
    ).toEqual({
      name: 'Ann',
      phone: '081-234-5678',
      lineId: 'LineID123',
      email: 'ann@example.com',
    });
  });

  it('builds a clean profile patch and round-trips phone + LINE ID', () => {
    const patch = buildContactDetailsUpdate(
      { name: 'Ann', email: 'ann@example.com' },
      {
        name: '  Por ',
        phone: ' 081-234-5678 ',
        lineId: ' LineID123 ',
        email: 'ann@example.com',
      },
    );
    expect(patch).toEqual({
      name: 'Por',
      phone: '081-234-5678',
      contact: '081-234-5678 · LINE: LineID123',
    });
    expect('email' in patch).toBe(false);

    const parsed = extractContactFormValues({
      name: patch.name!,
      phone: patch.contact!,
      contact: patch.contact,
      email: 'ann@example.com',
    });
    expect(parsed).toEqual({
      name: 'Por',
      phone: '081-234-5678',
      lineId: 'LineID123',
      email: 'ann@example.com',
    });
  });

  it('validates optional email format', () => {
    expect(
      validateContactDetailsForm({
        name: 'Ann',
        phone: '',
        lineId: '',
        email: '',
      }),
    ).toEqual({});
    expect(
      validateContactDetailsForm({
        name: 'Ann',
        phone: '',
        lineId: '',
        email: 'not-an-email',
      }).email,
    ).toBeTruthy();
    expect(
      validateContactDetailsForm({
        name: 'Ann',
        phone: '',
        lineId: '',
        email: 'por@example.com',
      }),
    ).toEqual({});
  });
});

describe('ContactDetailsForm', () => {
  it('starts from the saved name, phone, LINE ID, and email', async () => {
    await renderForm(
      makeProfile({
        phone: '081-234-5678',
        contact: '081-234-5678 · LINE: LineID123',
      }),
    );
    expect(field(NAME).value).toBe('Ann');
    expect(field(PHONE).value).toBe('081-234-5678');
    expect(field(LINE_ID).value).toBe('LineID123');
    expect(field(EMAIL).value).toBe('ann@example.com');
  });

  it('starts with empty phone and LINE ID when none is saved', async () => {
    await renderForm(makeProfile({ phone: '', contact: undefined }));
    expect(field(PHONE).value).toBe('');
    expect(field(LINE_ID).value).toBe('');
  });

  it('shows the saved values when the profile loads late', async () => {
    await renderForm(
      makeProfile({
        id: undefined,
        name: '',
        phone: '',
        contact: undefined,
        email: '',
      }),
    );
    expect(field(NAME).value).toBe('');
    await renderForm(
      makeProfile({
        id: 'u1',
        name: 'Late',
        phone: '',
        contact: '@late',
        email: 'late@example.com',
      }),
    );
    expect(field(NAME).value).toBe('Late');
    expect(field(LINE_ID).value).toBe('@late');
    expect(field(EMAIL).value).toBe('late@example.com');
  });

  it('keeps typed text when the saved values load late or change', async () => {
    await renderForm(
      makeProfile({ id: undefined, name: '', phone: '', contact: undefined }),
    );
    await type(NAME, 'Typed');
    await type(PHONE, '089-000-0000');
    await renderForm(makeProfile({ id: 'u1', name: 'Late', contact: '@late' }));
    await renderForm(makeProfile({ id: 'u1', name: 'Later', contact: '0999' }));
    expect(field(NAME).value).toBe('Typed');
    expect(field(PHONE).value).toBe('089-000-0000');
  });

  it('keeps a cleared field empty when the saved values change', async () => {
    await renderForm(makeProfile());
    await type(PHONE, '');
    await renderForm(makeProfile({ phone: '0999', contact: '0999' }));
    expect(field(PHONE).value).toBe('');
  });

  it('updates only the fields that the User has not changed', async () => {
    await renderForm(makeProfile());
    await type(NAME, 'Typed');
    await renderForm(makeProfile({ phone: '0888', contact: '0888' }));
    expect(field(NAME).value).toBe('Typed');
    expect(field(PHONE).value).toBe('0888');
  });

  it("shows another User's values and drops typed text", async () => {
    await renderForm(makeProfile({ id: 'u1' }));
    await type(NAME, 'Typed');
    await type(LINE_ID, 'TypedLine');
    await renderForm(
      makeProfile({
        id: 'u2',
        name: 'Bo',
        phone: '',
        contact: '@bo',
        email: 'bo@example.com',
      }),
    );
    expect(field(NAME).value).toBe('Bo');
    expect(field(LINE_ID).value).toBe('@bo');
    expect(field(EMAIL).value).toBe('bo@example.com');
  });

  it('follows the saved values again after a save', async () => {
    await renderForm(makeProfile());
    await type(NAME, '  Bea ');
    await type(PHONE, ' 0812345678 ');
    await submit();
    expect(field(NAME).value).toBe('Bea');
    expect(field(PHONE).value).toBe('0812345678');
    await renderForm(
      makeProfile({ name: 'Cleo', phone: '', contact: '@cleo' }),
    );
    expect(field(NAME).value).toBe('Cleo');
    expect(field(LINE_ID).value).toBe('@cleo');
  });

  it('saves trimmed details, calls updateProfile, showToast, and onSaved', async () => {
    await renderForm(makeProfile());
    await type(NAME, '  Bea ');
    await type(PHONE, ' 0812345678 ');
    await type(LINE_ID, ' bea_line ');
    await type(EMAIL, ' bea@example.com ');
    await submit();

    expect(updateProfile).toHaveBeenCalledExactlyOnceWith({
      name: 'Bea',
      phone: '0812345678',
      contact: '0812345678 · LINE: bea_line',
      email: 'bea@example.com',
    });
    expect(showToast).toHaveBeenCalledOnce();
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it('keeps the saved name when blank and clears empty phone and LINE ID', async () => {
    await renderForm(makeProfile());
    await type(NAME, '   ');
    await type(PHONE, '');
    await type(LINE_ID, '');
    await submit();

    expect(updateProfile).toHaveBeenCalledWith({
      name: 'Ann',
      phone: '',
      contact: undefined,
    });
    expect(field(NAME).value).toBe('Ann');
  });

  it('blocks submit on invalid email and recovers on valid submit', async () => {
    await renderForm(makeProfile());
    await type(EMAIL, 'bad-email');
    await submit();

    expect(updateProfile).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')).not.toBeNull();

    await type(EMAIL, 'valid@example.com');
    await submit();

    expect(updateProfile).toHaveBeenCalledWith({
      name: 'Ann',
      phone: '081-234-5678',
      contact: '081-234-5678',
      email: 'valid@example.com',
    });
    expect(onSaved).toHaveBeenCalledOnce();
  });
});

describe('ProfileContactPage', () => {
  it('shows a sign-in prompt linking to /login when signed out', async () => {
    mockAuth.user = null;
    await renderPage();

    expect(container.querySelector('form')).toBeNull();
    const loginLink = container.querySelector(
      'a[href="/login?redirect=%2Fprofile%2Fcontact"]',
    );
    expect(loginLink).not.toBeNull();
    const backLink = container.querySelector('a[href="/profile"]');
    expect(backLink).not.toBeNull();
  });

  it('navigates back to /profile after saving changes', async () => {
    await renderPage();

    await type(NAME, 'Por');
    await submit();

    expect(mockStore.updateProfile).toHaveBeenCalledWith({
      name: 'Por',
      phone: '081-234-5678',
      contact: '081-234-5678',
    });
    expect(mockStore.showToast).toHaveBeenCalledOnce();
    expect(
      container.querySelector('[data-testid="profile-home"]'),
    ).not.toBeNull();
  });
});
