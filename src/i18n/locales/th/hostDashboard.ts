import type hostDashboard from '../en/hostDashboard';
import type { SameKeys } from '../shape';

const th: SameKeys<typeof hostDashboard> = {
  card: {
    draft: 'ฉบับร่าง',
    published: 'เผยแพร่แล้ว',
    pendingSlips_one: 'รอตรวจสอบสลิป {{count}} รายการ',
    pendingSlips_other: 'รอตรวจสอบสลิป {{count}} รายการ',
    overdue: 'เกินกำหนด (>12 ชม.)',
    booked_one: 'จองแล้ว {{count}} คน',
    booked_other: 'จองแล้ว {{count}} คน',
    checkedIn: 'เช็กอินแล้ว {{count}} คน',
    guestList: 'รายชื่อผู้เข้าร่วม',
    edit: 'แก้ไข',
    publish: 'เผยแพร่',
    publishNamed: 'เผยแพร่ {{title}}',
    viewListing: 'ดูกิจกรรม',
    duplicate: 'ทำสำเนา',
    duplicating: 'กำลังทำสำเนา…',
    duplicateNamed: 'ทำสำเนา {{title}}',
    delete: 'ลบ',
    deleteNamed: 'ลบ {{title}}',
    policyReschedule: 'เลื่อนรอบได้ ≥48 ชม.',
    policyNonRefundable: 'ยกเลิก/คืนเงินไม่ได้',
    policyFree24: 'ยกเลิกฟรีก่อนเริ่ม >24 ชม.',
    promptPay: 'QR พร้อมเพย์',
    shareScheduleNamed: 'แชร์ตารางรอบของ {{title}}',
  },
  delete: {
    dialog: 'ยืนยันการลบกิจกรรม',
    title: 'ลบกิจกรรมนี้ใช่ไหม',
    removedStudio:
      '<b>{{title}}</b> ย่าน {{neighborhood}} ({{price}}) จะถูกลบออกจากโฮสต์สตูดิโออย่างถาวร',
    removedDiscover:
      '<b>{{title}}</b> ย่าน {{neighborhood}} ({{price}}) จะถูกลบออกจากโฮสต์สตูดิโอและหน้าสำรวจอย่างถาวร',
    blockedTitle: 'ยังลบกิจกรรมนี้ไม่ได้',
    blockedPending_one: 'มีการจองรอตรวจสอบ {{count}} รายการ กรุณาอนุมัติหรือปฏิเสธก่อน',
    blockedPending_other:
      'มีการจองรอตรวจสอบ {{count}} รายการ กรุณาอนุมัติหรือปฏิเสธก่อน',
    blockedRefund_one:
      'มียอดรอคืนเงิน {{count}} รายการ กรุณาโอนคืนและบันทึกว่าคืนเงินแล้วก่อน',
    blockedRefund_other:
      'มียอดรอคืนเงิน {{count}} รายการ กรุณาโอนคืนและบันทึกว่าคืนเงินแล้วก่อน',
    blockedUpcoming_one: 'มีการจองที่ยืนยันแล้ว {{count}} รายการในรอบที่ยังไม่จบ',
    blockedUpcoming_other: 'มีการจองที่ยืนยันแล้ว {{count}} รายการในรอบที่ยังไม่จบ',
    undoneDraft: 'ย้อนกลับไม่ได้ ฉบับร่างและข้อมูลที่บันทึกไว้จะถูกลบอย่างถาวร',
    undonePublished:
      'ย้อนกลับไม่ได้ กิจกรรมที่เผยแพร่แล้วและรอบทั้งหมดจะถูกลบ ผู้เข้าร่วมยังดูการจองและตั๋วที่ผ่านมาได้',
    confirm: 'ลบกิจกรรม',
    keep: 'เก็บกิจกรรมไว้',
  },
  linkCopied: 'คัดลอกลิงก์แล้ว',
  copyToShare: 'คัดลอกลิงก์นี้เพื่อแชร์:',
  completeStep: 'ทำขั้นตอนที่ {{step}} ให้ครบ',
  publishFailed: 'เผยแพร่กิจกรรมไม่สำเร็จ',
  publishedToDiscover: 'เผยแพร่กิจกรรมสู่หน้าสำรวจแล้ว',
  duplicateFailed: 'ทำสำเนากิจกรรมไม่สำเร็จ',
  deleted: 'ลบกิจกรรมแล้ว',
  deleteFailed: 'ลบกิจกรรมไม่สำเร็จ',
  tabs: {
    all: 'ทั้งหมด',
    published: 'เผยแพร่แล้ว',
    drafts: 'ฉบับร่าง',
  },
  openMenu: 'เปิดเมนู',
  title: 'โฮสต์สตูดิโอ',
  new: 'สร้าง',
  bangkok: 'กรุงเทพฯ',
  studioLine: '{{neighborhood}} · โปรไฟล์สตูดิโอ',
  setUpStudio: 'ตั้งค่าโปรไฟล์สตูดิโอ',
  pushTitle: 'รู้ทันทีเมื่อมีผู้เข้าร่วมจอง',
  pushText: 'รับข้อความบนมือถือเครื่องนี้เมื่อมีการจองใหม่ ปิดได้ทุกเมื่อในโปรไฟล์ของคุณ',
  loading: 'กำลังโหลดโฮสต์สตูดิโอ...',
  filterLabel: 'กรองกิจกรรมตามสถานะ',
  noPublished: 'ยังไม่มีกิจกรรมที่เผยแพร่',
  noDraft: 'ไม่มีฉบับร่าง',
  noPublishedBody: 'เผยแพร่ฉบับร่างหรือสร้างกิจกรรมใหม่เพื่อเปิดให้จอง',
  noDraftBody: 'กิจกรรมทั้งหมดของคุณเผยแพร่บนหน้าสำรวจแล้ว',
  showAll: 'ดูกิจกรรมทั้งหมด',
  loadFailed: 'โหลดกิจกรรมไม่สำเร็จ กรุณาลองอีกครั้ง',
};

export default th;
