import type en from '../en/menu';
import type { SameKeys } from '../shape';

const menu: SameKeys<typeof en> = {
  navigation: 'เมนูนำทาง',
  closeNavigation: 'ปิดเมนูนำทาง',
  close: 'ปิดเมนู',
  mainNav: 'เมนูหลัก',
  forExplorers: 'สำหรับผู้สำรวจ',
  discover: 'สำรวจ',
  myBookings: 'การจองของฉัน',
  feedback: 'มีอะไรอยากบอกเราไหม',
  installApp: 'ติดตั้งแอป',
  corporateEvents: 'ติดต่อเราสำหรับงานองค์กร',
  forHosts: 'สำหรับโฮสต์',
  studioDashboard: 'แดชบอร์ดสตูดิโอ',
  platformAdmin: 'ผู้ดูแลระบบ',
  adminNav: 'ผู้ดูแลระบบ',
  adminVerification: 'การตรวจสอบโฮสต์',
  adminBadge: 'ผู้ดูแลระบบ',
  logIn: 'เข้าสู่ระบบ',
  signUp: 'สมัครสมาชิก',
};

export default menu;
