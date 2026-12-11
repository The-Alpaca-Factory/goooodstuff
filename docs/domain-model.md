# Domain model

How Goooodstuff's domain fits together, in domain-driven design (DDD) terms. The words are defined in [`GLOSSARY.md`](../GLOSSARY.md): that file is the ubiquitous language, and this file shows how those words relate, which rules protect them and where they live in the code.

Use the glossary words everywhere: in conversation, issues, pull requests, code, tests and UI copy. If you need a word that is not in the glossary, add it there first.

## 1. The domain in one paragraph

A **Host** runs a **Studio** and publishes **Listings** (hands-on local gatherings in Bangkok). Each **Listing** has **Sessions** with a fixed **Capacity** of **Seats**. A **Guest** finds a **Listing** on **Discover** and makes a **Booking** for one or more **Seats** in a **Session**. For a **Paid Listing** the **Guest** pays the **Host** directly with the **Host**'s **Static PromptPay QR** and uploads a **Transfer Slip**. The **Booking** holds the **Seats** (**Seat Hold**) until the **Host** checks the slip and confirms or rejects it. A **Confirmed** **Booking** gets a **Ticket**, which the **Host** scans at **Check-in**. After the **Session**, the **Guest** can write a **Review**. Goooodstuff never holds money: every **Refund** is sent by the **Host** and only recorded in the app.

## 2. Subdomains

| Subdomain                | Kind       | What it covers                                                                                              | Main terms                                                         |
| ------------------------ | ---------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| **Booking & Payment**    | Core       | Turning interest into a paid, verified, checked-in **Seat**. This is what makes Goooodstuff different.      | Booking, Seat Hold, Transfer Slip, Ticket, Check-in, Refund        |
| **Catalog & Scheduling** | Core       | What **Hosts** offer and when.                                                                              | Listing, Session, Capacity, Seat, Cancellation Policy              |
| **Host & Studio**        | Supporting | Becoming a **Host**, running a **Studio**, **Host Verification**.                                           | Host, Studio, Host Onboarding, Host Verification, Platform Admin   |
| **Discovery**            | Supporting | Finding the right **Listing**.                                                                              | Discover, For You, Interests, Favorite Neighborhood, Saved Listing |
| **Reputation**           | Supporting | Verified feedback from real **Guests**.                                                                     | Review                                                             |
| **Identity**             | Generic    | Sign-in and profiles. Off-the-shelf (Supabase Auth).                                                        | User, Visitor                                                      |
| **Notifications**        | Generic    | Emails sent when a **Booking** or **Host Verification** changes. Off-the-shelf (Resend through the Worker). | Domain events (section 5)                                          |

The repo has **one bounded context** and one glossary (see `docs/agents/domain.md`). The subdomains above are modules inside it, not separate contexts. Split into several contexts (with a `GLOSSARY-MAP.md`) only if one word starts to mean two different things in two areas.

```mermaid
flowchart LR
  Identity -->|User becomes| HostStudio[Host & Studio]
  HostStudio -->|Studio publishes| Catalog[Catalog & Scheduling]
  Catalog -->|Published Listings| Discovery
  Discovery -->|Guest picks a Session| Booking[Booking & Payment]
  Booking -->|holds and releases Seats| Catalog
  Booking -->|Checked In / ended Session| Reputation
  Reputation -->|rating| Catalog
  Booking -. events .-> Notifications
  HostStudio -. events .-> Notifications
```

## 3. Aggregates and their rules

An aggregate is a cluster of data that changes together and has one entry point that protects its rules. In this codebase the rules are enforced in Postgres (constraints, triggers and RPC functions in `supabase/migrations/`), so a rule holds no matter which screen calls it.

### Studio

- **Root:** Studio (table `studios`). Owned by exactly one **Host** (`owner_id` is unique).
- **Holds:** name, bio, address, **Static PromptPay QR**, **Verification Status**.
- **Rules:**
  - A new **Studio** starts **Unverified**.
  - A **Host** can move it from **Unverified** or **Rejected** to **Pending**, and only with a verification link.
  - Only a **Platform Admin** can move it to **Approved** or **Rejected**.
  - Ownership never transfers.

### Listing

