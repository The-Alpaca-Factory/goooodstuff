// @vitest-environment jsdom
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { DiscoverScreen } from '../../src/components/discover/DiscoverScreen';
import { ALL_CATEGORIES } from '../../shared/data/listings';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe('DiscoverScreen handlers', () => {
  it('calls each callback from its control', async () => {
    const h = {
      onOpenMenu: vi.fn(),
      onOpenFilters: vi.fn(),
      onSearchChange: vi.fn(),
      onToggleDate: vi.fn(),
      onToggleCategory: vi.fn(),
      onClearCategories: vi.fn(),
      onSortChange: vi.fn(),
      onResetFilters: vi.fn(),
      onRetry: vi.fn(),
    };
    const host = document.createElement('div');
    document.body.append(host);
    await act(async () => {
      createRoot(host).render(
        createElement(
          MemoryRouter,
          null,
          createElement(DiscoverScreen, {
            listings: [],
            listingCount: 0,
            listingsLoading: false,
            listingsError: null,
            search: 'abc',
            selectedDate: null,
            dateOpen: false,
            dateHeading: 'Any date',
            activeFilterCount: 0,
            categories: ALL_CATEGORIES,
            selectedCategories: [],
            categorySummary: 'All listings',
            showForYouContext: false,
            firstName: 'you',
            sortBy: 'top-rated',
            hasActiveFilters: true,
            ...h,
          }),
        ),
      );
    });
    const click = async (el: Element | null) => {
      await act(async () => {
        (el as HTMLElement).click();
      });
    };
    await click(host.querySelector('[aria-label="Open menu"]'));
    await click(host.querySelector('[aria-label="Open filters"]'));
    await click(host.querySelector('[aria-label="Choose a date"]'));
    await click(host.querySelector('[aria-label="Clear search"]'));
    await click(
      [...host.querySelectorAll('button')].find(
        (b) => b.textContent === 'All',
      ) ?? null,
    );
    await click(
      [...host.querySelectorAll('button')].find(
        (b) => b.textContent === 'Craft',
      ) ?? null,
    );
    await click(
      [...host.querySelectorAll('button')].find(
        (b) => b.textContent === 'Reset filters',
      ) ?? null,
    );
    expect(h.onOpenMenu).toHaveBeenCalledTimes(1);
    expect(h.onOpenFilters).toHaveBeenCalledTimes(1);
    expect(h.onToggleDate).toHaveBeenCalledTimes(1);
    expect(h.onSearchChange).toHaveBeenCalledWith('');
    expect(h.onClearCategories).toHaveBeenCalledTimes(1);
    expect(h.onToggleCategory).toHaveBeenCalledWith('Craft');
    expect(h.onResetFilters).toHaveBeenCalledTimes(1);
  });
});
