# Goooodstuff

A local discovery and booking platform in Thailand connecting people who want to attend hands-on local gatherings with independent hosts who run them.

This is the ubiquitous language: use these words in conversation, issues, pull requests, code and UI. For how the terms fit together (aggregates, rules, lifecycles), read `docs/domain-model.md`.

## Language

### People & Identities

**User**:
A registered person with a single Goooodstuff login who can act as a **Guest**, a **Host**, or both.
_Avoid_: Account, Member

**Sign-in Method**:
A way a **User** proves who they are: email, Google, Facebook or LINE. One **User** can have several.
_Avoid_: linked account, LINE ID (that is a contact handle)

**App Language**:
The language a person uses the app in, Thai or English. It is the choice the person made on **My Profile**, else the first Thai or English language of the device, else English. Text that a **Host** or **Guest** wrote is not translated.
_Avoid_: Locale, Profile language, Display language

**Auth session**:
The signed-in state from Supabase Auth, restored from local storage on start-up and checked with the server. The app clears it when the server says the **User** or the Auth session is invalid.
_Avoid_: Session (that term means a scheduled occurrence of a **Listing**)

**Visitor**:
A person browsing **Discover** without signing in. A **Visitor** can see **Listings** but must become a **User** to book.
_Avoid_: Anonymous user, Guest (a **Guest** books)

**Guest**:
A **User** (or **Walk-in Guest**) who books and attends a **Listing**.
_Avoid_: Explorer, Participant, Customer, Attendee

**Walk-in Guest**:
A **Guest** added directly to a **Session**'s **Guest List** by a **Host** outside the online checkout flow.

**Gustav**:
The running cat of the Goooodstuff brand. He is on the loading screen at the root address for about 1 second, once per browser session, before **Discover** opens.
_Avoid_: Mascot (in issues and code), Welcome screen

**Installed App**:
The app opened from a home screen icon on a phone, with no browser bar. It opens on **Discover**, and its name, icon and shortcuts come from the web app manifest. A build outside production is named "Goooodstuff Dev".
_Avoid_: PWA (in UI copy), Native app

**Host**:
A **User** who has completed **Host Onboarding** to operate a **Studio** and publish **Listings**.
_Avoid_: Organizer, Teacher, Vendor

**Platform Admin**:
A Goooodstuff staff member who reviews **Host Verification** requests.
_Avoid_: Moderator, Superuser

**Studio**:
The brand or collective identity under which a **Host** publishes **Listings** and keeps default venue settings (default meeting point, arrival directions, and Google Maps link). One **Host** owns exactly one **Studio**.

**Host Studio**:
The area of the app where a **Host** manages their **Studio**, **Listings**, **Sessions** and **Guest Lists**.
_Avoid_: Host dashboard, CRM, Host portal

**Host Onboarding**:
The one-time sign-up step that turns a **User** into a **Host** and creates their **Studio** as **Unverified**.

**Host Verification**:
Optional one-time **Platform Admin** approval of a **Host** and **Studio**, required before publishing **Paid Listings**.
_Avoid_: KYC, Host approval (approval is for **Bookings**)

**Verification Status**:
The approval state of a **Studio** for **Host Verification**: **Unverified**, **Pending**, **Approved** or **Rejected**.

**Host Contact**:
Private contact details saved on a **Studio** and shared only with **Guests** who hold a non-rejected **Booking** (and with the **Studio** owner and **Platform Admins**).

### Discovery

**Discover**:
The public feed where **Visitors** and **Users** search, filter and sort **Published** **Listings**. In every sort option, **Listings** with a bookable **Session** come first, then sold-out ones, then those with no upcoming dates.
_Avoid_: Home, Explore, Feed

**Studio Schedule**:
The public page of one **Studio** that lists the upcoming **Sessions** of all its **Published** **Listings**.
_Avoid_: Timetable, Calendar, Studio page

**Schedule Image**:
A picture of the **Studio Schedule**, as a list or a calendar, that a **Host** makes in **Host Studio** to post on social media.
_Avoid_: Poster, Story, Flyer

