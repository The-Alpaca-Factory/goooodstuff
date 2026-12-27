import type { Language } from '../shared/i18n/language';
import { BRAND_TITLE } from '../shared/utils/pageTitle';
import { previewImage, withPreview, type PagePreview } from './preview';

// The English text is the description in index.html
export const BRAND_DESCRIPTION: Record<Language, string> = {
  en: 'Find and book activities in Bangkok: classes, tours and experiences, with prices in THB.',
  th: 'ค้นหาและจองกิจกรรมในกรุงเทพฯ ทั้งคลาส ทัวร์ และประสบการณ์ต่าง ๆ ราคาเป็นเงินบาท',
};

// og:url stays the requested address: Facebook reads the page that og:url names in place of this one
export function brandPreview(url: string, language: Language): PagePreview {
  const { origin, pathname } = new URL(url);
  return {
    title: BRAND_TITLE,
    description: BRAND_DESCRIPTION[language],
    url: new URL(pathname, origin).href,
    ...previewImage(null, origin),
  };
}

export function withBrandPreview(
  page: Response,
  req: Request,
  language: Language,
): Response {
  if (!page.ok || !page.headers.get('content-type')?.includes('text/html')) {
    return page;
  }
  return withPreview(page, brandPreview(req.url, language));
}
