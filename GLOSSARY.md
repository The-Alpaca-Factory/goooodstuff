# Goooodstuff

A local discovery and booking platform in Thailand connecting people who want to attend hands-on local gatherings with independent hosts who run them.

This is the ubiquitous language: use these words in conversation, issues, pull requests, code and UI. For how the terms fit together (aggregates, rules, lifecycles), read `docs/domain-model.md`.

## Language

### People & Identities

**User**:
A registered person with a single Goooodstuff login who can act as a **Guest**, a **Host**, or both.
_Avoid_: Account, Member

**Visitor**:
A person browsing **Discover** without signing in. A **Visitor** can see **Listings** but must become a **User** to book.
_Avoid_: Anonymous user, Guest (a **Guest** books)

**Guest**:
A **User** (or **Walk-in Guest**) who books and attends a **Listing**.
_Avoid_: Explorer, Participant, Customer, Attendee

**Walk-in Guest**:
A **Guest** added directly to a **Session**'s **Guest List** by a **Host** outside the online checkout flow.

**Host**:
A **User** who has completed **Host Onboarding** to operate a **Studio** and publish **Listings**.
_Avoid_: Organizer, Teacher, Vendor

**Platform Admin**:
A Goooodstuff staff member who reviews **Host Verification** requests.
_Avoid_: Moderator, Superuser

**Studio**:
The brand or collective identity under which a **Host** publishes **Listings** and receives payments. One **Host** owns exactly one **Studio**.

**Host Studio**:
The area of the app where a **Host** manages their **Studio**, **Listings**, **Sessions** and **Guest Lists**.
_Avoid_: Host dashboard, CRM, Host portal

**Host Onboarding**:
The one-time sign-up step that turns a **User** into a **Host** and creates their **Studio** as **Unverified**.

**Host Verification**:
Optional one-time **Platform Admin** approval of a **Host** and **Studio**, required before publishing **Paid Listings**. A **Studio** is always in one **Verification Status**: **Unverified**, **Pending**, **Approved** or **Rejected**.
_Avoid_: KYC, Host approval (approval is for **Bookings**)

### Discovery

**Discover**:
The public feed where **Visitors** and **Users** search, filter and sort **Published** **Listings**.
_Avoid_: Home, Explore, Feed

**Interests**:
The **Categories** a **Guest** picks during onboarding to personalize **Discover**.

**Favorite Neighborhood**:
A Bangkok area a **Guest** picks during onboarding to personalize **Discover**.
_Avoid_: Saved area, Location preference

**For You**:
The personalized sort option on **Discover**. It puts first the **Listings** that match the **User**'s **Interests** and **Favorite Neighborhoods**, and marks them with a "For you" badge.
_Avoid_: Recommended, Personalized feed

**Saved Listing**:
A **Listing** a **User** bookmarked to look at later.
_Avoid_: Favorite, Wishlist

### Offerings & Scheduling

**Listing**:
A reusable catalog entry for any host-led local gathering (hands-on classes, socials, walks, wellness sessions, or outdoor outings), defining its content, location, pricing, **Cancellation Policy**, and **Static PromptPay QR**. User-facing brand copy may still say "workshop" for marketing voice, while the domain model and code always use **Listing**.
_Avoid_: Activity, Experience, Workshop (in domain/code)

**Category**:
The kind of gathering a **Listing** is: Craft, Food, Culture, Wellness, Outdoor, Social or Other.
_Avoid_: Type, Tag

**Free Listing**:
A **Listing** priced at ฿0. Any **Studio** can publish one, verified or not.

**Paid Listing**:
A **Listing** priced above ฿0. Only an **Approved** **Studio** with a **Static PromptPay QR** can publish one.

**Published**:
A **Listing** visible on **Discover** and open for **Bookings**. The opposite is **Paused**.
_Avoid_: Live, Active

**Paused**:
A **Listing** hidden from **Discover** and closed to new **Bookings**. New **Listings** start **Paused**.
_Avoid_: Draft, Archived, Inactive

