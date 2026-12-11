// @vitest-environment jsdom
import { Suspense, act, createElement, lazy, useEffect } from 'react';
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

describe('PageErrorBoundary navigation', () => {
  it('does not remount children on a normal navigation', async () => {
    let mounts = 0;
    function Page() {
      useEffect(() => {
        mounts += 1;
      }, []);
      return createElement('p', null, 'page');
    }
    const host = document.createElement('div');
    document.body.append(host);
    await act(async () => {
      createRoot(host).render(
        createElement(
          MemoryRouter,
          { initialEntries: ['/a'] },
          createElement(Link, { to: '/b' }, 'nav'),
          createElement(
            PageErrorBoundary,
            null,
            createElement(
              Routes,
              null,
              createElement(Route, {
                path: '/:id',
                element: createElement(Page),
              }),
            ),
          ),
        ),
      );
    });
    await act(async () => {
      host
        .querySelector('a')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
    });
    expect(mounts).toBe(1);
  });

  it('shows the fallback when a lazy chunk fails to load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Broken = lazy(() => Promise.reject(new Error('chunk')));
    const host = document.createElement('div');
    document.body.append(host);
    await act(async () => {
      createRoot(host).render(
        createElement(
          MemoryRouter,
          null,
          createElement(
            PageErrorBoundary,
            null,
            createElement(
              Suspense,
              { fallback: 'loading' },
              createElement(Broken),
            ),
          ),
        ),
      );
    });
    expect(host.textContent).toContain(
      'Something went wrong loading this page',
    );
  });
});
