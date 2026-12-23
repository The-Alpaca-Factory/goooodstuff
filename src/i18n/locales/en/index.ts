// Types only: each file is imported where it is used, so a route's text stays in the route's chunk.
import type admin from './admin';
import type booking from './booking';
import type common from './common';
import type menu from './menu';
import type profile from './profile';
import type review from './review';

// One namespace per screen area: add it here.
export interface EnglishMessages {
  admin: typeof admin;
  booking: typeof booking;
  common: typeof common;
  menu: typeof menu;
  profile: typeof profile;
  review: typeof review;
}
