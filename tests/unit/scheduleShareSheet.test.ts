// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { changeAppLanguage } from '../../src/i18n/i18n';
import { createQueryClient } from '../../src/lib/queryClient';
import { captureException, track } from '../../src/services/analytics';
import {
  DEFAULT_STYLE,
  LOOKS,
  type ScheduleStyle,
} from '../../src/utils/scheduleStyle';
import { makeWorkshop } from './fixtures';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  copy: vi.fn(),
  draw: vi.fn(),
  fetchStyle: vi.fn(),
  saveStyle: vi.fn(),
  download: vi.fn(),
  PhotoError: class extends Error {},
}));

vi.mock('../../src/services/analytics', () => ({
  track: vi.fn(),
  captureException: vi.fn(),
}));
vi.mock('../../src/services/studioScheduleService', () => ({
  fetchStudioSchedule: mocks.fetch,
}));
vi.mock('../../src/services/scheduleStyleService', () => ({
  fetchScheduleStyle: mocks.fetchStyle,
  saveScheduleStyle: mocks.saveStyle,
}));
vi.mock('../../src/utils/browserActions', () => ({
  copyTextToClipboard: mocks.copy,
  triggerDownload: mocks.download,
}));
// Canvas and fonts do not exist in jsdom
vi.mock('../../src/utils/scheduleImageDraw', () => ({
  drawScheduleImages: mocks.draw,
  PhotoError: mocks.PhotoError,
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
          studioId: 'studio-1',
          userId: 'host-1',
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
  mocks.fetchStyle.mockResolvedValue(null);
  mocks.saveStyle.mockResolvedValue(undefined);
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

function setDate(input: HTMLInputElement, value: string) {
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value',
  )!.set!;
  act(() => {
    input.focus();
    setValue.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const at = (time: string) => new Date(`2027-01-02T${time}+07:00`);

const twoSessions = {
  ...data,
  listings: [
    makeWorkshop({
      title: 'Wheel Throwing',
      sessions: ['10:00', '14:00'].map(
        (time) =>
          ({
            id: time,
            startsAt: at(`${time}:00`).toISOString(),
            dateIso: '2027-01-02',
            startTime: time,
            status: 'open',
            remainingSeats: 3,
          }) as never,
      ),
    }),
  ],
};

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
    setDate(inputs()[1], '2027-01-01');
    expect(dialog().textContent).toContain('No Sessions on these dates.');
    expect(button('Copy').disabled).toBe(true);
  });

  it('copies only what has not started at the time of the tap', async () => {
    vi.setSystemTime(at('09:59:00'));
    mocks.fetch.mockResolvedValue(twoSessions);
    await mount();
    await press('Copy as text');
    vi.setSystemTime(at('10:01:00'));
    await press('Copy');
    expect(mocks.copy.mock.calls[0][0]).not.toContain('10:00');
    expect(mocks.copy.mock.calls[0][0]).toContain('14:00');
    expect(dialog().textContent).toContain('Text copied');
  });

  it('copies nothing when the last Session has started', async () => {
    vi.setSystemTime(at('09:59:00'));
    await mount();
    await press('Copy as text');
    vi.setSystemTime(at('10:01:00'));
    await press('Copy');
    expect(mocks.copy).not.toHaveBeenCalled();
    expect(dialog().textContent).toContain('No Sessions on these dates.');
    expect(dialog().contains(document.activeElement)).toBe(true);
  });

  it('drops a started Session when the page shows again', async () => {
    vi.setSystemTime(at('09:59:00'));
    await mount();
    await press('Copy as text');
    vi.setSystemTime(at('10:01:00'));
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(dialog().textContent).toContain('No Sessions on these dates.');
  });

  it('drops a Session at its start and moves From at Bangkok midnight', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-02T09:59:00+07:00'));
    mocks.fetch.mockResolvedValue(twoSessions);
    const step = (ms: number) =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    await mount();
    await act(async () => button('Copy as text').click());
    await step(100);
    const preview = () => dialog().querySelector('.select-all')?.textContent;
    expect(preview()).toContain('10:00');
    await step(61_000);
    expect(preview()).not.toContain('10:00');
    expect(preview()).toContain('14:00');
    expect(inputs()[0].value).toBe('2027-01-02');
    // One step for each timer: the next one is set after a render
    await step(4 * 60 * 60 * 1000);
    await step(10 * 60 * 60 * 1000);
    expect(inputs()[0].value).toBe('2027-01-03');
  });

  it('keeps the confirmation until the dates change', async () => {
    await mount();
    await press('Copy as text');
    await press('Copy');
    expect(dialog().textContent).toContain('Text copied');
    setDate(inputs()[1], '2027-01-20');
    expect(dialog().textContent).not.toContain('Text copied');
  });

  it('keeps the last picked date when a field is cleared', async () => {
    await mount();
    await press('Copy as text');
    const [from, to] = inputs();
    setDate(from, '2027-01-02');
    setDate(to, '2027-01-20');
    setDate(from, '');
    act(() => from.blur());
    expect(inputs().map((input) => input.value)).toEqual([
      '2027-01-02',
      '2027-01-20',
    ]);
  });

  it('limits a From far in the future', async () => {
    await mount();
    await press('Copy as text');
    const [from] = inputs();
    expect(from.max).toBe('2028-12-31');
    setDate(from, '9999-12-31');
    act(() => from.blur());
    expect(inputs().map((input) => input.value)).toEqual([
      '2028-12-31',
      '2028-12-31',
    ]);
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
    expect(document.activeElement?.textContent).toBe('Schedule as text');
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

describe('ScheduleShareSheet image (#848)', () => {
  const share = vi.fn();
  const canShare = vi.fn();
  const drawn = (input: { design: string }) =>
    Promise.resolve(
      [1, 2].map((n) => ({
        blob: new Blob(['png']),
        alt: `${input.design} image ${n}`,
      })),
    );

  beforeEach(() => {
    let id = 0;
    URL.createObjectURL = vi.fn(() => `blob:${++id}`);
    URL.revokeObjectURL = vi.fn();
    share.mockResolvedValue(undefined);
    canShare.mockReturnValue(true);
    Object.assign(navigator, { share, canShare });
    mocks.draw.mockImplementation(drawn);
    // The editor loads font samples
    vi.stubGlobal(
      'FontFace',
      class {
        load = () => Promise.resolve(this);
      },
    );
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { add: vi.fn() },
    });
  });

  afterEach(() => {
    Object.assign(navigator, { share: undefined, canShare: undefined });
    vi.unstubAllGlobals();
  });

  const alts = () =>
    [...dialog().querySelectorAll<HTMLImageElement>('[role="region"] img')].map(
      (img) => img.alt,
    );

  async function open() {
    await mount();
    await press('Make an image');
    // The view is a lazy chunk
    await vi.waitFor(() => expect(alts()).toHaveLength(2));
  }

  it('makes the list first, and the calendar on request', async () => {
    await open();
    expect(alts()).toEqual(['list image 1', 'list image 2']);
    expect(button('List').getAttribute('aria-pressed')).toBe('true');
    expect(inputs().map((input) => input.value)).toEqual([
      '2027-01-01',
      '2027-01-31',
    ]);
    expect(mocks.draw.mock.calls[0][0]).toMatchObject({
      design: 'list',
      studioName: 'Clay House',
      neighborhood: 'Ari',
      photo: 'https://x.test/w.jpg',
    });
    expect(JSON.stringify(mocks.draw.mock.calls[0][0])).not.toContain(
      '/studios/',
    );
    await press('Calendar');
    expect(alts()).toEqual(['calendar image 1', 'calendar image 2']);
  });

  it('shares all the images and records no names', async () => {
    await open();
    await press('Share image');
    const { files } = share.mock.calls[0][0] as { files: File[] };
    expect(files.map((file) => [file.name, file.type])).toEqual([
      ['clay-house-schedule-list-1.png', 'image/png'],
      ['clay-house-schedule-list-2.png', 'image/png'],
    ]);
    expect(mocks.download).not.toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith('schedule_image_shared', {
      design: 'list',
      photo: 'listing',
      look: 'goooodstuff',
      images: 2,
      result: 'shared',
    });
  });

  it('shows no error when the Host closes the share menu', async () => {
    share.mockRejectedValue(new DOMException('closed', 'AbortError'));
    await open();
    await press('Share image');
    expect(mocks.download).not.toHaveBeenCalled();
    expect(dialog().querySelector('[role="alert"]')).toBeNull();
    expect(track).not.toHaveBeenCalled();
  });

  it.each([
    ['cannot share files', () => canShare.mockReturnValue(false)],
    [
      'refuses to share them',
      () => share.mockRejectedValue(new DOMException('no', 'NotAllowedError')),
    ],
  ])('downloads when the device %s', async (_name, arrange) => {
    arrange();
    await open();
    await press('Share image');
    await vi.waitFor(() => expect(mocks.download).toHaveBeenCalledTimes(2));
    expect(dialog().textContent).toContain('Downloaded to this device.');
    const links = [...dialog().querySelectorAll('a[download]')];
    expect(links.map((link) => link.textContent)).toEqual([
      'Image 1',
      'Image 2',
    ]);
    expect(track).toHaveBeenCalledWith('schedule_image_shared', {
      design: 'list',
      photo: 'listing',
      look: 'goooodstuff',
      images: 2,
      result: 'downloaded',
    });
  });

  it('never shares an image with a Session that has started', async () => {
    vi.setSystemTime(at('09:59:00'));
    mocks.fetch.mockResolvedValue(twoSessions);
    await open();
    vi.setSystemTime(at('10:01:00'));
    await press('Share image');
    expect(share).not.toHaveBeenCalled();
    expect(dialog().textContent).toContain('Your schedule changed.');
    const last = mocks.draw.mock.calls.at(-1)![0];
    expect(JSON.stringify(last.days)).not.toContain('10:00');
    await press('Share image');
    expect(share).toHaveBeenCalledTimes(1);
  });

  it('turns the button off when the range has no Session', async () => {
    await open();
    setDate(inputs()[1], '2027-01-01');
    expect(dialog().textContent).toContain('No Sessions on these dates.');
    expect(alts()).toEqual([]);
    expect(button('Share image').disabled).toBe(true);
  });

  it('can try again when an image cannot be made', async () => {
    mocks.draw.mockRejectedValueOnce(new Error('no canvas'));
    await mount();
    await press('Make an image');
    await vi.waitFor(() =>
      expect(dialog().textContent).toContain('Could not make the image.'),
    );
    expect(button('Share image').disabled).toBe(true);
    await press('Try again');
    expect(alts()).toHaveLength(2);
  });

  const lastPhoto = () => mocks.draw.mock.calls.at(-1)![0].photo;
  const photoButton = (label: string) =>
    dialog().querySelector<HTMLButtonElement>(
      `button[aria-label^="${label}"]`,
    )!;
  const pressed = () =>
    [
      ...dialog().querySelectorAll<HTMLButtonElement>(
        '[role="group"][aria-labelledby] button[aria-pressed="true"]',
      ),
    ].map((b) => b.getAttribute('aria-label') ?? b.textContent);

  async function upload(file: File) {
    const input = dialog().querySelector<HTMLInputElement>('[type="file"]')!;
    Object.defineProperty(input, 'files', {
      value: [file],
      configurable: true,
    });
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await settle();
  }

  it('selects the first photo, and draws without one on request (#863)', async () => {
    await open();
    expect(pressed()).toEqual(['Photo 1: Clay']);
    await press('No photo');
    expect(pressed()).toEqual(['No photo']);
    expect(lastPhoto()).toBeNull();
    await press('Share image');
    expect(track).toHaveBeenCalledWith(
      'schedule_image_shared',
      expect.objectContaining({ photo: 'none' }),
    );
  });

  it('starts on "No photo" when the Studio has only preset photos (#863)', async () => {
    mocks.fetch.mockResolvedValue({
      ...data,
      listings: data.listings.map((listing) => ({
        ...listing,
        images: [{ url: '/images/activities/pottery-1.webp', alt: 'Pot' }],
      })),
    });
    await open();
    expect(pressed()).toEqual(['No photo']);
    expect(lastPhoto()).toBeNull();
  });

  it('uses an uploaded photo, and frees it when the screen closes (#863)', async () => {
    await open();
    await upload(new File(['x'], 'my-secret-name.jpg', { type: 'image/jpeg' }));
    expect(pressed()).toEqual(['Your uploaded photo']);
    const url = lastPhoto();
    expect(url).toMatch(/^blob:/);
    await press('Calendar');
    expect(lastPhoto()).toBe(url);
    await press('Share image');
    expect(track).toHaveBeenCalledWith('schedule_image_shared', {
      design: 'calendar',
      photo: 'upload',
      look: 'goooodstuff',
      images: 2,
      result: 'shared',
    });
    await act(async () => root.render(null));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(url);
  });

  it('keeps the chosen photo when the dates change (#863)', async () => {
    await open();
    setDate(inputs()[1], '2027-01-01');
    expect(pressed()).toEqual(['Photo 1: Clay']);
    setDate(inputs()[1], '2027-01-20');
    await settle();
    expect(lastPhoto()).toBe('https://x.test/w.jpg');
  });

  it('says when the photo fails, and can try again or go without (#863)', async () => {
    mocks.draw.mockImplementation((input: { design: string; photo: unknown }) =>
      input.photo ? Promise.reject(new mocks.PhotoError()) : drawn(input),
    );
    await mount();
    await press('Make an image');
    await vi.waitFor(() =>
      expect(dialog().querySelector('[role="alert"]')?.textContent).toContain(
        'Could not load this photo.',
      ),
    );
    expect(captureException).not.toHaveBeenCalled();
    expect(button('Share image').disabled).toBe(true);
    const tries = mocks.draw.mock.calls.length;
    await press('Try again');
    expect(mocks.draw).toHaveBeenCalledTimes(tries + 1);
    await press('No photo');
    expect(alts()).toHaveLength(2);
  });

  it('never shows the images of an earlier photo (#863)', async () => {
    await open();
    let finish: (images: unknown) => void;
    mocks.draw.mockImplementationOnce(
      () => new Promise((resolve) => (finish = resolve)),
    );
    await press('No photo');
    expect(alts()).toEqual([]);
    await act(async () => photoButton('Photo 1').click());
    await settle();
    await act(async () => finish!([{ blob: new Blob(['old']), alt: 'old' }]));
    expect(alts()).toEqual(['list image 1', 'list image 2']);
  });

  // ---- #864

  const lastInput = () =>
    mocks.draw.mock.calls.at(-1)![0] as {
      design: string;
      style: ScheduleStyle;
      title: string;
      photo: string | null;
      days: { sessions: { title: string }[] }[];
    };
  const clay: ScheduleStyle = {
    ...DEFAULT_STYLE,
    ...LOOKS.clay,
    design: 'calendar',
  };

  async function customize() {
    await press('Customize');
    await vi.waitFor(() => expect(button('Save my style')).toBeTruthy());
  }
  const drawnWith = (check: () => void) => vi.waitFor(check);
  function type(input: HTMLInputElement, value: string) {
    setDate(input, value);
  }
  const field = (label: string) =>
    [...dialog().querySelectorAll('label')]
      .find((l) => l.textContent?.startsWith(label))!
      .querySelector('input')!;
  const toggle = (label: string) =>
    [...dialog().querySelectorAll<HTMLButtonElement>('[role="switch"]')].find(
      (b) => b.textContent === label,
    )!;
  const escape = () =>
    act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });

  it('uses the saved style of the Studio', async () => {
    mocks.fetchStyle.mockResolvedValue({ ...clay, noPhoto: true });
    await open();
    expect(mocks.fetchStyle).toHaveBeenCalledWith('host-1', 'studio-1');
    expect(mocks.draw).toHaveBeenCalledTimes(1);
    expect(lastInput()).toMatchObject({
      design: 'calendar',
      photo: null,
      style: { titleFont: 'elegant' },
    });
    await press('Share image');
    expect(track).toHaveBeenCalledWith('schedule_image_shared', {
      design: 'calendar',
      photo: 'none',
      look: 'clay',
      images: 2,
      result: 'shared',
    });
  });

  it('saves a look, but not the title and the hidden Listings', async () => {
    await open();
    await customize();
    expect(document.activeElement?.textContent).toBe('Customize');
    await press('Clay');
    await press('Text');
    type(field('Title'), 'Clay days');
    type(field('Short note'), 'Firing included ');
    await drawnWith(() =>
      expect(lastInput()).toMatchObject({
        title: 'Clay days',
        style: { colors: LOOKS.clay.colors, note: 'Firing included ' },
      }),
    );
    await press('Save my style');
    expect(mocks.saveStyle).toHaveBeenCalledWith('host-1', 'studio-1', {
      ...DEFAULT_STYLE,
      ...LOOKS.clay,
      note: 'Firing included',
    });
    expect(dialog().textContent).toContain('Schedule image');
    await vi.waitFor(() => expect(button('Share image').disabled).toBe(false));
    expect(lastInput().title).toBe('Clay days');
  });

  it('asks before it drops changes, and puts everything back', async () => {
    await open();
    await customize();
    await press('Night');
    await press('Photo');
    await press('No photo');
    await escape();
    expect(onClose).not.toHaveBeenCalled();
    expect(dialog().textContent).toContain('Drop your changes?');
    expect(document.activeElement?.textContent).toBe('Keep editing');
    await press('Keep editing');
    expect(dialog().textContent).not.toContain('Drop your changes?');
    await press('Cancel');
    await press('Drop changes');
    await vi.waitFor(() => expect(button('Share image').disabled).toBe(false));
    expect(lastInput()).toMatchObject({
      photo: 'https://x.test/w.jpg',
      style: DEFAULT_STYLE,
    });
    expect(mocks.saveStyle).not.toHaveBeenCalled();
  });

  it('cancels at once when nothing changed', async () => {
    await open();
    await customize();
    await press('Cancel');
    expect(dialog().textContent).toContain('Schedule image');
    expect(onClose).not.toHaveBeenCalled();
    await escape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('puts the Goooodstuff look back with Reset, and does not save it', async () => {
    mocks.fetchStyle.mockResolvedValue(clay);
    await open();
    await customize();
    await press('Reset');
    await drawnWith(() => expect(lastInput().style).toEqual(DEFAULT_STYLE));
    expect(mocks.saveStyle).not.toHaveBeenCalled();
  });

  it('keeps every choice when the save fails', async () => {
    mocks.saveStyle.mockRejectedValueOnce(new Error('offline'));
    await open();
    await customize();
    await press('Sunny');
    await press('Save my style');
    expect(dialog().querySelector('[role="alert"]')?.textContent).toContain(
      'Could not save your style.',
    );
    expect(button('Sunny').getAttribute('aria-pressed')).toBe('true');
    await press('Save my style');
    expect(mocks.saveStyle).toHaveBeenCalledTimes(2);
    expect(dialog().textContent).toContain('Schedule image');
  });

  it('cannot save over a style that did not load', async () => {
    mocks.fetchStyle.mockRejectedValueOnce(new Error('offline'));
    await open();
    expect(dialog().textContent).toContain('Could not load your saved style.');
    expect(lastInput().style).toEqual(DEFAULT_STYLE);
    await customize();
    await press('Night');
    expect(button('Save my style').disabled).toBe(true);
    await press('Cancel');
    await press('Drop changes');
    mocks.fetchStyle.mockResolvedValue({ ...clay, noPhoto: true });
    await press('Try again');
    await drawnWith(() =>
      expect(lastInput()).toMatchObject({
        design: 'calendar',
        photo: null,
        style: { titleFont: 'elegant' },
      }),
    );
    await customize();
    expect(button('Save my style').disabled).toBe(false);
  });

  it('hides a Listing, and turns sharing off when nothing is left', async () => {
    await open();
    await customize();
    await press('Schedule');
    await act(async () => toggle('Wheel Throwing').click());
    await vi.waitFor(() =>
      expect(dialog().textContent).toContain('Nothing to show.'),
    );
    await press('Save my style');
    expect(dialog().textContent).toContain('hides every Session');
    expect(button('Share image').disabled).toBe(true);
  });

  it('warns about text that is hard to read, and fixes it', async () => {
    await open();
    await customize();
    await press('Colors');
    expect(dialog().textContent).not.toContain('hard to read');
    await act(async () =>
      dialog()
        .querySelector<HTMLButtonElement>('[aria-label="Text: White"]')!
        .click(),
    );
    expect(dialog().textContent).toContain('This text is hard to read.');
    expect(button('Save my style').disabled).toBe(false);
    await press('Fix it');
    expect(dialog().textContent).not.toContain('hard to read');
  });

  it('shows only the settings that a calendar uses', async () => {
    mocks.fetchStyle.mockResolvedValue(clay);
    await open();
    await customize();
    await press('Schedule');
    const text = dialog().textContent!;
    expect(text).toContain('Full Sessions');
    for (const label of ['Workshop names', 'Prices', 'Dates in the list']) {
      expect(text).not.toContain(label);
    }
    await press('Photo');
    expect(dialog().querySelector('[aria-label="Photo position"]')).toBeNull();
    expect(dialog().textContent).toContain('Fade the photo');
  });

  it('has the editor in Thai', async () => {
    await changeAppLanguage('th');
    await mount();
    await press('สร้างรูปภาพ');
    await vi.waitFor(() => expect(alts()).toHaveLength(2));
    await press('ปรับแต่ง');
    await vi.waitFor(() =>
      expect(dialog().textContent).toContain('บันทึกสไตล์ของฉัน'),
    );
  });
});
