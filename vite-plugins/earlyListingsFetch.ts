import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import {
  PUBLIC_LISTINGS_VIEW,
  buildDiscoverListingsParams,
} from '../shared/services/listingCardQuery';

export function buildEarlyListingsScript(
  supabaseUrl: string | undefined,
  anonKey: string | undefined,
  base = '/',
): string | null {
  const url = supabaseUrl?.trim().replace(/\/+$/, '');
  const key = anonKey?.trim();
  if (!url || !key) return null;
  const query = buildDiscoverListingsParams(new Date(0));
  // A query-param key keeps this a simple CORS request, so the browser skips the OPTIONS preflight
  query.set('apikey', key);
  const params = query
    .toString()
    .replace(/sessions\.starts_at=gte\.[^&]*/, 'sessions.starts_at=gte.');
  const endpoint = JSON.stringify(
    `${url}/rest/v1/${PUBLIC_LISTINGS_VIEW}?${params}`,
  );
  const discoverPath = JSON.stringify(`${base.replace(/\/+$/, '')}/discover`);
  // Other routes never read these rows, and the request would compete with their own chunks
  return `if(location.pathname.replace(/[/]+$/,'')===${discoverPath}){window.__earlyListings=fetch(${endpoint}.replace('starts_at=gte.','starts_at=gte.'+encodeURIComponent(new Date().toISOString()))).then(function(r){if(!r.ok)throw new Error(r.status);return r.json()});window.__earlyListings.catch(function(){})}`;
}

export function scriptHashSource(script: string): string {
  return `'sha256-${createHash('sha256').update(script, 'utf8').digest('base64')}'`;
}

// Allows exactly one inline script by hash; every other line and directive stays as it was
export function addScriptHashToHeaders(
  headers: string,
  hashSource: string,
): string | null {
  if (headers.includes(hashSource)) return headers;
  const patched = headers.replace(
    /(Content-Security-Policy:[^\n]*?script-src)([^;\n]*)/,
    (_, head: string, sources: string) => `${head}${sources} ${hashSource}`,
  );
  return patched === headers ? null : patched;
}

// The charset meta must stay within the first 1024 bytes, so the script goes after it
export function insertAfterCharset(html: string, tag: string): string {
  const charset = /<meta\s+charset=[^>]*>/i.exec(html);
  if (!charset) return html.replace(/<head[^>]*>/i, (head) => `${head}${tag}`);
  const end = charset.index + charset[0].length;
  return `${html.slice(0, end)}${tag}${html.slice(end)}`;
}

// Starts the public Discover request from the HTML, before the JS bundle downloads (anon key is public)
export function earlyListingsFetch(
  supabaseUrl: string | undefined,
  anonKey: string | undefined,
): Plugin {
  let script: string | null = null;
  let outDir = 'dist';
  let root = process.cwd();
  return {
    name: 'early-listings-fetch',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
      root = config.root;
      script = buildEarlyListingsScript(supabaseUrl, anonKey, config.base);
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        if (!script) return;
        // The marker lets the Worker drop this script when it already puts the rows in the HTML
        return insertAfterCharset(
          html,
          `<script data-early-listings>${script}</script>`,
        );
      },
    },
    closeBundle() {
      if (!script) return;
      const file = resolve(root, outDir, '_headers');
      if (!existsSync(file)) {
        this.error(`${file} not found: cannot allow the early listings script`);
      }
      const patched = addScriptHashToHeaders(
        readFileSync(file, 'utf8'),
        scriptHashSource(script),
      );
      if (patched === null) {
        this.error(
          'script-src not found in _headers: early script would be blocked',
        );
      }
      writeFileSync(file, patched);
    },
  };
}