- **Root:** Listing (table `listings`). Belongs to one **Studio**.
- **Holds:** content, **Category**, location, price and youth price, **Cancellation Policy**, **Published**/**Paused**, rating summary.
- **Rules:**
  - Price is never negative.
  - A new **Listing** starts **Paused**.
  - **Publish gate:** a **Paid Listing** can be **Published** only if its **Studio** is **Approved** and has a **Static PromptPay QR**. A **Free Listing** can be **Published** by any **Studio**.
  - The rating summary is computed from **Reviews**. Nobody edits it by hand.

### Session

- **Root:** Session (table `sessions`). Belongs to one **Listing**.
- **Holds:** start and end time, **Capacity**, booked **Seats**, **Open**/**Full**/**Cancelled**, cancel reason.
- **Rules:**
  - Booked **Seats** never exceed **Capacity**, and **Capacity** is at least 1.
  - It ends after it starts.
  - It becomes **Full** when booked **Seats** reach **Capacity**, and **Open** again when **Seats** are released.
  - **Capacity** cannot drop below the booked **Seats**.
  - A **Session** with booked **Seats** cannot be deleted: cancel it instead (**Session Cancellation**, reason required).

The **Session** owns the seat count, so every **Booking** command that takes or releases **Seats** also updates its **Session** in the same transaction.

### Booking

- **Root:** Booking (table `bookings`). Points to one **Session** and one **Guest** (or a **Walk-in Guest**).
- **Holds:** **Adult Seats** and **Youth Seats**, contact, **Payment Method**, **Transfer Slip**, **Booking Status**, **Ticket** code, and **snapshots** of the price and **Cancellation Policy** at booking time.
- **Rules:**
  - At least one **Seat**, and a Thai phone number or LINE ID.
  - Only a **Published** **Listing** with an **Open** **Session** that has not started can be booked.
  - A **Free Listing** uses the **Free** checkout. A **Paid Listing** uses **PromptPay** with a **Transfer Slip**.
  - **Youth Seats** only when the **Listing** allows youth.
  - One **Pending Verification** **Booking** per **Guest** per **Session**.
  - Price and **Cancellation Policy** are copied when the **Booking** is made. Later edits to the **Listing** do not change existing **Bookings**.
  - Each **Ticket** code is unique.

### Review

- **Root:** Review (table `reviews`). Points to one **Listing** and one **User**.
- **Rules:**
  - Rating is 1 to 5 stars and the comment is at most 2,000 characters.
  - One **Review** per **User** per **Listing**.
  - Only a **Guest** with a **Checked In** **Booking**, or a **Confirmed** one whose **Session** has ended, can write a **Review**.

### User

- **Root:** profile (table `profiles`), linked one-to-one to the Supabase Auth user.
- **Holds:** name, contact, **Interests**, **Favorite Neighborhoods**, admin flag.
- **Rules:** nobody can grant themselves the admin flag.

## 4. Lifecycles

### Booking

```mermaid
stateDiagram-v2
  [*] --> PendingVerification: Guest uploads Transfer Slip (Seat Hold)
  [*] --> Confirmed: Free checkout / Walk-in
  [*] --> CheckedIn: Walk-in checked in now
  PendingVerification --> Confirmed: Host approves slip
  PendingVerification --> Rejected: Host rejects slip (reason, Seats released)
  Confirmed --> CheckedIn: Host checks in Ticket
  PendingVerification --> RefundPending: Guest cancels / Session Cancellation (paid)
  Confirmed --> RefundPending: Guest cancels / Session Cancellation (paid)
  PendingVerification --> Cancelled: Session Cancellation (free)
  Confirmed --> Cancelled: Guest cancels / Session Cancellation (free)
  RefundPending --> Refunded: Host marks Refund sent
  Rejected --> [*]
  Cancelled --> [*]
  Refunded --> [*]
  CheckedIn --> [*]
```

- A **Guest** can cancel only a **Pending Verification** or **Confirmed** **Booking**, only under **Free Cancellation (24h)**, and only more than 24 hours before the **Session**. Cancelling releases the **Seats**.
- A **Seat Hold** never expires on a timer (ADR 0003). After 12 hours the slip becomes an **Overdue Slip** and the **Host** is reminded.

| Glossary term        | Stored value               | My Bookings tab |
| -------------------- | -------------------------- | --------------- |
| Pending Verification | `pending_verification`     | Upcoming        |
| Confirmed            | `confirmed`                | Upcoming        |
| Checked In           | `checked_in`               | Completed       |
| Rejected             | `rejected`                 | Cancelled       |
| Refund Pending       | `cancelled_refund_pending` | Cancelled       |
| Refunded             | `refunded`                 | Cancelled       |
| Cancelled            | `cancelled`                | Cancelled       |

### Session

```mermaid
stateDiagram-v2
  [*] --> Open
  Open --> Full: booked Seats reach Capacity
  Full --> Open: Seats released (cancel, reject, Capacity raised)
  Open --> Cancelled: Session Cancellation
  Full --> Cancelled: Session Cancellation
```

### Listing

`Paused` → `Published` (passes the publish gate) → `Paused` (Host hides it). New **Listings** start **Paused**.

### Studio (Host Verification)

```mermaid
stateDiagram-v2
  [*] --> Unverified: Host Onboarding
  Unverified --> Pending: Host submits verification link
  Rejected --> Pending: Host resubmits
  Pending --> Approved: Platform Admin approves
  Pending --> Rejected: Platform Admin rejects
```

## 5. Domain events

Events are named in the past tense and each one sends an email. They live in `src/lib/bookingNotifications.ts` and `worker/routes/hostVerification.ts`.

| Event               | Raised when                                  | Told                    |
| ------------------- | -------------------------------------------- | ----------------------- |
| `slip_uploaded`     | A **Guest** uploads a **Transfer Slip**      | **Host**                |
| `booking_approved`  | A **Host** confirms a **Booking**            | **Guest**               |
| `booking_rejected`  | A **Host** rejects a **Transfer Slip**       | **Guest**               |
| `guest_cancelled`   | A **Guest** cancels a **Booking**            | **Host**                |
| `session_cancelled` | A **Host** cancels a **Session**             | Each affected **Guest** |
| `booking_refunded`  | A **Host** marks a **Refund** sent           | **Guest**               |
| `slip_overdue`      | A slip becomes an **Overdue Slip** (planned) | **Host**                |
| `host_applied`      | A **Host** submits **Host Verification**     | **Platform Admin**      |
| `host_approved`     | A **Platform Admin** approves a **Studio**   | **Host**                |
| `host_rejected`     | A **Platform Admin** rejects a **Studio**    | **Host**                |

## 6. Commands and where the rules live

| Command (glossary words)             | Code                                               |
| ------------------------------------ | -------------------------------------------------- |
| Book a **Free Listing**              | `create_free_booking` RPC                          |
| Book a **Paid Listing**              | `create_paid_booking` RPC                          |
| Approve / reject a **Transfer Slip** | `host_approve_booking`, `host_reject_booking` RPCs |
| **Check-in**                         | `host_check_in_booking` RPC                        |
| Add a **Walk-in Guest**              | `host_add_walk_in_guest` RPC                       |
| **Guest** cancels a **Booking**      | `guest_cancel_booking` RPC                         |
| **Session Cancellation**             | `host_cancel_session` RPC                          |
| Mark a **Refund** sent               | `host_mark_booking_refunded` RPC                   |
| Edit a **Session**                   | `host_update_session` RPC                          |
| Write a **Review**                   | `submit_listing_review` RPC                        |
| Publish a **Listing**                | `enforce_listing_publish_gate` trigger             |

The frontend calls these through `src/services/` and keeps local state in `src/store/AppStoreContext.tsx`.

## 7. Where the code still uses old words

These names predate the glossary. Use the glossary word in new code, and rename the old ones when you next touch that area. Do not rename the `localStorage` keys without following rule 4 in `AGENTS.md`.

| In the code                                                          | Glossary word                                            |
| -------------------------------------------------------------------- | -------------------------------------------------------- |
| `Booking.activitySlug`, `activityTitle`, `activityImage`; "activity" | **Listing**                                              |
| `Listing.slots`, `nextSlotLabel`, "slot"                             | **Session**                                              |
| `Booking.status` holding `upcoming`/`completed`/`cancelled`          | My Bookings tab (`BookingTab`), not a **Booking Status** |
| "Explorer" in onboarding and profile copy                            | **Guest**                                                |
| "Workshop Host" in profile copy                                      | **Host** (marketing copy may still say "workshop")       |
| `Listing.maxGroupSize`                                               | default **Capacity** for new **Sessions**                |
| `profiles` table                                                     | **User**                                                 |

## 8. How to change the language

1. Propose the new or changed term in the issue or pull request.
2. Update `GLOSSARY.md` in the same pull request as the code that uses it.
3. If the change is hard to reverse and a real trade-off, also write an ADR (see `AGENTS.md`).
