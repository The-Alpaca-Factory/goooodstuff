// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import '../../src/i18n/useHostListingTranslation';
import { createQueryClient } from '../../src/lib/queryClient';
import { track } from '../../src/services/analytics';
import { useUserQueryCleanup } from '../../src/store/useUserQueryCleanup';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  flag: true,
  userId: 'host-1',
  credits: vi.fn(),
  request: vi.fn(),
  image: vi.fn(),
  toast: vi.fn(),
}));

vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/hooks/useFeatureFlag', () => ({
  useFeatureFlag: () => mocks.flag,
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({ showToast: mocks.toast }),
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => ({
    user: { id: mocks.userId },
    getUserId: () => mocks.userId,
  }),
}));
vi.mock('../../src/services/scheduleImportService', () => ({
  fetchAiCredits: mocks.credits,
  requestScheduleImport: mocks.request,
}));
vi.mock('../../src/utils/scheduleImportImage', () => ({
  ImageTooLarge: class extends Error {},
  prepareScheduleImage: mocks.image,
}));

import { ScheduleImport } from '../../src/components/host/ScheduleImport';

const draft = (
  title: string,
  date: string,
  startTime: string,
  reason: string | null = null,
) => ({
  title,
  date,
  startTime,
  unclear: reason !== null,
  reason,
});

const drafts = {
  ok: true,
  result: {
    sessions: [
      draft('Clay Night', '2099-01-09', '18:30'),
      draft('Clay Night', '2099-01-10', '10:00', 'AM or PM not clear'),
      draft('Glaze Day', '2099-01-11', '13:00'),
    ],
    titlesWithoutTime: ['Open Studio'],
    pastDropped: 2,
  },
};

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
const onChange = vi.fn();
let sessionTimes: Record<string, string[]>;

function Harness({ approved }: { approved: boolean }) {
  useUserQueryCleanup(
    mocks.userId ? ({ id: mocks.userId } as never) : null,
    true,
  );
  return createElement(ScheduleImport, {
    approved,
    getSchedule: () => ({
      sessionTimes,
      scheduleConfig: { mode: 'weekly', daysOfWeek: [1], times: ['09:00'] },
    }),
    onChange,
  });
}

async function settle() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

async function render(approved = true) {
  await act(async () =>
    root.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(Harness, { approved }),
      ),
    ),
  );
  await settle();
}

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const buttons = () => [...document.querySelectorAll('button')];
const button = (text: string) =>
  buttons().find((b) => b.textContent?.startsWith(text))!;
const boxes = () => [
  ...dialog()!.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
];

async function press(element: HTMLElement) {
  await act(async () => element.click());
  await settle();
}

async function type(text: string) {
  const area = dialog()!.querySelector('textarea')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value',
    )!.set!.call(area, text);
    area.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function openAndRead(text = 'Clay Night 9 Jan 18:30') {
  await press(button('Import'));
  await press(button('Text'));
  await type(text);
  await press(button('Read schedule'));
}