**Session**:
A specific scheduled occurrence (date, start time, duration, and **Capacity**) of a **Listing** that **Guests** book into. A **Session** is **Open**, **Full** or **Cancelled**.
_Avoid_: Slot, Time slot, Instance

**Capacity**:
The most **Seats** a **Session** can hold.
_Avoid_: Max group size (that is the **Listing** default), Spots

**Seat**:
One place for one person in a **Session**. A **Seat** is either an **Adult Seat** or a **Youth Seat**.
_Avoid_: Spot, Ticket (a **Ticket** is the pass for a whole **Booking**)

**Youth Seat**:
A **Seat** for a young person at the **Listing**'s youth price, offered only when the **Host** allows youth.
_Avoid_: Child ticket, Kid seat

**Session Cancellation**:
A **Host** cancelling a whole **Session** with a reason. Every upcoming **Booking** in it is cancelled.
_Avoid_: Session deletion (a **Session** with booked **Seats** cannot be deleted)

**Cancellation Policy**:
A per-**Listing** rule chosen by the **Host**: either **Free Cancellation (24h)**, where **Guests** may self-cancel more than 24 hours before a **Session**, or **Non-refundable**.

**Review**:
A verified rating (1–5 stars) and optional comment submitted by a **Guest** for a **Listing** after **Check-in** or after their **Confirmed** **Session** ends (at most one per **User** per **Listing**).
_Avoid_: Rating (that is one part of a **Review**), Feedback

### Bookings & Payments

**Booking**:
A **Guest**'s reservation of one or more **Seats** in a specific **Session**, tracking payment verification, **Check-in**, and cancellation/**Refund** state.
_Avoid_: Order, Reservation, Registration

**Booking Status**:
The state of a **Booking**: **Pending Verification** (the **Host** has not checked the **Transfer Slip** yet), **Confirmed**, **Checked In**, **Rejected** (the **Host** rejected the **Transfer Slip**), **Refund Pending** (cancelled, and the **Host** still owes a **Refund**), **Refunded** and **Cancelled**.
My Bookings groups these into three tabs: **Upcoming**, **Completed** and **Cancelled**. The tabs are views, not statuses.
_Avoid_: Order state, Upcoming/Completed as status names

**Seat Hold**:
A reservation of **Seats** in a **Session** placed immediately when a **Guest** uploads a **Transfer Slip**, preventing overbooking while the **Booking** awaits **Host** verification. It never expires on a timer.

**Overdue Slip**:
A **Transfer Slip** the **Host** has not checked within 12 hours.
_Avoid_: Expired booking (a **Seat Hold** never expires)

**Check-in**:
The **Host** marking a **Confirmed** **Booking** as arrived at the **Session**, usually by scanning its **Ticket**.

**Guest List**:
All **Bookings** of one **Session**, as the **Host** sees them in **Host Studio**.
_Avoid_: Roster, Attendee list

**Ticket**:
The check-in pass (with unique code and QR) issued to a **Guest** once a **Booking** is **Confirmed**.
_Avoid_: Pass, Voucher, Receipt

**Static PromptPay QR**:
A **Host**-uploaded Thai PromptPay QR image that transfers funds directly into the **Host**'s bank account without an embedded transaction amount.
_Avoid_: Dynamic QR, Platform QR

**Payment Method**:
How a **Booking** is paid: **PromptPay** (to the **Host**'s **Static PromptPay QR**, with a **Transfer Slip**), **Free** (a **Free Listing**), or **Walk-in** (a **Walk-in Guest** paid the **Host** directly). Card payment is not offered in the MVP.
_Avoid_: Card, Apple Pay and PayPal as active payment methods

**Transfer Slip**:
An image of a Thai bank transfer confirmation uploaded by a **Guest** as proof of payment to a **Host**'s **Static PromptPay QR**.
_Avoid_: Receipt, Payment proof

**Refund**:
Money the **Host** sends back to a **Guest** outside Goooodstuff, then marks as done. Goooodstuff never holds or moves **Guest** money.
_Avoid_: Chargeback, Platform refund
