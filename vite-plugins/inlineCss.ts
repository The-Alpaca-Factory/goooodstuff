import type { Plugin } from 'vite';

// The CSS is small, so inlining it removes the render-blocking stylesheet request on the first load
export function inlineCss(): Plugin {
  return {
    name: 'inline-css',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return html;
        return html.replace(
          /<link rel="stylesheet"[^>]*href="([^"]+\.css)"[^>]*>/g,
          (tag, href: string) => {
            const asset = Object.values(bundle).find(
              (chunk) =>
                chunk.type === 'asset' && href.endsWith(`/${chunk.fileName}`),
            );
            if (!asset || asset.type !== 'asset') return tag;
            // The file stays: a lazy chunk of a lazy page asks for it, and a 404 reloads the app
            const css = String(asset.source).replace(/<\/style/gi, '<\\/style');
            return `<style>${css}</style>`;
          },
        );
      },
    },
  };
}
