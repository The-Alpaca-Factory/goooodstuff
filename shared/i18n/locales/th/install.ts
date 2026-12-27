import type en from '../en/install';
import type { SameKeys } from '../shape';

const install: SameKeys<typeof en> = {
  label: 'ติดตั้งแอป',
  cardTitle: 'เก็บ Goooodstuff ไว้บนหน้าจอโฮม',
  cardBody: 'เปิดได้ในแตะเดียว ไม่มีแถบเบราว์เซอร์',
  closeInvite: 'ปิดคำชวนติดตั้ง',
  closeGuide: 'ปิดวิธีติดตั้ง',
  shareTitle: 'แตะปุ่มแชร์',
  shareSafari: 'แตะปุ่มแชร์ที่ด้านล่างของ Safari เป็นรูปสี่เหลี่ยมมีลูกศรชี้ขึ้น',
  shareOther: 'แตะปุ่มแชร์ในแถบที่อยู่หรือเมนูของเบราว์เซอร์ เป็นรูปสี่เหลี่ยมมีลูกศรชี้ขึ้น',
  addHomeTitle: 'แตะ “เพิ่มไปยังหน้าจอโฮม”',
  addHomeText: 'เลื่อนรายการลงแล้วแตะ “เพิ่มไปยังหน้าจอโฮม”',
  addTitle: 'แตะ “เพิ่ม”',
  addText: 'แตะ “เพิ่ม” ที่มุมขวาบน Goooodstuff จะอยู่บนหน้าจอโฮมของคุณ',
  guideTitle: 'เพิ่ม Goooodstuff ไปยังหน้าจอโฮม',
  notThereSafari: 'หาไม่เจอใช่ไหม ดูในเมนู ... หรือเปิดหน้านี้ใน Safari',
  notThere: 'หาไม่เจอใช่ไหม ดูในเมนู ...',
  inAppTitle: 'เปิดในเบราว์เซอร์เพื่อติดตั้ง',
  inAppBody:
    'เบราว์เซอร์นี้อยู่ในแอปอื่น จึงเพิ่ม Goooodstuff ไปยังหน้าจอโฮมไม่ได้ เปิดเมนูของหน้านี้แล้วเลือกเปิดใน Safari หรือ Chrome หรือคัดลอกลิงก์ไปวางในเบราว์เซอร์',
  copied: 'คัดลอกลิงก์แล้ว',
  copy: 'คัดลอกลิงก์',
};

export default install;
