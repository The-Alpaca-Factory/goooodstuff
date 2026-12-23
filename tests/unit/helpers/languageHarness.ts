import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { vi } from 'vitest';
import type { AuthFakeValue } from '../fakes/authFake';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

export interface Viewer {
  userId?: string;
  offlineUserId?: string;
  profileLanguage?: string | null;
}

// Modules are imported on each mount, so a test that resets them gets one consistent copy.
export async function mountLanguage(
  saveProfileToDb: (patch: { language?: string }) => unknown,
) {
  const [{ LanguageSync }, { LanguageSection }, { AuthFake }, toast] =
    await Promise.all([
      import('../../../src/components/LanguageSync'),
      import('../../../src/components/profile/LanguageSection'),
      import('../fakes/authFake'),
      import('../../../src/store/toast'),
    ]);
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const showToast = vi.fn();

  const render = async (viewer: Viewer = {}) => {
    const auth = {
      user: viewer.userId ? { id: viewer.userId } : null,
      offlineUserId: viewer.offlineUserId ?? null,
      dbProfile: viewer.userId
        ? { id: viewer.userId, language: viewer.profileLanguage ?? null }
        : null,
      saveProfileToDb,
    } as unknown as AuthFakeValue;
    await act(async () => {
      root.render(
        createElement(
          AuthFake,
          { value: auth },
          createElement(
            toast.ToastActionsContext.Provider,
            { value: { showToast, clearToast: vi.fn() } },
            createElement(LanguageSync),
            createElement(LanguageSection),
          ),
        ),
      );
    });
  };

  return {
    render,
    showToast,
    container,
    tap: async (label: 'English' | 'ไทย') => {
      const button = [...container.querySelectorAll('button')].find(
        (b) => b.textContent === label,
      )!;
      await act(async () => button.click());
    },
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

export const settle = async () => {
  for (let i = 0; i < 3; i++) {
    await act(() => vi.dynamicImportSettled());
  }
};
