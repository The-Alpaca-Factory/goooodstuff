// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { BookingCalendar } from '../../src/components/booking/BookingCalendar';
import { changeAppLanguage } from '../../src/i18n/i18n';

it('renders a date picker again when the language changes', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  const text = () => container.textContent;
  await act(async () => {
    root.render(
      createElement(BookingCalendar, {
        sessionTimes: { '2026-12-23': ['14:00'] },
        selectedDate: '2026-12-23',
        onSelectDate: () => {},
      }),
    );
  });
  expect(text()).toContain('December 2026');
  expect(text()).toContain('THU');

  try {
    await act(async () => {
      await changeAppLanguage('th');
    });
    expect(text()).toContain('ธันวาคม 2569');
    expect(text()).toContain('พฤ.');
    expect(
      container.querySelector('[aria-label^="23 ธันวาคม 2569"]'),
    ).not.toBeNull();
  } finally {
    await act(async () => {
      root.unmount();
      await changeAppLanguage('en');
    });
    vi.unstubAllGlobals();
  }
});
