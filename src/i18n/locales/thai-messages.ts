// The Thai text of the shell, loaded only to show Thai; the file name is the chunk name.
import type { EnglishMessages } from './en';
import type { SameKeys } from './shape';
import common from './th/common';
import menu from './th/menu';

export const th: SameKeys<Pick<EnglishMessages, 'common' | 'menu'>> = {
  common,
  menu,
};
