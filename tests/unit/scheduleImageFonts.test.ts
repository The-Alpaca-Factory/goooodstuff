// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readdirSync } from 'node:fs';
import {
  bodyFont,
  loadScheduleFonts,
} from '../../src/utils/scheduleImageFonts';
import { FONT_CHOICES } from '../../src/utils/scheduleStyle';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('the fonts of the schedule images (#848)', () => {
  it('asks again after a failure, under the base path, then keeps them', async () => {
    const sources: string[] = [];
    const add = vi.fn();
    let failing = true;
    vi.stubEnv('BASE_URL', '/app/');
    vi.stubGlobal(
      'FontFace',
      class {
        source: string;
        constructor(_family: string, source: string) {
          this.source = source;
          sources.push(source);
        }
        load() {
          return failing && this.source.includes('caveat')
            ? Promise.reject(new Error('offline'))
            : Promise.resolve(this);
        }
      },
    );
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { add },
    });

    const load = (text = 'January') =>
      loadScheduleFonts('classic', 'clean', text);
    await expect(load()).rejects.toThrow('offline');
    failing = false;
    await load();
    expect(add).toHaveBeenCalledTimes(5);
    await load();
    // Only the failed one is asked for again
    expect(sources).toHaveLength(6);
    expect(sources).toContain(
      'url("/app/fonts/caveat-latin-700-normal.woff2")',
    );

    // Thai files load only for Thai text, and other fonts only when chosen
    expect(sources.join()).not.toMatch(/thai|story/);
    await load('มกราคม');
    expect(sources.slice(6)).toEqual(
      [400, 600, 700].map(
        (weight) =>
          `url("/app/fonts/story/bai-jamjuree-thai-${weight}-normal.woff2")`,
      ),
    );
    await loadScheduleFonts('elegant', 'clean', 'January');
    expect(sources.slice(9)).toEqual([
      'url("/app/fonts/story/chonburi-latin-400-normal.woff2")',
    ]);
  });

  it('has a file and a license for every font', () => {
    const names = readdirSync('public/fonts/story');
    const families = new Set(
      names
        .filter((name) => name.endsWith('.woff2'))
        .map((name) => name.replace(/-(latin|thai)-.*/, '')),
    );
    expect(families.size).toBe(7);
    for (const family of families) {
      expect(names).toContain(`LICENSE-${family}.txt`);
    }
    for (const choice of FONT_CHOICES) {
      for (const weight of [400, 600, 700] as const) {
        const font = bodyFont(choice, weight, 35);
        expect(font.weight).toBeLessThanOrEqual(weight);
        expect(font.size).toBeGreaterThan(25);
      }
    }
  });
});
