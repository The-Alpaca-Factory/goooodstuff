// Every path src/App.tsx has a screen for; tests/unit/worker/appRoutes.test.ts fails when the two differ.
export const APP_ROUTES = [
  '/',
  '/onboarding',
  '/onboarding/explore',
  '/onboarding/host',
  '/login',
  '/discover',
  '/studios/:slug',
  '/listings/:slug',
  '/listings/:slug/book',
  '/listings/:slug/review',
  '/listings/:slug/pay',
  '/activity/:slug',
  '/activity/:slug/:sub',
  '/booking/:id/ticket',
  '/bookings',
  '/notifications',
  '/profile',
  '/profile/contact',
  '/profile/saved',
  '/host',
  '/host/studio',
  '/host/verify',
  '/host/new',
  '/host/import-next',
  '/host/:slug/edit',
  '/host/:slug/guests',
  '/admin',
];

// As the router matches: letter case and trailing slashes do not matter
const PATTERNS = APP_ROUTES.map(
  (route) =>
    new RegExp(
      `^${route.replace(/:\w+/g, '[^/]+').replace(/\/$/, '')}\\/*$`,
      'i',
    ),
);

export function isAppRoute(pathname: string): boolean {
  return PATTERNS.some((pattern) => pattern.test(pathname || '/'));
}
