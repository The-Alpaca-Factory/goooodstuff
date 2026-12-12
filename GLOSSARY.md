# Goooodstuff

A local discovery and booking platform in Thailand connecting people who want to attend hands-on local gatherings with independent hosts who run them.

## Language

### People & Identities

**User**:
A registered person with a single Goooodstuff login who can act as a **Guest**, a **Host**, or both.
_Avoid_: Account, Member

**Auth session**:
The signed-in state from Supabase Auth, restored from local storage on start-up and checked with the server. The app clears it when the server says the **User** or the Auth session is invalid.
_Avoid_: Session (that term means a scheduled occurrence of a **Listing**)

**Guest**:
A **User** (or **Walk-in Guest**) who books and attends a **Listing**.
_Avoid_: Explorer, Participant, Customer, Attendee

**Walk-in Guest**:
A **Guest** added directly to a **Session**'s guest list by a **Host** outside the online checkout flow.

**Host**:
A **User** who has completed Host onboarding to operate a **Studio** and publish **Listings**.
_Avoid_: Organizer, Teacher, Vendor

**Studio**:
The brand or collective identity under which a **Host** publishes **Listings** and receives payments.

**Host Studio**:
The area of the app where a **Host** manages their **Studio**, **Listings**, **Sessions** and guest lists (the `/host` routes).
_Avoid_: Host dashboard, CRM, Host portal

**Host Verification**:
Optional one-time platform approval of a **Host** and **Studio** required before publishing paid (`price > 0`) **Listings** on Discover. Unverified **Studios** can publish free (`฿0`) **Listings** immediately.

### Offerings & Scheduling

**Listing**:
A reusable catalog entry for any host-led local gathering (hands-on classes, socials, walks, wellness sessions, or outdoor outings), defining its content, location, pricing, **Cancellation Policy**, and **Static PromptPay QR**. User-facing brand copy may still say "workshop" for marketing voice, while the domain model and code always use **Listing**.
_Avoid_: Activity, Experience, Workshop (in domain/code)

**Session**:
A specific scheduled occurrence (date, start time, duration, and seat capacity) of a **Listing** that **Guests** book into.
_Avoid_: Slot, Time slot, Instance

**For You**:
The personalized sort option on Discover. It puts first the **Listings** that match the **User**'s interests and favorite neighborhoods, and marks them with a "For you" badge.
_Avoid_: Recommended, Personalized feed

**Cancellation Policy**:
A per-**Listing** rule chosen by the **Host** (`free_24h`, `reschedule_48h`, or `non_refundable`) that determines whether **Guests** may self-cancel more than 24 hours before a **Session** (`free_24h`), must contact the **Host** at least 48 hours before the **Session** to request a reschedule (`reschedule_48h`, non-self-refundable), or cannot cancel or refund once confirmed (`non_refundable`).

**Review**:
A verified rating (1–5 stars) and optional comment submitted by a **Guest** for a **Listing** after check-in or after their confirmed **Session** ends (at most one per **User** per **Listing**).

### Bookings & Payments

**Booking**:
A **Guest**'s reservation of one or more seats in a specific **Session**, tracking payment verification, check-in, and cancellation/refund state.
_Avoid_: Order, Reservation, Registration

**Booking Status**:
The state of a **Booking**, stored in `bookings.status`: `pending_verification` (the **Host** has not checked the **Transfer Slip** yet), `confirmed`, `checked_in`, `rejected` (the **Host** rejected the **Transfer Slip**), `cancelled_refund_pending` (cancelled, and the **Host** still owes a refund), `refunded` and `cancelled`.
My Bookings groups these into three tabs: **Upcoming**, **Completed** and **Cancelled**. The tabs are views, not statuses.
_Avoid_: Order state, Upcoming/Completed/Cancelled as status names

**Seat Hold**:
A reservation of seats in a **Session** placed immediately when a **Guest** uploads a **Transfer Slip**, preventing overbooking while the **Booking** awaits **Host** verification.

**Ticket**:
The check-in pass (with unique code and QR) issued to a **Guest** once a **Booking** is confirmed.
_Avoid_: Pass, Voucher, Receipt

**Static PromptPay QR**:
A **Host**-uploaded Thai PromptPay QR image that transfers funds directly into the **Host**'s bank account without an embedded transaction amount.
_Avoid_: Dynamic QR, Platform QR

**Payment Method**:
How a **Booking** is paid, stored in `bookings.payment_method`: `promptpay` (to the **Host**'s **Static PromptPay QR**, with a **Transfer Slip**), `free` (a ฿0 **Listing**), or `walk_in` (a **Walk-in Guest** paid the **Host** directly). Card payment is not offered in the MVP (ADR 0001). Old local bookings may still hold `card`, `apple-pay` or `paypal`. These are legacy values only.
_Avoid_: Card, Apple Pay and PayPal as active payment methods

**Transfer Slip**:
An image of a Thai bank transfer confirmation uploaded by a **Guest** as proof of payment to a **Host**'s **Static PromptPay QR**.
_Avoid_: Receipt, Payment proof

**Slip Check**:
An automatic check of a **Transfer Slip** with a payment provider (Slip2Go now, the payment gateway in phase 2), run by a Worker queue job after the **Booking** is created and recorded in `payment_verifications`. It tests the amount, the receiver, the date and slip reuse. A clean pass confirms the **Booking** with no **Host** action. Any other result leaves the **Booking** in `pending_verification` for the **Host**, with a reason badge. The only automatic rejection is a bank reference that is already on another active **Booking** (ADR 0011).
_Avoid_: Auto-approval, OCR check
