// Link preview tags for LINE, Facebook and Twitter. Any page can use this (#34).
export interface PagePreview {
  title: string;
  description: string;
  url: string;
  // Absolute: crawlers do not resolve a relative image
  image: string;
  imageWidth?: number;
  imageHeight?: number;
}

// Under /images/, which the service worker does not precache
const BRAND_IMAGE = {
  path: '/images/preview-default.png',
  width: 1200,
  height: 630,
};

const DESCRIPTION_MAX = 160;
// A bio has no length limit, and splitting a huge one into graphemes takes most of a second
const RAW_TEXT_MAX = 4000;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// One line of at most 160 characters, cut between words when a space is near the end
export function shortenText(value: string): string {
  const text = value.slice(0, RAW_TEXT_MAX).replace(/\s+/g, ' ').trim();
  // Graphemes, so a cut cannot split an emoji or a Thai vowel from its consonant
  const chars = Array.from(
    new Intl.Segmenter().segment(text),
    (s) => s.segment,
  );
  if (chars.length <= DESCRIPTION_MAX) return text;
  const cut = chars.slice(0, DESCRIPTION_MAX - 1).join('');
  const space = cut.lastIndexOf(' ');
  return `${(space > cut.length * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

// The cover photo when a crawler can open it (not a data: URL), else the brand image
export function previewImage(
  cover: string | null,
  origin: string,
): Pick<PagePreview, 'image' | 'imageWidth' | 'imageHeight'> {
  if (cover && !cover.startsWith('data:') && URL.canParse(cover, origin)) {
    return { image: new URL(cover, origin).href };
  }
  return {
    image: new URL(BRAND_IMAGE.path, origin).href,
    imageWidth: BRAND_IMAGE.width,
    imageHeight: BRAND_IMAGE.height,
  };
}

export function buildPreviewTags(preview: PagePreview): string {
  const title = escapeHtml(preview.title);
  const description = escapeHtml(preview.description);
  const { imageWidth, imageHeight } = preview;
  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Goooodstuff">`,
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:url" content="${escapeHtml(preview.url)}">`,
    `<meta property="og:image" content="${escapeHtml(preview.image)}">`,
    ...(imageWidth && imageHeight
      ? [
          `<meta property="og:image:width" content="${imageWidth}">`,
          `<meta property="og:image:height" content="${imageHeight}">`,
        ]
      : []),
    `<meta name="twitter:card" content="summary_large_image">`,
  ].join('');
}

// The tags take the place of the title, near the top of <head>: a crawler may not read past the inlined CSS.
export function withPreview(page: Response, preview: PagePreview): Response {
  const rewritten = new HTMLRewriter()
    .on('head > meta[name="description"]', {
      element(el) {
        el.remove();
      },
    })
    .on('head > title', {
      element(el) {
        el.replace(buildPreviewTags(preview), { html: true });
      },
    })
    .transform(page);
  const headers = new Headers(rewritten.headers);
  headers.delete('etag');
  return new Response(rewritten.body, { status: rewritten.status, headers });
}
