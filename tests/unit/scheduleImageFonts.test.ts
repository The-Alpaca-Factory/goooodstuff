// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadScheduleFonts } from '../../src/utils/scheduleImageFonts';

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

    await expect(loadScheduleFonts()).rejects.toThrow('offline');
    expect(add).not.toHaveBeenCalled();
    failing = false;
    await loadScheduleFonts();
    expect(add).toHaveBeenCalledTimes(5);
    await loadScheduleFonts();
    expect(sources).toHaveLength(10);
    expect(sources).toContain(
      'url("/app/fonts/caveat-latin-700-normal.woff2")',
    );
  });
});
