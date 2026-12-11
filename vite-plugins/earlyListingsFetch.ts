import type { Plugin } from 'vite';
import { buildDiscoverListingsParams } from '../src/services/listingCardQuery';

// Starts the public Discover request from the HTML, before the JS bundle downloads (anon key is public)
export function earlyListingsFetch(
  supabaseUrl: string | undefined,
  anonKey: string | undefined,
): Plugin {
  return {
    name: 'early-listings-fetch',
    transformIndexHtml() {
      const url = supabaseUrl?.trim().replace(/\/+$/, '');
      const key = anonKey?.trim();
      if (!url || !key) return;
      const params = buildDiscoverListingsParams(new Date(0))
        .toString()
        .replace(/sessions\.starts_at=gte\.[^&]*/, 'sessions.starts_at=gte.');
      const script = `window.__earlyListings=fetch(${JSON.stringify(
        `${url}/rest/v1/listings?${params}`,
      )}.replace('starts_at=gte.','starts_at=gte.'+encodeURIComponent(new Date().toISOString())),{headers:{apikey:${JSON.stringify(key)},Authorization:'Bearer '+${JSON.stringify(key)}}}).then(function(r){if(!r.ok)throw new Error(r.status);return r.json()});window.__earlyListings.catch(function(){});`;
      return [{ tag: 'script', children: script, injectTo: 'head-prepend' }];
    },
  };
}