**Schedule Image Style**:
The fonts, colors, layout and details that a **Host** chooses for the **Schedule Images** of their **Studio**. One is saved for each **Studio**.
_Avoid_: Theme, Template, Design

**Interests**:
The **Categories** a **Guest** picks during onboarding to personalize **Discover**.

**Favorite Neighborhood**:
A Bangkok area a **Guest** picks during onboarding to personalize **Discover**.
_Avoid_: Saved area, Location preference

**For You**:
The personalized sort option on **Discover**. Among **Listings** with the same availability, it puts first those that match the **User**'s **Interests** and **Favorite Neighborhoods**, and marks them with a "For you" badge.
_Avoid_: Recommended, Personalized feed

**Saved Listing**:
A **Listing** a **User** bookmarked to look at later.
_Avoid_: Favorite, Wishlist

### Offerings & Scheduling

**Listing**:
A reusable catalog entry for any host-led local gathering (hands-on classes, socials, walks, wellness sessions, or outdoor outings), defining its photos, **Categories**, free-text IG/FB caption (`about.intro`) with auto-derived `tagline` (≤ 140 chars), `highlights` chips, `takeHome`, kids age-range option (`youth_allowed`, `youth_note`), location (inheriting **Studio** default venue & Google Maps link with per-**Listing** override), pricing, **Package Options**, **Cancellation Policy**, and per-**Listing** **Static PromptPay QR**. User-facing brand copy may still say "workshop" for marketing voice, while the domain model and code always use **Listing**.
_Avoid_: Activity, Experience, Workshop (in domain/code)

**Listing Video**:
An optional public TikTok video, TikTok photo post or Instagram Reel that a **Host** embeds on a **Listing**. It is stored as the platform and the post ID, never the link, and it loads only when a **Guest** taps play.
_Avoid_: Reel (for both platforms), clip, promo video

**Category**:
The kind of gathering a **Listing** is: Craft, Food, Culture, Wellness, Outdoor, Social, Kids or Other. Kids means the gathering is made for children, and the **Host** picks it; a **Listing** that only accepts children is not Kids. A **Listing** supports multi-select **Categories** (`categories`) and optional custom specialties (`custom_categories`), keeping the primary `category` and `custom_category_label` synced to the first selection.
_Avoid_: Type, Tag

