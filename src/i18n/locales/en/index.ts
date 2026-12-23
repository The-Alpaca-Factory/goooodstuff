// Types only: each file is imported where it is used, so a route's text stays in the route's chunk.
import type common from './common';
import type account from './account';
import type listing from './listing';
import type discover from './discover';
import type menu from './menu';
import type profile from './profile';

// One namespace per screen area: add it here.
export interface EnglishMessages {
  common: typeof common;
  account: typeof account;
  listing: typeof listing;
  discover: typeof discover;
  menu: typeof menu;
  profile: typeof profile;
}
