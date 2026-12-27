// Types only: each file is imported where it is used, so a route's text stays in the route's chunk.
import type admin from './admin';
import type booking from './booking';
import type common from './common';
import type push from './push';
import type install from './install';
import type feedback from './feedback';
import type notifications from './notifications';
import type account from './account';
import type listing from './listing';
import type discover from './discover';
import type host from './host';
import type hostErrors from './hostErrors';
import type hostDashboard from './hostDashboard';
import type hostListing from './hostListing';
import type hostGuests from './hostGuests';
import type hostStudio from './hostStudio';
import type menu from './menu';
import type profile from './profile';
import type review from './review';
import type scheduleStyle from './scheduleStyle';
import type studioSchedule from './studioSchedule';

// One namespace per screen area: add it here.
export interface EnglishMessages {
  admin: typeof admin;
  booking: typeof booking;
  common: typeof common;
  push: typeof push;
  install: typeof install;
  feedback: typeof feedback;
  notifications: typeof notifications;
  account: typeof account;
  listing: typeof listing;
  discover: typeof discover;
  menu: typeof menu;
  profile: typeof profile;
  host: typeof host;
  hostErrors: typeof hostErrors;
  hostDashboard: typeof hostDashboard;
  hostListing: typeof hostListing;
  hostGuests: typeof hostGuests;
  hostStudio: typeof hostStudio;
  review: typeof review;
  scheduleStyle: typeof scheduleStyle;
  studioSchedule: typeof studioSchedule;
}
