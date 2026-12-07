export type DiscoverView = 'map' | 'swipe';

export function parseDiscoverView(value: string | null): DiscoverView {
  return value === 'swipe' ? 'swipe' : 'map';
}

export function indexOfSlug(slugs: readonly string[], slug: string | null): number {
  if (!slug) return 0;
  const index = slugs.indexOf(slug);
  return index === -1 ? 0 : index;
}

export function slideIndexFromScroll(
  scrollTop: number,
  slideHeight: number,
  count: number
): number {
  if (count <= 0 || slideHeight <= 0) return 0;
  const index = Math.round(scrollTop / slideHeight);
  return Math.min(Math.max(index, 0), count - 1);
}

// The base path (/goooodstuff/) must be in the link or shared URLs miss the GitHub Pages site.
export function buildListingShareUrl(
  origin: string,
  baseUrl: string,
  slug: string
): string {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${origin}${base}listings/${encodeURIComponent(slug)}`;
}
