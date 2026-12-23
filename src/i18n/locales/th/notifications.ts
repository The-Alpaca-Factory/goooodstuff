import type en from '../en/notifications';
import type { SameKeys } from '../shape';

const notifications: SameKeys<typeof en> = {
  markAllRead: 'ทำเครื่องหมายว่าอ่านทั้งหมด',
  loading: 'กำลังโหลดการแจ้งเตือน...',
  loadFailed: 'โหลดการแจ้งเตือนไม่สำเร็จ',
  emptyTitle: 'ยังไม่มีการแจ้งเตือน',
  emptyBody: 'การจองใหม่และความเคลื่อนไหวของสตูดิโอจะแสดงที่นี่',
  missing: 'ไม่มีรายการนี้แล้ว',
  markOneFailed: 'ทำเครื่องหมายว่าอ่านแล้วไม่สำเร็จ กรุณาลองอีกครั้ง',
  markAllFailed: 'ทำเครื่องหมายว่าอ่านทั้งหมดไม่สำเร็จ กรุณาลองอีกครั้ง',
  fallback: 'คุณมีการแจ้งเตือนใหม่',
  events: {
    slip_uploaded: 'มีสลิปโอนเงินใหม่รอตรวจสอบ',
    guest_cancelled: 'ผู้เข้าร่วมยกเลิกการจอง',
    host_approved: 'สตูดิโอของคุณผ่านการตรวจสอบ',
    host_rejected: 'สตูดิโอของคุณไม่ผ่านการตรวจสอบ',
    booking_approved: 'การจองของคุณได้รับการอนุมัติ',
    booking_rejected: 'การจองของคุณไม่ได้รับการอนุมัติ',
    session_cancelled: 'โฮสต์ยกเลิกรอบที่คุณจองไว้',
    booking_refunded: 'คุณได้รับการคืนเงินการจองแล้ว',
  },
};

export default notifications;