beforeEach(() => {
  mocks.flag = true;
  mocks.userId = 'host-1';
  mocks.credits
    .mockReset()
    .mockResolvedValue({ left: 7, resetDate: '2099-02-01' });
  mocks.request.mockReset().mockResolvedValue(drafts);
  mocks.toast.mockReset();
  onChange.mockReset();
  vi.mocked(track).mockReset();
  sessionTimes = { '2099-01-09': ['18:30'] };
  client = createQueryClient();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('the Import button', () => {
  it('shows nothing with the flag off', async () => {
    mocks.flag = false;
    await render();
    expect(document.body.textContent).toBe('');
  });

  it('is locked for a Studio that is not approved', async () => {
    await render(false);
    const locked = button('Import');
    expect(locked.getAttribute('aria-disabled')).toBe('true');
    expect(document.body.textContent).toContain(
      'Verify your studio to use Import',
    );
    await press(locked);
    expect(dialog()).toBeNull();
  });
});

describe('the Import sheet', () => {
  it('shows the credits, the reset date and the privacy note', async () => {
    await render();
    await press(button('Import'));
    expect(dialog()!.textContent).toContain('7 AI Credits left');
    expect(dialog()!.textContent).toContain('Resets on Sun 1 Feb 2099');
    expect(dialog()!.textContent).toContain(
      "AI reads this to find your dates. We don't keep it. Remove customer details first.",
    );
    expect(button('Read schedule').disabled).toBe(true);
  });

  it('cannot read with no credits and says when they reset', async () => {
    mocks.credits.mockResolvedValue({ left: 0, resetDate: '2099-02-01' });
    await render();
    await press(button('Import'));
    await press(button('Text'));
    await type('Clay Night');
    expect(button('Read schedule').disabled).toBe(true);
    expect(dialog()!.textContent).toContain(
      'You have no AI Credits left. They reset on Sun 1 Feb 2099.',
    );
  });

  it('picks several titles, leaves unclear dates unticked and adds the ticked ones', async () => {
    await render();
    await openAndRead();
    expect(boxes()).toHaveLength(2);
    expect(dialog()!.textContent).toContain('Pick a title to see its dates.');
    expect(dialog()!.textContent).toContain(
      'No start time found for: Open Studio.',
    );
    expect(dialog()!.textContent).toContain('2 past dates were left out.');

    await press(boxes()[0]);
    await press(boxes()[1]);
    expect(boxes().map((box) => box.checked)).toEqual([
      true,
      true,
      true,
      false,
      true,
    ]);
    expect(dialog()!.textContent).toContain('AM or PM is not clear');

    await press(button('Add 2 dates'));
    expect(onChange).toHaveBeenCalledWith(
      { '2099-01-09': ['18:30'], '2099-01-11': ['13:00'] },
      expect.objectContaining({ mode: 'fixed' }),
    );
    expect(mocks.toast).toHaveBeenCalledWith('1 added, 1 skipped');
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(button('Import'));
  });

  it('picks the only title by itself', async () => {
    mocks.request.mockResolvedValue({
      ok: true,
      result: {
        ...drafts.result,
        sessions: drafts.result.sessions.slice(0, 2),
      },
    });
    await render();
    await openAndRead();
    expect(boxes().map((box) => box.checked)).toEqual([true, true, false]);
  });

  it('reuses the last result without a new request', async () => {
    await render();
    await openAndRead();
    await press(
      dialog()!.querySelector<HTMLElement>('[aria-label="Close Import"]')!,
    );
    // Another Listing mounts the button again
    await act(async () => root.unmount());
    root = createRoot(container);
    await render();
    await press(button('Import'));
    await press(button('Use your last import'));
    expect(boxes()).toHaveLength(2);
    expect(mocks.request).toHaveBeenCalledTimes(1);
  });

  it('forgets the last result when the User signs out', async () => {
    await render();
    await openAndRead();
    await press(
      dialog()!.querySelector<HTMLElement>('[aria-label="Close Import"]')!,
    );
    mocks.userId = '';
    await render();
    mocks.userId = 'host-1';
    await render();
    await press(button('Import'));
    expect(button('Use your last import')).toBeUndefined();
  });

  it('keeps the text after an error and says no credit was used', async () => {
    mocks.request.mockResolvedValue({
      ok: false,
      error: 'import_failed',
      creditsLeft: 7,
    });
    await render();
    await openAndRead('my schedule');
    const alert = dialog()!.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain('The schedule could not be read.');
    expect(alert.textContent).toContain('No AI Credit was used.');
    expect(dialog()!.querySelector('textarea')!.value).toBe('my schedule');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('never says the credit came back when the Worker could not settle', async () => {
    mocks.request.mockResolvedValue({
      ok: false,
      error: 'import_failed',
      creditsLeft: null,
    });
    await render();
    await openAndRead();
    expect(dialog()!.textContent).not.toContain('No AI Credit was used.');
    expect(dialog()!.textContent).toContain(
      'Check your AI Credits again in a few minutes.',
    );
  });

  it('says a picture that cannot be made small enough is too large', async () => {
    const { ImageTooLarge } =
      await import('../../src/utils/scheduleImportImage');
    mocks.image.mockRejectedValue(new ImageTooLarge());
    await render();
    await press(button('Import'));
    const input = dialog()!.querySelector<HTMLInputElement>('[type="file"]')!;
    Object.defineProperty(input, 'files', {
      value: [new File(['x'], 'poster.png', { type: 'image/png' })],
    });
    await act(async () =>
      input.dispatchEvent(new Event('change', { bubbles: true })),
    );
    await press(button('Read schedule'));
    expect(dialog()!.textContent).toContain(
      'This picture is too large to send.',
    );
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it('cancels the request when the sheet closes', async () => {
    let signal: AbortSignal | undefined;
    mocks.request.mockImplementation((_input, given: AbortSignal) => {
      signal = given;
      return new Promise(() => {});
    });
    await render();
    await openAndRead();
    expect(dialog()!.textContent).toContain('This can take up to 2 minutes.');
    await act(async () =>
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })),
    );
    expect(dialog()).toBeNull();
    expect(signal?.aborted).toBe(true);
  });

  it('tracks a cancel when the sheet closes while waiting', async () => {
    mocks.request.mockImplementation(() => new Promise(() => {}));
    await render();
    await openAndRead();
    await press(
      button('Cancel')
        .closest('[role="dialog"]')!
        .querySelector<HTMLElement>('[aria-label="Close Import"]')!,
    );
    expect(vi.mocked(track).mock.calls).toEqual([
      ['schedule_import_started', { input: 'text' }],
      ['schedule_import_failed', { input: 'text', reason: 'cancelled' }],
    ]);
  });

  it.each(['Cancel', 'Close Import'])(
    'does not say there are no credits right after %s',
    async (way) => {
      mocks.credits.mockResolvedValue({ left: 1, resetDate: '2099-02-01' });
      mocks.request.mockImplementation(() => new Promise(() => {}));
      await render();
      await openAndRead();
      // The Worker still holds the only credit
      mocks.credits.mockResolvedValue({ left: 0, resetDate: '2099-02-01' });
      if (way === 'Cancel') await press(button('Cancel'));
      else {
        await press(
          dialog()!.querySelector<HTMLElement>('[aria-label="Close Import"]')!,
        );
        await press(button('Import'));
      }
      const text = dialog()!.textContent;
      expect(text).toContain('Checking your AI Credits');
      expect(text).not.toContain('0 AI Credits');
      expect(text).not.toContain('no AI Credits left');
      expect(button('Read schedule').disabled).toBe(true);
    },
  );

  it('reads the credits again after a cancel', async () => {
    mocks.credits.mockResolvedValue({ left: 1, resetDate: '2099-02-01' });
    mocks.request.mockImplementation(() => new Promise(() => {}));
    await render();
    await openAndRead();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mocks.credits.mockResolvedValue({ left: 0, resetDate: '2099-02-01' });
    await press(button('Cancel'));
    mocks.credits.mockResolvedValue({ left: 1, resetDate: '2099-02-01' });
    await act(async () => vi.advanceTimersByTimeAsync(5_100));
    expect(dialog()!.textContent).toContain('1 AI Credit left');
    vi.useRealTimers();
  });

  it('tracks counts and reasons only', async () => {
    mocks.request.mockResolvedValueOnce({
      ok: false,
      error: 'no_schedule',
      creditsLeft: 7,
    });
    await render();
    await openAndRead('Secret Title 9 Jan');
    await press(button('Read schedule'));
    await press(boxes()[0]);
    await press(button('Add 1 date'));
    expect(vi.mocked(track).mock.calls).toEqual([
      ['schedule_import_started', { input: 'text' }],
      ['schedule_import_failed', { input: 'text', reason: 'no_schedule' }],
      ['schedule_import_started', { input: 'text' }],
      ['schedule_import_succeeded', { input: 'text', dates_found: 3 }],
      [
        'schedule_import_added',
        { reused: false, dates_found: 2, dates_added: 0, dates_skipped: 1 },
      ],
    ]);
  });
});
