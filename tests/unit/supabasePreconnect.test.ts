import { describe, expect, it } from 'vitest';
import {
  getPreconnectOrigin,
  supabasePreconnect,
} from '../../vite-plugins/supabasePreconnect';

describe('getPreconnectOrigin', () => {
  it('returns the origin without path or trailing slash', () => {
    expect(getPreconnectOrigin('https://abc.supabase.co/rest/v1/')).toBe(
      'https://abc.supabase.co',
    );
  });

  it('returns null when unset, empty or invalid', () => {
    expect(getPreconnectOrigin(undefined)).toBeNull();
    expect(getPreconnectOrigin('')).toBeNull();
    expect(getPreconnectOrigin('not a url')).toBeNull();
  });
});

describe('supabasePreconnect plugin', () => {
  const run = (url: string | undefined) => {
    const hook = supabasePreconnect(url).transformIndexHtml as () => unknown;
    return hook();
  };

  it('injects a crossorigin preconnect link', () => {
    expect(run('https://abc.supabase.co')).toEqual([
      {
        tag: 'link',
        attrs: {
          rel: 'preconnect',
          href: 'https://abc.supabase.co',
          crossorigin: '',
        },
        injectTo: 'head-prepend',
      },
    ]);
  });

  it('emits nothing in localStorage mode', () => {
    expect(run(undefined)).toBeUndefined();
  });
});
