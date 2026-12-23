import type en from '../en/push';
import type { SameKeys } from '../shape';

const push: SameKeys<typeof en> = {
  turnOn: 'เปิดการแจ้งเตือน',
  failed: 'เปิดการแจ้งเตือนไม่สำเร็จ ลองอีกครั้งจากโปรไฟล์ของคุณ',
  closeInvite: 'ปิดคำชวนเปิดการแจ้งเตือน',
};

export default push;
