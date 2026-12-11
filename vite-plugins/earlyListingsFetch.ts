import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { buildDiscoverListingsParams } from '../src/services/listingCardQuery';

export function buildEarlyListingsScript(
  supabaseUrl: string | undefined,
  anonKey: string | undefined,
): string | null {
  const url = supabaseUrl?.trim().replace(/\/+$/, '');
  const key = anonKey?.trim();
  if (!url || !key) return null;
  const params = buildDiscoverListingsParams(new Date(0))
    .toString()
    .replace(/sessions\.starts_at=gte\.[^&]*/, 'sessions.starts_at=gte.');
  const endpoint = JSON.stringify(`${url}/rest/v1/listings?${params}`);
  const jsKey = JSON.stringify(key);
  return `window.__earlyListings=fetch(${endpoint}.replace('starts_at=gte.','starts_at=gte.'+encodeURIComponent(new Date().toISOString())),{headers:{apikey:${jsKey},Authorization:'Bearer '+${jsKey}}}).then(function(r){if(!r.ok)throw new Error(r.status);return r.json()});window.__earlyListings.catch(function(){});`;
}

export function scriptHashSource(script: string): string {
  return `'sha256-${createHash('sha256').update(script, 'utf8').digest('base64')}'`;
}

// Allows exactly one inline script by hash; every other line and directive stays as it was
export function addScriptHashToHeaders(
  headers: string,
  hashSource: string,
): string {
  return headers.replace(
    /(Content-Security-Policy:[^\n]*?script-src)([^;\n]*)/,
    (_, head: string, sources: string) => `${head}${sources} ${hashSource}`,
  );
}

// Starts the public Discover request from the HTML, before the JS bundle downloads (anon key is public)
export function earlyListingsFetch(
  supabaseUrl: string | undefined,
  anonKey: string | undefined,
): Plugin {
  const script = buildEarlyListingsScript(supabaseUrl, anonKey);
  let outDir = 'dist';
  let root = process.cwd();
  return {
    name: 'early-listings-fetch',
    configResolved(config) {
      outDir = config.build.outDir;
      root = config.root;
    },
    transformIndexHtml() {
      if (!script) return;
      return [{ tag: 'script', children: script, injectTo: 'head-prepend' }];
    },
    closeBundle() {
      if (!script) return;
      const file = resolve(root, outDir, '_headers');
      if (!existsSync(file)) return;
      const patched = addScriptHashToHeaders(
        readFileSync(file, 'utf8'),
        scriptHashSource(script),
      );
      writeFileSync(file, patched);
    },
  };
}
