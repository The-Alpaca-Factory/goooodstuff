import type en from '../en/studioSchedule';
import type { SameKeys } from '../shape';

const studioSchedule: SameKeys<typeof en> = {
  back: 'กลับ',
  share: 'แชร์ตารางรอบนี้',
  linkCopied: 'คัดลอกลิงก์แล้ว',
  copyToShare: 'คัดลอกลิงก์นี้เพื่อแชร์:',
  loading: 'กำลังโหลดตารางรอบ…',
  empty: 'ยังไม่มีรอบที่กำลังจะถึง',
  showMore: 'ดูเพิ่มเติม',
  notFound: 'ไม่พบสตูดิโอ',
  backToDiscover: 'กลับไปหน้าสำรวจ',
};

export default studioSchedule;
