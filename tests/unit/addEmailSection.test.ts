// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const actions = vi.hoisted(() => ({
  startEmailChange: vi.fn(),
  verifyEmailChange: vi.fn(),
}));
vi.mock('../../src/store/useAuthActions', () => ({
  useAuthActions: () => actions,
}));

import { AddEmailSection } from '../../src/components/profile/AddEmailSection';
import { changeAppLanguage } from '../../src/i18n/i18n';

const showToast = vi.fn();
let root: Root;
let container: HTMLDivElement;

function mount(email: string, profileEmail: string | null = null) {
  const auth = {
    user: { id: 'u1', email },
    dbProfile: { id: 'u1', email: profileEmail },
  } as unknown as AuthFakeValue;
  act(() => {
    root.render(
      createElement(
        AuthFake,
        { value: auth },
        createElement(AddEmailSection, { showToast }),
      ),
    );
  });
}

function type(selector: string, value: string) {
  const input = container.querySelector<HTMLInputElement>(selector)!;
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function submit() {
  await act(async () => {
    container
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
}

async function click(label: string) {
  const button = [...container.querySelectorAll('button')].find(
    (item) => item.textContent === label,
  )!;
  await act(async () => button.click());
}

async function sendCode(email: string) {
  type('#profile-add-email', email);
  await submit();
}

const alertText = () =>
  container.querySelector('[role="alert"]')?.textContent ?? '';

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  actions.startEmailChange.mockReset().mockResolvedValue({ error: null });
  actions.verifyEmailChange.mockReset().mockResolvedValue({ error: null });
  showToast.mockReset();
});

afterEach(async () => {
  act(() => root.unmount());
  container.remove();
  await changeAppLanguage('en');
});

describe('AddEmailSection', () => {
  it('shows only to a User with no email', () => {
    mount('');
    expect(container.textContent).toContain('Add your email');
    mount('has@example.com');
    expect(container.textContent).toBe('');
    mount('', 'saved@example.com');
    expect(container.textContent).toBe('');
  });

  it('shows Thai text', async () => {
    mount('');
    await act(async () => {
      await changeAppLanguage('th');
    });
    expect(container.textContent).toContain('เพิ่มอีเมลของคุณ');
    expect(container.textContent).toContain('ส่งรหัส');
  });

  it('sends a code, then confirms it', async () => {
    mount('');
    await sendCode('New@Example.com');
    expect(actions.startEmailChange).toHaveBeenCalledWith(
      'u1',
      'New@Example.com',
    );
    expect(container.textContent).toContain('new@example.com');

    type('input[aria-label="Digit 1 of 6"]', '123456');
    await submit();
    expect(actions.verifyEmailChange).toHaveBeenCalledWith(
      'u1',
      'New@Example.com',
      '123456',
    );
    expect(showToast).toHaveBeenCalledWith('Email added');
  });

  it('does not send an invalid address', async () => {
    mount('');
    await sendCode('nope');
    expect(actions.startEmailChange).not.toHaveBeenCalled();
    expect(alertText()).toContain('valid email address');
  });

  it('says when another User has the address', async () => {
    actions.startEmailChange.mockResolvedValue({
      error:
        'This email is already used by another account. Sign in to that account, or use another email.',
    });
    mount('');
    await sendCode('taken@example.com');
    expect(alertText()).toBe(
      'This email is already used by another account. Sign in to that account, or use another email.',
    );
    expect(container.querySelector('#profile-add-email')).not.toBeNull();
  });

  it('keeps the code step after a wrong code, and sends a new one', async () => {
    actions.verifyEmailChange.mockResolvedValue({
      error: 'Token has expired or is invalid',
    });
    mount('');
    await sendCode('new@example.com');
    type('input[aria-label="Digit 1 of 6"]', '000000');
    await submit();
    expect(alertText()).toBe('Token has expired or is invalid');
    expect(showToast).not.toHaveBeenCalled();

    await click('Resend');
    expect(actions.startEmailChange).toHaveBeenCalledTimes(2);
    expect(alertText()).toBe('');
    expect(container.textContent).toContain(
      'A new 6-digit code was sent to new@example.com.',
    );
  });

  it.each([
    ['send', actions.startEmailChange],
    ['verify', actions.verifyEmailChange],
  ])(
    'clears the address without a message when the User changed at %s',
    async (step, action) => {
      action.mockResolvedValue({
        error: 'The signed-in User changed.',
        ownerChanged: true,
      });
      mount('');
      await sendCode('new@example.com');
      if (step === 'verify') {
        type('input[aria-label="Digit 1 of 6"]', '123456');
        await submit();
      }
      expect(alertText()).toBe('');
      expect(showToast).not.toHaveBeenCalled();
      expect(
        container.querySelector<HTMLInputElement>('#profile-add-email')!.value,
      ).toBe('');
    },
  );

  it('goes back to the address step', async () => {
    mount('');
    await sendCode('new@example.com');
    await click('Use a different email');
    expect(container.querySelector('#profile-add-email')).not.toBeNull();
  });
});