**Free Listing**:
A **Listing** priced at ฿0 with no paid **Package Options**. Any **Studio** can publish one, verified or not. New **Listings** default to ฿0, and unapproved **Studios** have the price locked at ฿0 in the UI (#195; DB trigger tracked in #327).

**Paid Listing**:
A **Listing** priced above ฿0 or offering any paid **Package Option**. Only an **Approved** **Studio** with a per-**Listing** **Static PromptPay QR** can publish one.

**Package Option**:
A named pricing option on a **Listing** with a fixed price and number of **Seats** per unit (such as a group pass or materials bundle).

**Published**:
A **Listing** visible on **Discover** and open for **Bookings**. The lifecycle is one-way (**Draft** → **Published**): once **Published**, a **Listing** cannot revert to **Draft**.
_Avoid_: Live, Active

**Draft**:
An unpublished **Listing** hidden from **Discover** and closed to new **Bookings**. New **Listings** and **Listings** created via 1-tap Duplicate start as **Draft** (with 0 **Sessions**). For backward compatibility, the database retains `'paused'` as the stored status value.
_Avoid_: Paused (in UI/domain terminology), Archived, Inactive

**Deleted Listing**:
A **Listing** a **Host** deleted while it had **Bookings**. It is gone from **Discover**, **Host Studio** and its public page, and nobody can book, edit or publish it again. Its **Guests** still see their **Bookings** and **Tickets**. A **Listing** with no **Bookings** is removed completely.
_Avoid_: Archived, Hidden Listing

**Session**:
A specific scheduled occurrence (date, start time, duration, and **Capacity**) of a **Listing** that **Guests** book into. A **Session** is **Open**, **Full** or **Cancelled**. It is **Full** because it is sold out (no **Seats** left; it reopens when **Seats** are released or **Capacity** is raised) or because the **Host** marked it Full (it stays **Full** until the **Host** reopens it). **Guests** see "Sold out" for both. A **Session** also becomes **Cancelled** when the **Host** removes its date and it has only ended **Bookings**.
_Avoid_: Slot, Time slot, Instance

**Capacity**:
The most **Seats** a **Session** can hold. A **Booking** can take up to the **Seats** left in its **Session**; the **Listing**'s max group size does not limit a **Booking**.
_Avoid_: Max group size (that is the **Listing** default), Spots

**Seat**:
One place for one person in a **Session**. A **Seat** is either an **Adult Seat** or a **Youth Seat**.
_Avoid_: Spot, Ticket (a **Ticket** is the pass for a whole **Booking**)

**Adult Seat**:
A standard **Seat** for one adult in a **Session**.

**Youth Seat**:
A **Seat** for a young person within the **Listing**'s kids age range (`youth_allowed`, `youth_note`), offered only when the **Host** enables the kids option (flat-priced at `youth_price = price` in the creation wizard).
_Avoid_: Child ticket, Kid seat

**Session Cancellation**:
A **Host** cancelling a whole **Session** with a reason. Every upcoming **Booking** in it is cancelled.
_Avoid_: Session deletion (a **Session** referenced by any **Booking** cannot be deleted); removing a date with only ended **Bookings**, which cancels no **Booking**

**Cancellation Policy**:
A per-**Listing** rule chosen by the **Host**: **Free Cancellation (24h)** (where **Guests** may self-cancel more than 24 hours before a **Session**), **48-hour Reschedule** (non-self-refundable; **Guests** contact the **Host** at least 48 hours before a **Session** to request a reschedule), or **Non-refundable** (cannot be cancelled or refunded once confirmed).

**Review**:
A verified rating (1–5 stars) and optional comment submitted by a **Guest** for a **Listing** after **Check-in**, once the **Session** has ended and only if it is not **Cancelled** (at most one per **User** per **Listing**).
_Avoid_: Rating (that is one part of a **Review**), Feedback

### Bookings & Payments

**Booking**:
A **Guest**'s reservation of one or more **Seats** in a specific **Session**, tracking payment verification, **Check-in**, and cancellation/**Refund** state.
_Avoid_: Order, Reservation, Registration

**Checkout**:
A **Guest**'s choice of **Session**, **Seats**, contact and note before a **Booking** exists. It survives sign-in and Back, but it never holds **Seats**; it becomes a **Booking** only when the **Guest** confirms a **Free Listing** or uploads a **Transfer Slip**.
_Avoid_: Draft booking, Cart, Order

**Booking Total**:
The amount a **Guest** owes for a **Booking**: **Adult Seats** at the price plus **Youth Seats** at the youth price, or the sum of the selected **Package Options**. It is fixed when the **Booking** is made, and **Slip Check** compares the **Transfer Slip** with it.
_Avoid_: Quote, Price (that is per **Seat** on the **Listing**), Subtotal, Amount due

**Booking Status**:
The state of a **Booking**: **Pending Verification** (awaiting **Slip Check** or **Host** verification of the **Transfer Slip**), **Confirmed**, **Checked In**, **Rejected** (the **Transfer Slip** was rejected by the **Host** or flagged as a duplicate by **Slip Check**), **Refund Pending** (cancelled, and the **Host** still owes a **Refund**), **Refunded** and **Cancelled**.
My Bookings groups these into three tabs: **Upcoming**, **Completed** and **Cancelled**. The tabs are views, not statuses.
_Avoid_: Order state, Upcoming/Completed as status names

**Seat Hold**:
A reservation of **Seats** in a **Session** placed immediately when a **Guest** uploads a **Transfer Slip**, preventing overbooking while the **Booking** is **Pending Verification**. It never expires on a timer.
A **Guest** has at most one **Pending Verification** **Booking** per **Session** (ADR 0003). A **Free Listing** works the same way: a **Guest** has at most one live (**Confirmed** or **Checked In**) free **Booking** per **Session**, and a repeat request returns that **Booking** and takes no **Seats**. A cancelled **Booking** does not count.

**Overdue Slip**:
A **Transfer Slip** that has remained **Pending Verification** for 12 hours without **Host** review.
_Avoid_: Expired booking (a **Seat Hold** never expires)

**Push Subscription**:
One device of a **User** that has agreed to receive Web Push messages: the address of the push service for that device and the keys to encrypt for it. A **User** can have several. A device belongs to one **User** at a time: when another **User** signs in on the same phone and saves it, it moves to them.
_Avoid_: Push token, Device token

**Notification**:
An in-app record of a domain event for one **User** (a **Guest** or a **Host**; the **Platform Admin** gets none). The database writes one when a **Booking** or **Host Verification** event happens, and the **User** marks it read. It keeps only links to the **Booking** or **Studio**, no text. Not an email and not a Web Push message.
_Avoid_: Alert, Message

**Slip Check**:
An automatic check of a **Transfer Slip** with a third-party verification provider (and a payment gateway in phase 2), run in the background right after a paid **Booking** is created. It checks the amount, receiver, date and duplicate bank references. A clean pass turns the **Booking** **Confirmed** with no **Host** action; a duplicate bank reference already used on another active **Booking** turns it **Rejected**; any other result leaves it **Pending Verification** for the **Host** with a reason badge. A mismatch, not-found or fraud result allows one **Transfer Slip** replacement. A **Booking** paid to a previous **Static PromptPay QR** is never confirmed by **Slip Check**: a clean pass leaves it **Pending Verification**, and the **Host** sees "Paid to your previous QR" on it whatever the check found.
_Avoid_: Auto-approval, OCR check

**Check-in**:
The **Host** marking a **Confirmed** **Booking** as arrived at the **Session**, usually by scanning its **Ticket**. It opens 12 hours before the **Session** starts.

**Guest List**:
All **Bookings** of one **Session**, as the **Host** sees them in **Host Studio**.
_Avoid_: Roster, Attendee list

**Ticket**:
The check-in pass (with unique code and QR) issued to a **Guest** once a **Booking** is **Confirmed**.
_Avoid_: Pass, Voucher, Receipt

**Static PromptPay QR**:
A **Host**-uploaded Thai PromptPay QR image configured per **Listing** (no **Studio** default QR) that transfers funds directly into the **Host**'s bank account without an embedded transaction amount. Goooodstuff decodes it at upload into a **PromptPay Target**. A **Listing** keeps a private history of the QRs it has used. A **Guest** who paid a previous one can still book, with no time limit, and the **Host** always reviews that **Booking**.
_Avoid_: Dynamic QR, Platform QR

**PromptPay Target**:
The account a **Static PromptPay QR** pays, decoded from the QR at upload: a phone number, a national or tax ID, an e-wallet ID, or a biller ID (shop QR). It is the receiver that **Slip Check** compares with the **Transfer Slip**. A paid **Booking** keeps a copy of the **PromptPay Target** of the QR the **Guest** was shown (the current one, or a previous one named by the **Guest**'s browser), and **Slip Check** reads only that copy, so a **Host** who changes the QR later does not fail a correct payment. Only the Worker can read the copy, and no one can change it. A QR that cannot be read has no **PromptPay Target**, so its slips go to the **Host**.
_Avoid_: PromptPay ID, Receiver

**Payment Method**:
How a **Booking** is paid: **PromptPay** (to the **Host**'s **Static PromptPay QR**, with a **Transfer Slip**), **Free** (a **Free Listing**), or **Walk-in** (a **Walk-in Guest** paid the **Host** directly). Card payment is not offered in the MVP.
_Avoid_: Card, Apple Pay and PayPal as active payment methods

**Transfer Slip**:
An image of a Thai bank transfer confirmation uploaded by a **Guest** as proof of payment to a **Host**'s **Static PromptPay QR**.
_Avoid_: Receipt, Payment proof

**Refund**:
Money the **Host** sends back to a **Guest** outside Goooodstuff, then marks as done. Goooodstuff never holds or moves **Guest** money.
_Avoid_: Chargeback, Platform refund

### AI features

**AI Credit**:
The unit that pays for one AI feature run by a **Host**, such as a schedule import. A **Host** with an **Approved** **Studio** gets 10 each calendar month (Asia/Bangkok), plus any a **Platform Admin** grants. Monthly ones are used first and unused ones expire; granted ones carry over. A schedule import spends one only when it finds an upcoming date. AI Credits are not money and cannot be bought.
_Avoid_: Token, Quota, Coin

**Schedule Import**:
A **Host** adding dates to a **Listing** from one picture or pasted text of a schedule, read by AI. The **Host** reviews the dates first. It adds Fixed Dates to the form, and on a new **Listing** it can also fill in the title. Nothing is saved until the **Host** saves or publishes the **Listing**. Buttons say "Import", and the offer on a new **Listing** says "Import your workshops", because one schedule often holds several.
_Avoid_: Scan, Upload schedule, AI scheduler

## Thai terms

The Thai word for each term that people see in the app. Use these words in every Thai message, so one thing has one name on every screen. Terms that people never see, such as **PromptPay Target**, have no Thai word. Stored values stay in English.

### Core terms

| English  | Thai    | Do not use |
| -------- | ------- | ---------- |
| Host     | โฮสต์    | ผู้จัด        |
| Guest    | ผู้เข้าร่วม | แขก        |
| Listing  | กิจกรรม  | เวิร์กช็อป    |
| Session  | รอบ     | รอบเวลา    |
| Discover | สำรวจ   | ค้นพบ       |

### People and places

| English           | Thai           |
| ----------------- | -------------- |
| Platform Admin    | ผู้ดูแลระบบ       |
| Walk-in Guest     | ผู้เข้าร่วมหน้างาน  |
| Studio            | สตูดิโอ          |
| Host Studio       | โฮสต์สตูดิโอ      |
| Host Contact      | ช่องทางติดต่อโฮสต์ |
| Host Verification | การตรวจสอบโฮสต์ |
| My Profile        | โปรไฟล์ของฉัน    |

Verification Status: Unverified = ยังไม่ได้ตรวจสอบ, Pending = รอตรวจสอบ, Approved = ผ่านการตรวจสอบ, Rejected = ไม่ผ่านการตรวจสอบ.

### Finding and listing

| English               | Thai              |
| --------------------- | ----------------- |
| Studio Schedule       | ตารางรอบ          |
| Schedule Image        | รูปตารางรอบ        |
| Schedule Image Style  | สไตล์รูปตารางรอบ    |
| Interests             | ความสนใจ          |
| Favorite Neighborhood | ย่านโปรด           |
| For You               | สำหรับคุณ           |
| Saved Listing         | กิจกรรมที่บันทึกไว้     |
| Category              | หมวดหมู่            |
| Free Listing          | กิจกรรมฟรี          |
| Paid Listing          | กิจกรรมแบบมีค่าใช้จ่าย |
| Package Option        | แพ็กเกจ            |
| Draft                 | ฉบับร่าง            |
| Published             | เผยแพร่แล้ว         |
| Review                | รีวิว               |

Categories: Craft = งานฝีมือ, Food = อาหาร, Culture = วัฒนธรรม, Wellness = สุขภาพและการผ่อนคลาย, Outdoor = กลางแจ้ง, Social = พบปะสังสรรค์, Kids = สำหรับเด็ก, Other = อื่น ๆ.

### Sessions and Seats

| English           | Thai           |
| ----------------- | -------------- |
| Seat              | ที่ ("เหลือ 3 ที่") |
| Adult Seat        | ผู้ใหญ่           |
| Youth Seat        | เด็ก            |
| Capacity          | จำนวนที่รับ       |
| Sold out / Full   | เต็มแล้ว         |
| Session cancelled | รอบนี้ถูกยกเลิก    |

### Booking and payment

| English             | Thai             |
| ------------------- | ---------------- |
| Booking (noun)      | การจอง           |
| Book (button)       | จอง              |
| My Bookings         | การจองของฉัน      |
| Checkout            | ทำรายการจอง      |
| Booking Total       | ยอดรวม           |
| Ticket              | ตั๋ว               |
| Check-in            | เช็กอิน            |
| Guest List          | รายชื่อผู้เข้าร่วม     |
| Static PromptPay QR | QR พร้อมเพย์       |
| Transfer Slip       | สลิปโอนเงิน        |
| Slip Check          | การตรวจสลิปอัตโนมัติ |
| Refund              | การคืนเงิน         |
| Notification        | การแจ้งเตือน       |
| Sign-in Method      | ช่องทางเข้าสู่ระบบ   |

| Booking Status       | Thai               |
| -------------------- | ------------------ |
| Pending Verification | รอตรวจสอบสลิป       |
| Confirmed            | ยืนยันแล้ว            |
| Checked In           | เช็กอินแล้ว           |
| Rejected             | สลิปไม่ผ่านการตรวจสอบ |
| Refund Pending       | รอคืนเงิน            |
| Refunded             | คืนเงินแล้ว           |
| Cancelled            | ยกเลิกแล้ว           |

My Bookings tabs: Upcoming = กำลังจะถึง, Completed = เสร็จสิ้น, Cancelled = ยกเลิกแล้ว.

| Cancellation Policy     | Thai                                       |
| ----------------------- | ------------------------------------------ |
| Free Cancellation (24h) | ยกเลิกฟรีก่อนเริ่มมากกว่า 24 ชั่วโมง               |
| 48-hour Reschedule      | ติดต่อโฮสต์เพื่อขอเลื่อนรอบล่วงหน้าอย่างน้อย 48 ชั่วโมง |
| Non-refundable          | ไม่สามารถยกเลิกหรือขอคืนเงินได้                  |

Short forms, only for a small chip such as on a Host Listing card: Free Cancellation (24h) = ยกเลิกฟรีก่อนเริ่ม >24 ชม., 48-hour Reschedule = เลื่อนรอบได้ ≥48 ชม., Non-refundable = ยกเลิก/คืนเงินไม่ได้.

### AI features

| English         | Thai                                                              |
| --------------- | ----------------------------------------------------------------- |
| AI Credit       | เครดิต AI                                                          |
| Schedule Import | การนำเข้าตาราง (button: นำเข้า; on a new Listing: นำเข้ากิจกรรมของคุณ) |

### Stays in English

Goooodstuff, the slogan "Go Out. Find Out.", QR, LINE, Instagram, TikTok and Google Maps.

### Tone rules

1. Friendly and polite. Call the reader คุณ, and leave it out when the sentence is clear without it.
2. No ครับ/ค่ะ on any app text.
3. Buttons start with a verb and stay short: จอง, บันทึก, ลองอีกครั้ง.
4. Errors say what happened, then what to do. Do not blame the reader.
5. Payment and cancellation text is plain and exact, with no jokes or slang.
6. Use Western digits, ฿ before the amount, and a space between Thai and Latin text.

### Example phrases

| Use         | English                                              | Thai                                        |
| ----------- | ---------------------------------------------------- | ------------------------------------------- |
| Button      | Book now                                             | จองเลย                                      |
| Button      | Sign In / Create Account                             | เข้าสู่ระบบ / สร้างบัญชี                          |
| Empty state | No upcoming bookings yet                             | ยังไม่มีการจองที่กำลังจะถึง                        |
| Error       | Could not load. Check your connection and try again. | โหลดไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง |
| Payment     | Transfer ฿1,200, then upload your slip               | โอนเงิน ฿1,200 แล้วอัปโหลดสลิป                  |
| Waiting     | We are checking your slip. Your seats are held.      | กำลังตรวจสอบสลิป เรากันที่ไว้ให้คุณแล้ว              |
| Success     | Booking confirmed. Your ticket is ready.             | ยืนยันการจองแล้ว ตั๋วของคุณพร้อมใช้งาน              |
| Cancel      | Cancel this booking?                                 | ต้องการยกเลิกการจองนี้ไหม                       |
