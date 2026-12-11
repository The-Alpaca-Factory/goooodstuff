// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageErrorBoundary } from '../../src/components/PageErrorBoundary';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function Boom(): never {
  throw new Error('chunk failed');
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('PageErrorBoundary', () => {
  it('shows the fallback with both actions and clears on route change', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const host = document.createElement('div');
    document.body.append(host);
    const tree = createElement(
      MemoryRouter,
      { initialEntries: ['/broken'] },
      createElement(Link, { to: '/fine' }, 'nav'),
      createElement(
        PageErrorBoundary,
        null,
        createElement(
          Routes,
          null,
          createElement(Route, {
            path: '/broken',
            element: createElement(Boom),
          }),
          createElement(Route, {
            path: '/fine',
            element: createElement('p', null, 'fine page'),
          }),
        ),
      ),
    );
    await act(async () => {
      createRoot(host).render(tree);
    });

    expect(host.textContent).toContain(
      'Something went wrong loading this page',
    );
    const buttons = [...host.querySelectorAll('button')];
    expect(buttons.map((b) => b.textContent)).toEqual(['Reload']);
    const discover = [...host.querySelectorAll('a')].find(
      (a) => a.textContent === 'Go to Discover',
    );
    expect(discover?.getAttribute('href')).toBe('/discover');

    const nav = [...host.querySelectorAll('a')].find(
      (a) => a.textContent === 'nav',
    );
    await act(async () => {
      nav?.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
    });
    expect(host.textContent).toContain('fine page');
    expect(host.textContent).not.toContain('Something went wrong');
  });
});
