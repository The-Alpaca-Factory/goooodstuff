import type en from '../en/feedback';
import type { SameKeys } from '../shape';

const feedback: SameKeys<typeof en> = {
  failed: 'ส่งไม่สำเร็จ กรุณาลองอีกครั้ง',
  rateLimited: 'ส่งข้อความบ่อยเกินไป ลองอีกครั้งในหนึ่งนาที',
  thanks: 'ขอบคุณ เราอ่านทุกข้อความ',
  close: 'ปิดแบบส่งความคิดเห็น',
  title: 'มีอะไรอยากบอกเราไหม',
  website: 'เว็บไซต์',
  checking: 'กำลังตรวจสอบว่าคุณไม่ใช่บอต…',
  privacy:
    'ข้อความของคุณจะส่งไปยังเครื่องมือรับความคิดเห็นของเรา เราไม่ขออีเมลและตอบกลับไม่ได้',
  sending: 'กำลังส่ง…',
  send: 'ส่ง',
};

export default feedback;
