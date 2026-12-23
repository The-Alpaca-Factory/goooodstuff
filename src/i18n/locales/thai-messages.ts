// Loaded only when the app shows Thai; the file name is the chunk name.
import type { en } from './en';
import type { SameKeys } from './shape';
import common from './th/common';
import menu from './th/menu';
import profile from './th/profile';

export const th: SameKeys<typeof en> = { common, menu, profile };
