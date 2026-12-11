import type { Plugin } from 'vite';

export function getPreconnectOrigin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const { protocol, origin } = new URL(url);
    return protocol === 'https:' || protocol === 'http:' ? origin : null;
  } catch {
    return null;
  }
}

export function supabasePreconnect(supabaseUrl: string | undefined): Plugin {
  const origin = getPreconnectOrigin(supabaseUrl);
  return {
    name: 'supabase-preconnect',
    transformIndexHtml() {
      if (!origin) return;
      return [
        {
          tag: 'link',
          attrs: { rel: 'preconnect', href: origin, crossorigin: '' },
          injectTo: 'head-prepend',
        },
      ];
    },
  };
}
