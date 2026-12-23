import type en from '../en/common';
import type { SameKeys } from '../shape';

const common: SameKeys<typeof en> = {
  openMenu: 'เปิดเมนู',
  myProfile: 'โปรไฟล์ของฉัน',
  signIn: 'เข้าสู่ระบบ',
  signInOrCreate: 'เข้าสู่ระบบ / สร้างบัญชี',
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
  neighborhood: {
    Ari: 'อารีย์',
    'Phrom Phong': 'พร้อมพงษ์',
    Thonglor: 'ทองหล่อ',
    Sathorn: 'สาทร',
    'Talad Noi': 'ตลาดน้อย',
    'Bang Krachao': 'บางกะเจ้า',
    'Saphan Khwai': 'สะพานควาย',
    'Phra Nakhon': 'พระนคร',
  },
  welcome: {
    start: 'ค้นหาสิ่งดี ๆ',
    logIn: 'เข้าสู่ระบบ',
    continueAsGuest: 'ใช้งานต่อโดยไม่เข้าสู่ระบบ',
  },
  loading: 'กำลังโหลด...',
  justAMoment: 'รอสักครู่…',
  errors: {
    network: 'กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง',
    generic: 'เกิดข้อผิดพลาด กรุณาลองอีกครั้ง',
  },
  cancellationPolicy: {
    free_24h: 'ยกเลิกฟรีก่อนเริ่มมากกว่า 24 ชั่วโมง',
    reschedule_48h: 'ไม่คืนเงิน · ติดต่อโฮสต์เพื่อขอเลื่อนรอบล่วงหน้าอย่างน้อย 48 ชั่วโมง',
    non_refundable:
      'ไม่สามารถยกเลิกหรือขอคืนเงินได้ · หากต้องการยกเลิกหรือเลื่อนรอบ กรุณาติดต่อโฮสต์โดยตรงผ่านโซเชียลมีเดียหรือช่องทางติดต่อโฮสต์',
  },
  skillLevel: {
    'Beginner friendly': 'เหมาะสำหรับผู้เริ่มต้น',
    'All levels': 'ทุกระดับ',
    Intermediate: 'ระดับกลาง',
  },
  timeOfDay: {
    Morning: 'เช้า',
    Afternoon: 'บ่าย',
    Evening: 'เย็น',
  },
};

export default common;
