import type en from '../en/menu';
import type { SameKeys } from '../shape';

const menu: SameKeys<typeof en> = {
  navigation: 'เมนูนำทาง',
  closeNavigation: 'ปิดเมนูนำทาง',
  close: 'ปิดเมนู',
  mainNav: 'เมนูหลัก',
  discover: 'สำรวจ',
  myBookings: 'การจองของฉัน',
  notifications: 'การแจ้งเตือน',
  feedback: 'มีอะไรอยากบอกเราไหม',
  installApp: 'ติดตั้งแอป',
  forHosts: 'สำหรับโฮสต์',
  hostStudio: 'โฮสต์สตูดิโอ',
  platformAdmin: 'ผู้ดูแลระบบ',
  adminNav: 'ผู้ดูแลระบบ',
  adminVerification: 'การตรวจสอบโฮสต์',
  adminBadge: 'ผู้ดูแลระบบ',
  signOutAs: 'ออกจากระบบ ({{account}})',
  account: 'บัญชี',
  about: 'กิจกรรมท้องถิ่นคัดสรรในกรุงเทพฯ',
};

export default menu;
