import type en from '../en/common';
import type { SameKeys } from '../shape';

const common: SameKeys<typeof en> = {
  openMenu: 'เปิดเมนู',
  myProfile: 'โปรไฟล์ของฉัน',
  signIn: 'เข้าสู่ระบบ',
  signInOrCreate: 'เข้าสู่ระบบ / สร้างบัญชี',
  signingOut: 'กำลังออกจากระบบ…',
  signedOut: 'ออกจากระบบแล้ว',
  retry: 'ลองอีกครั้ง',
  syncFailed: 'ซิงค์โปรไฟล์ไม่สำเร็จ กรุณาลองอีกครั้ง',
  category: {
    Craft: 'งานฝีมือ',
    Food: 'อาหาร',
    Culture: 'วัฒนธรรม',
    Wellness: 'สุขภาพและการผ่อนคลาย',
    Outdoor: 'กลางแจ้ง',
    Social: 'พบปะสังสรรค์',
    Other: 'อื่น ๆ',
  },
};

export default common;
