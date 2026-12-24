// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { scrollWithin } from '../../src/utils/scrollWithin';

function setup(scrollTop: number, targetTop: number, targetHeight: number) {
  const area = document.createElement('div');
  const target = document.createElement('div');
  area.getBoundingClientRect = () => ({ top: 100 }) as DOMRect;
  target.getBoundingClientRect = () =>
    ({ top: targetTop, height: targetHeight }) as DOMRect;
  Object.defineProperty(area, 'clientHeight', { value: 600 });
  area.scrollTop = scrollTop;
  area.scrollTo = vi.fn();
  target.scrollIntoView = vi.fn();
  return { area, target };
}

describe('scrollWithin', () => {
  it.each([
    ['start', 550],
    ['center', 300],
    ['end', 50],
  ] as const)('puts the target at the %s of the area', (block, top) => {
    const { area, target } = setup(50, 600, 100);
    scrollWithin(area, target, block);
    expect(area.scrollTo).toHaveBeenCalledWith({ top, behavior: 'smooth' });
    // scrollIntoView would scroll the app shell too
    expect(target.scrollIntoView).not.toHaveBeenCalled();
  });

  it('does nothing without a target', () => {
    const { area } = setup(0, 0, 0);
    scrollWithin(area, null, 'start');
    expect(area.scrollTo).not.toHaveBeenCalled();
  });
});
