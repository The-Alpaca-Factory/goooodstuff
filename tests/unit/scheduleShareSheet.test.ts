// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { changeAppLanguage } from '../../src/i18n/i18n';
import { createQueryClient } from '../../src/lib/queryClient';
import { track } from '../../src/services/analytics';
import { makeWorkshop } from './fixtures';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), copy: vi.fn() }));

vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/services/studioScheduleService', () => ({
  fetchStudioSchedule: mocks.fetch,
}));
vi.mock('../../src/utils/browserActions', () => ({
  copyTextToClipboard: mocks.copy,
}));

import { ScheduleShareSheet } from '../../src/components/host/ScheduleShareSheet';

const data = {
  studio: {
    slug: 'clay-house',
    name: 'Clay House',
    bio: '',
    neighborhood: 'Ari',
  },
  listings: [
    makeWorkshop({
      title: 'Wheel Throwing',
      sessions: [
        {
          id: 's1',
          startsAt: '2027-01-02T03:00:00Z',
          dateIso: '2027-01-02',
          startTime: '10:00',
          status: 'open',
          remainingSeats: 3,
        } as never,
      ],
    }),
  ],
};

let container: HTMLDivElement;
let root: Root;
const onClose = vi.fn();
const onShareLink = vi.fn();

async function settle() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
const button = (text: string) =>
  [...dialog().querySelectorAll('button')].find((b) =>
    b.textContent?.startsWith(text),
  )!;

async function press(text: string) {
  await act(async () => button(text).click());
  await settle();
}

async function mount() {
  await act(async () =>
    root.render(
      createElement(
        QueryClientProvider,
        { client: createQueryClient() },
        createElement(ScheduleShareSheet, {
          slug: 'clay-house',
          onClose,
          onShareLink,
        }),
      ),
    ),
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-15T12:00:00+07:00'));
  vi.clearAllMocks();
  mocks.fetch.mockResolvedValue(data);
  mocks.copy.mockResolvedValue(true);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  await changeAppLanguage('en');
});

const inputs = () => [
  ...dialog().querySelectorAll<HTMLInputElement>('input[type="date"]'),
];

describe('ScheduleShareSheet (#847)', () => {
  it('is a labelled dialog that takes the focus and closes with Escape', async () => {
    await mount();
    expect(dialog().getAttribute('aria-modal')).toBe('true');
    const title = document.getElementById(
      dialog().getAttribute('aria-labelledby')!,
    );
    expect(title?.textContent).toBe('Share your schedule');
    expect(document.activeElement).toBe(title);
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('shares the link and closes', async () => {
    await mount();
    await press('Share link');
    expect(onShareLink).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('fills the next month with Sessions, then copies the text', async () => {
    await mount();
    await press('Copy as text');
    expect(inputs().map((input) => input.value)).toEqual([
      '2027-01-01',
      '2027-01-31',
    ]);
    await press('Copy');
    const text = `Clay House · 1–31 Jan

Sat 2 Jan
10:00 Wheel Throwing

Book: ${window.location.origin}/studios/clay-house`;
    expect(mocks.copy).toHaveBeenCalledWith(text);
    expect(dialog().textContent).toContain('Text copied');
    expect(track).toHaveBeenCalledWith('schedule_text_copied', {
      target: 'studio',
    });
  });

  it('keeps the text on screen when the copy fails', async () => {
    mocks.copy.mockResolvedValue(false);
    await mount();
    await press('Copy as text');
    await press('Copy');
    expect(dialog().textContent).toContain('Select the text and copy it');
    expect(dialog().querySelector('.select-all')?.textContent).toContain(
      '10:00 Wheel Throwing',
    );
    expect(track).not.toHaveBeenCalled();
  });

  it('turns Copy off when the range has no Session', async () => {
    await mount();
    await press('Copy as text');
    const [, to] = inputs();
    const setValue = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!;
    act(() => {
      to.focus();
      setValue.call(to, '2027-01-01');
      to.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(dialog().textContent).toContain('No Sessions on these dates.');
    expect(button('Copy').disabled).toBe(true);
  });

  it.each([
    ['a failed read', () => Promise.reject(new Error('offline'))],
    ['a hidden Studio', () => Promise.resolve(null)],
  ])('shows an error with a retry after %s', async (_name, fail) => {
    mocks.fetch.mockImplementationOnce(fail);
    await mount();
    await press('Copy as text');
    expect(dialog().querySelector('[role="alert"]')?.textContent).toContain(
      'Could not load your schedule.',
    );
    expect(dialog().textContent).not.toContain('No Sessions');
    await press('Try again');
    expect(dialog().textContent).toContain('10:00 Wheel Throwing');
  });

  it('speaks Thai', async () => {
    await changeAppLanguage('th');
    await mount();
    await press('คัดลอกเป็นข้อความ');
    await press('คัดลอก');
    expect(mocks.copy.mock.calls[0][0]).toContain('ส. 2 ม.ค.');
    expect(mocks.copy.mock.calls[0][0]).toContain('จอง: ');
    expect(dialog().textContent).toContain('คัดลอกข้อความแล้ว');
  });
});
