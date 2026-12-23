import type en from '../en/profile';
import type { SameKeys } from '../shape';

const profile: SameKeys<typeof en> = {
  loading: 'กำลังโหลดโปรไฟล์ของคุณ…',
  loadFailed: 'โหลดโปรไฟล์ของคุณไม่สำเร็จ',
  signOutButton: 'ออกจากระบบ',
  signingOut: 'กำลังออกจากระบบ…',
  version: 'เวอร์ชัน',
  language: {
    title: 'ภาษา',
    saveFailed: 'บันทึกภาษาไม่สำเร็จ เปลี่ยนเฉพาะในเครื่องนี้',
    loadFailed: 'เปลี่ยนภาษาไม่สำเร็จ กรุณาลองอีกครั้ง',
  },
  hero: {
    signedOutName: 'ผู้เยี่ยมชม',
    roleGuest: 'ผู้เยี่ยมชม',
    roleHost: 'โฮสต์',
    roleExplorer: 'นักสำรวจ',
    browsingAsGuest: 'คุณกำลังดูโดยยังไม่ได้เข้าสู่ระบบ',
    taglineStudio: '{{studio}} · โฮสต์ในกรุงเทพฯ',
    taglineHost: 'กรุงเทพฯ · โฮสต์',
    taglineExplorer: 'กรุงเทพฯ · นักสำรวจช่างสงสัย',
    upcoming: 'กำลังจะถึง',
    saved: 'บันทึกไว้',
    completed: 'เสร็จสิ้น',
  },
  verification: {
    approved: 'สตูดิโอผ่านการตรวจสอบ',
    rejected: 'สตูดิโอไม่ผ่านการตรวจสอบ',
    unverified: 'สตูดิโอยังไม่ได้ตรวจสอบ',
    pending: 'สตูดิโอรอตรวจสอบ',
  },
  contact: {
    sectionLabel: 'ข้อมูลติดต่อ',
    title: 'ข้อมูลติดต่อและชื่อที่แสดง',
    hint: 'แชร์ให้โฮสต์เมื่อคุณจอง',
    signInTitle: 'เข้าสู่ระบบเพื่อซิงค์โปรไฟล์',
    signInBody: 'บันทึกเบอร์โทร / LINE ID และความสนใจของคุณไว้ใช้ได้ทุกเครื่อง',
    name: 'ชื่อที่แสดง',
    namePlaceholder: 'ชื่อของคุณ',
    contact: 'เบอร์โทรศัพท์หรือ LINE ID',
    contactPlaceholder: '081-234-5678 หรือ @yourlineid',
    saved: 'บันทึกแล้ว',
    save: 'บันทึกข้อมูลติดต่อ',
    savedToast: 'บันทึกข้อมูลโปรไฟล์แล้ว',
  },
  interests: {
    title: 'ความสนใจของคุณ',
    hint: 'แตะเพื่อปรับให้ตรงใจ',
    remove: 'แตะเพื่อลบ',
    added: 'เพิ่ม {{name}} ในความสนใจแล้ว',
    removed: 'ลบ {{name}} ออกจากความสนใจแล้ว',
  },
  areas: {
    title: 'ย่านโปรด',
    hint: 'ช่วยแนะนำกิจกรรมสำหรับคุณ',
    added: 'เพิ่ม {{name}} ในย่านโปรดแล้ว',
    removed: 'ลบ {{name}} ออกจากย่านโปรดแล้ว',
  },
  saved: {
    title: 'กิจกรรมที่บันทึกไว้',
    count: 'บันทึกไว้ {{count}} กิจกรรม',
    emptyTitle: 'ยังไม่มีกิจกรรมที่บันทึกไว้',
    emptyBody: 'แตะรูปหัวใจที่กิจกรรมไหนก็ได้ เก็บไว้ดูสำหรับวันหยุด',
    explore: 'ไปสำรวจกิจกรรม',
    perPerson: '/ คน',
    remove: 'ลบ {{title}} ออกจากกิจกรรมที่บันทึกไว้',
    removedToast: 'ลบออกจากกิจกรรมที่บันทึกไว้แล้ว',
  },
  notifications: {
    title: 'การแจ้งเตือน',
    needsInstall:
      'สำหรับ iPhone ให้เพิ่ม Goooodstuff ไปยังหน้าจอโฮมก่อน แล้วคุณจะเปิดการแจ้งเตือนได้',
    blocked: 'การแจ้งเตือนของแอปนี้ถูกบล็อกอยู่',
    description: 'รับข้อความในเครื่องนี้เมื่อการจองมีการเปลี่ยนแปลง',
    toggle: 'การแจ้งเตือนในเครื่องนี้',
    blockedHelp:
      'หากต้องการอนุญาต ให้เปิดการตั้งค่าโทรศัพท์ เลือกแอปหรือเบราว์เซอร์นี้ แล้วเปิดการแจ้งเตือน จากนั้นกลับมาที่หน้านี้',
    showMeHow: 'ดูวิธีทำ',
    turnOffFailed: 'ปิดการแจ้งเตือนไม่สำเร็จ กรุณาลองอีกครั้ง',
    turnOnFailed: 'เปิดการแจ้งเตือนไม่สำเร็จ กรุณาลองอีกครั้ง',
  },
  analytics: {
    title: 'การวิเคราะห์การใช้งาน',
    description: 'นับการใช้งานแบบไม่ระบุตัวตน ไม่มีชื่อ ข้อมูลติดต่อ หรือข้อมูลการชำระเงิน',
    toggle: 'แชร์ข้อมูลการใช้งานแบบไม่ระบุตัวตน',
  },
};

export default profile;
