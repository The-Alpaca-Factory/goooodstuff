// Shared by the app and the Worker, so it must not touch window or document.
export const BRAND_TITLE = 'Goooodstuff — Go Out. Find Out.';

export function pageTitle(name: string | null | undefined): string {
  return name ? `${name} | Goooodstuff` : BRAND_TITLE;
}
