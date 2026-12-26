# Domain model

How Goooodstuff's domain fits together, in domain-driven design (DDD) terms. The words are defined in [`GLOSSARY.md`](../GLOSSARY.md): that file is the ubiquitous language, and this file shows how those words relate, which rules protect them and where they live in the code.

Use the glossary words everywhere: in conversation, issues, pull requests, code, tests and UI copy. If you need a word that is not in the glossary, add it there first.

## 0. Business context

### Who and what is around Goooodstuff

Goooodstuff connects **Guests** and **Hosts**, and a **Platform Admin** verifies **Studios**. Money goes from the **Guest**'s bank straight to the **Host**'s bank. Goooodstuff only records and checks the **Transfer Slip** (**Slip Check**) and never holds or moves money.

```mermaid
flowchart LR
  Visitor(["Visitor"])
  Guest(["Guest"])
  Host(["Host"])
  Admin(["Platform Admin"])
  GS["Goooodstuff"]
  Bank[("Thai banks<br/>PromptPay")]
  SlipVerifier["Slip Check provider<br/>(Slip2Go)"]
  Email["Email service"]
  Google["Google sign-in"]
  Facebook["Facebook sign-in<br/>(not live yet)"]
  LINE["LINE sign-in<br/>(not live yet)"]

  Visitor -- "browses Discover" --> GS
  Guest -- "books Sessions,<br/>uploads Transfer Slips,<br/>writes Reviews" --> GS
  Host -- "runs Studio, Listings,<br/>Sessions, Guest Lists" --> GS
  Admin -- "approves or rejects<br/>Host Verification" --> GS
  Guest -- "pays by scanning the<br/>Static PromptPay QR" --> Bank
  Bank -- "money" --> Host
  Host -. "sends Refund" .-> Bank
  Bank -. "Refund" .-> Guest
  GS -- "verifies Transfer Slip" --> SlipVerifier
  GS -- "booking and<br/>verification emails" --> Email
  Guest -- "signs in" --> Google
  Host -- "signs in" --> Google
  Guest -. "signs in" .-> Facebook
  Host -. "signs in" .-> Facebook
  Guest -. "signs in" .-> LINE
  Host -. "signs in" .-> LINE
```

### The business journey, start to finish

Each box is a domain event: something that happened, in the past tense, with who did it. Read left to right. Dotted lines are the paths when something goes wrong.

```mermaid
flowchart LR
  subgraph Supply["1. Host gets ready"]
    direction TB
    E1["Host onboarded<br/>(Host)"] --> E2["Host Verification approved<br/>(Platform Admin, Paid Listings only)"]
    E2 --> E3["Listing published<br/>(Host)"]
    E3 --> E4["Session scheduled<br/>(Host)"]
  end

  subgraph Demand["2. Guest finds it"]
    direction TB
    E5["Listing discovered<br/>(Guest, on Discover / For You)"] --> E6["Listing saved<br/>(Guest, optional)"]
  end

  subgraph Book["3. Guest books and pays"]
    direction TB
    E7["Session picked<br/>(Guest)"] --> E8["Paid by PromptPay<br/>(Guest, at the bank)"]
    E8 --> E9["Transfer Slip uploaded<br/>(Guest, Seats held)"]
    E9 --> E10["Booking confirmed<br/>(Slip Check pass or Host, Ticket issued)"]
  end

  subgraph Attend["4. Session day"]
    direction TB
    E11["Guest checked in<br/>(Host scans Ticket)"]
  end

  subgraph After["5. After the Session"]
    direction TB
    E12["Review written<br/>(Guest)"]
  end

  Supply --> Demand --> Book --> Attend --> After

  E9 -. "slip wrong / duplicate" .-> X1["Booking rejected<br/>(Host or Slip Check, Seats released)"]
  E10 -. "plans change" .-> X2["Booking cancelled<br/>(Guest, Free Cancellation 24h)<br/>or Session cancelled (Host)"]
  X2 -. "paid Booking" .-> X3["Refund sent<br/>(Host, outside Goooodstuff)"]
```

A **Free Listing** skips payment and the **Transfer Slip**: the **Booking** is **Confirmed** straight away. A **Walk-in Guest** joins at step 4, added by the **Host**. After booking (for any non-rejected **Booking**), the **Guest** can view the **Studio**'s **Host Contact** to coordinate arrival or request a reschedule under **48-hour Reschedule**.

## 1. The domain in one paragraph

A **Host** runs a **Studio** and publishes **Listings** (hands-on local gatherings in Bangkok). Each **Listing** has **Sessions** with a fixed **Capacity** of **Seats**. A **Guest** finds a **Listing** on **Discover** and makes a **Booking** for one or more **Seats** in a **Session**. For a **Paid Listing** the **Guest** pays the **Host** directly with the **Host**'s **Static PromptPay QR** and uploads a **Transfer Slip**. The **Booking** holds the **Seats** (**Seat Hold**) while **Slip Check** verifies the slip automatically (confirming clean matches, rejecting duplicate bank references, and falling back to **Host** review on any mismatch or error). A **Confirmed** **Booking** gets a **Ticket**, which the **Host** scans at **Check-in**, and unlocks the **Studio**'s **Host Contact**. After the **Session**, the **Guest** can write a **Review**. Goooodstuff never holds money: every **Refund** is sent by the **Host** and only recorded in the app.

## 2. Subdomains

| Subdomain                | Kind       | What it covers                                                                                                  | Main terms                                                                                        |
| ------------------------ | ---------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| **Booking & Payment**    | Core       | Turning interest into a paid, verified, checked-in **Seat**. This is what makes Goooodstuff different.          | Booking, Seat Hold, Transfer Slip, Slip Check, Ticket, Check-in, Refund                           |
| **Catalog & Scheduling** | Core       | What **Hosts** offer and when.                                                                                  | Listing, Draft, Published, Category, Package Option, Session, Capacity, Seat, Cancellation Policy |
| **Host & Studio**        | Supporting | Becoming a **Host**, running a **Studio**, **Host Verification**, **Host Contact**.                             | Host, Studio, Host Onboarding, Host Verification, Platform Admin, Host Contact                    |
| **Discovery**            | Supporting | Finding the right **Listing**.                                                                                  | Discover, For You, Interests, Favorite Neighborhood, Saved Listing                                |
| **Reputation**           | Supporting | Verified feedback from real **Guests**.                                                                         | Review                                                                                            |
| **Identity**             | Generic    | Sign-in, **Auth sessions** and profiles. Off-the-shelf (Supabase Auth).                                         | User, Visitor, Auth session                                                                       |
| **Notifications**        | Generic    | In-app rows when a **Booking** or **Host Verification** changes. Booking Web Push in dev only. No email (#595). | Domain events (section 5)                                                                         |

The repo has **one bounded context** and one glossary (see `docs/agents/domain.md`). The subdomains above are modules inside it, not separate contexts. Split into several contexts (with a `GLOSSARY-MAP.md`) only if one word starts to mean two different things in two areas.

```mermaid
flowchart LR
  Identity -->|User becomes| HostStudio[Host & Studio]
  HostStudio -->|Studio publishes| Catalog[Catalog & Scheduling]
  Catalog -->|Published Listings| Discovery
  Discovery -->|Guest picks a Session| Booking[Booking & Payment]
  Booking -->|holds and releases Seats| Catalog
  Booking -->|non-rejected Booking reads Host Contact| HostStudio
  Booking -->|Checked In / ended Session| Reputation
  Reputation -->|rating| Catalog
  Booking -. events .-> Notifications
  HostStudio -. events .-> Notifications
```

## 3. Aggregates and their rules

An aggregate is a cluster of data that changes together and has one entry point that protects its rules. In this codebase the rules are enforced in Postgres (constraints, triggers and RPC functions in `supabase/migrations/`), so a rule holds no matter which screen calls it.

### Studio

- **Root:** Studio (table `studios`). Owned by exactly one **Host** (`owner_id` is unique).
- **Holds:** name, bio, primary neighborhood, default meeting point / note / Google Maps link, private **Host Contact** (`host_contact`), and **Verification Status** (plus verification link, note, and documents).
- **Rules:**
  - A new **Studio** starts **Unverified**.
  - A **Host** can move it from **Unverified** or **Rejected** to **Pending**, and only with a verification link.
  - Only a **Platform Admin** can move it to **Approved** or **Rejected**.
  - Ownership never transfers.
  - **Host Contact** is hidden from public queries and only readable by the **Studio** owner, a **Platform Admin**, or a **Guest** with a non-rejected **Booking** for that **Studio** (via `get_booking_host_contact`).
  - The public columns of a **Studio** are readable by everyone while it is **Approved** or has a **Published** **Free Listing**, and always by its owner, a **Platform Admin**, and a signed-in **User** with a **Booking** for it (`my_booked_studio_ids`).

### Listing

- **Root:** Listing (table `listings`). Belongs to one **Studio**.
- **Holds:** photos (`images`), title, multi-select **Categories** (`categories`, `custom_categories`) synced with `category` and `custom_category_label`, skill level, free-text IG/FB caption (`about.intro`) with auto-derived `tagline` (≤ 140 chars), optional `highlights` chips, optional `about.takeHome`, kids age-range option (`youth_allowed`, `youth_note`, flat `youth_price = price`), location (`google_maps_url`, `meeting_point`, `meeting_note`, `neighborhood`), price and **Package Options** (`pricing_options`), **Cancellation Policy**, per-**Listing** **Static PromptPay QR**, **Draft**/**Published** status (stored as `'paused'`/`'published'`, or `'deleted'` for a **Deleted Listing**), and rating summary.
- **Rules:**
  - Title cannot be empty (required to save a **Draft** or **Publish**), and price (including any **Package Option** price) is never negative. The **Listing** form refuses a price above ฿1,000,000 (form rule only, no database limit).
  - A new **Listing** (or one created via 1-tap Duplicate) starts as a **Draft** (stored as `'paused'` in `listings.status` for backward compatibility) with 0 **Sessions**.
  - **One-way lifecycle:** **Draft** → **Published**. Once **Published**, a **Listing** cannot revert to **Draft** (the database refuses `'published'` → `'paused'` from a signed-in **User**).
  - **Delete:** refused while the **Listing** has a **Pending Verification** or **Refund Pending** **Booking**, or a **Confirmed** one whose **Session** has not ended. With other **Bookings** it becomes a **Deleted Listing**; with none it is removed. The rule is a delete trigger, so it holds for every client. Deleting a **Studio** or a **User** still removes everything.
  - **Google Maps links only:** a new or changed map link (also the **Studio** default) must be an `https://` link to `maps.app.goo.gl`, `goo.gl/maps`, `maps.google.com`, `maps.google.co.th`, or `google.com` / `google.co.th` under `/maps`. `getSafeGoogleMapsUrl` and `is_google_maps_url` are the same rule. An older link to another host stays stored and is not shown to **Guests**.
  - **Multi-select categories:** `categories` and `custom_categories` store all selected **Categories** and custom specialties, keeping `category` and `custom_category_label` synced to the first selection; **Discover** and **For You** match any selected entry.
  - **Caption & highlights:** `about.intro` accepts free-text IG/FB captions (preserving line breaks and emojis), from which a single-line plain-text `tagline` (≤ 140 chars) is auto-derived; `highlights` stores quick-tap highlight chips and `about.takeHome` captures what **Guests** take home.
  - **Kids age-range option:** Defaults to off (`youth_allowed = false`, `youth_note = "Adults only (18+)"`). When enabled (`youth_allowed = true`), requires a valid age range (`0 <= min <= max <= 17`), formats `youth_note` (`"Ages X–Y"` or `"Ages X+"`), and uses flat `youth_price = price`. Picking the Kids **Category** turns the option on, and it stays on while Kids is picked (a **Listing** form rule only, no database rule). The app shows these generated `youth_note` texts in the **App Language**; other text shows unchanged.
  - **Venue inheritance & override:** A **Listing** inherits its **Studio**'s default venue and Google Maps link (`default_meeting_point`, `default_meeting_note`, `default_google_maps_url`) with a per-**Listing** override for pop-up or alternate venues; `neighborhood` is populated from `studio.primary_neighborhood` (with `'Bangkok'` fallback).
  - **Per-Listing Static PromptPay QR:** **Static PromptPay QR** is configured per **Listing** only (no **Studio** default QR).
  - **Unapproved Studio ฿0 default & UI lock:** New **Listings** default to ฿0; for **Studios** whose **Verification Status** is not **Approved**, price is locked to ฿0 in the UI in #195 (with the Postgres trigger tracked separately in #327).
  - **1-tap Duplicate:** Clones an existing **Listing** (photos, `"<Title> (Copy)"`, categories, skill level, caption/`about`, highlights, kids option, location/Google Maps link, duration, capacity, pricing, **Cancellation Policy**, and per-**Listing** **Static PromptPay QR**) into a new **Draft** with 0 **Sessions**.
  - **Publish gate:** Publishing requires ≥ 1 photo, title, ≥ 1 **Category**, non-empty `about.intro`, effective location with a Google Maps link, valid price ≥ 0, ≥ 1 upcoming **Session**, and—for a **Paid Listing** (base price above ฿0 or at least one paid **Package Option**)—an **Approved** **Studio** with a per-**Listing** **Static PromptPay QR**. A **Free Listing** can be **Published** by any **Studio**.
  - The rating summary is computed from **Reviews**. Nobody edits it by hand.
  - The database adds an entry to `listing_promptpay_qrs` when the effective **Static PromptPay QR** (including the old **Studio** default fallback) or its **PromptPay Target** changes. A change of account name adds none. The history is private; only the opaque ID of the current QR is public.

### Session

- **Root:** Session (table `sessions`). Belongs to one **Listing**.
- **Holds:** start and end time, **Capacity**, booked **Seats**, **Open**/**Full**/**Cancelled**, cancel reason.
- **Rules:**
  - Booked **Seats** never exceed **Capacity**, and **Capacity** is at least 1.
  - It ends after it starts.
  - It lasts at least 30 minutes, the minimum of the **Listing** form. The database refuses a shorter new **Session** from a signed-in **User**, and a change of its times that leaves it shorter. An older shorter **Session** keeps working for **Bookings**, **Check-in**, **Capacity**, **Marked Full** and **Session Cancellation**. The service role is not bound.
  - Its start and end time cannot change while it is **Cancelled**, has booked **Seats**, or has a **Pending Verification**, **Confirmed** or **Checked In** **Booking**. A change of time cannot make it end in the past. Saving the same times again is not a change. These rules hold for `host_update_session`, the only way to change a stored **Session** from a client.
  - A **Host** can still change the duration of a **Listing**. The new end time applies only to **Sessions** with no booked **Seats**. A **Session** that cannot change its time for the reason above, and one whose new end time would be in the past, keeps its stored times and can still take a new **Capacity**. The **Listing** can then show a duration that differs from such a **Session**.
  - A signed-in **User** cannot add a **Session** with booked **Seats**, and cannot add or change a **Session** of a **Deleted Listing**.
  - A **Session** is **Full** for one of two reasons, and **Guests** see "Sold out" for both:
    - **Sold out:** booked **Seats** reach **Capacity**. It is **Open** again when **Seats** are released or **Capacity** is raised.
    - **Marked Full:** the **Host** chose to take no more online **Bookings** (`sessions.host_marked_full`). It stays **Full** until the **Host** reopens it, also when **Seats** are released, **Capacity** is raised or the **Listing** is saved. The **Host** can still add a **Walk-in Guest** while **Seats** are left.
  - A **Host** can mark an **Open** or a sold-out **Session**, and reopen it. A reopened **Session** with no **Seats** left stays **Full** as sold out. A **Cancelled** **Session** cannot be marked or reopened: it stays **Cancelled** for every status a client sends.
  - **Capacity** cannot drop below the booked **Seats**.
  - A **Session** referenced by any **Booking** cannot be deleted (`on delete restrict`).
  - A **Host** removes a date from the **Listing** form with `host_remove_session`, which decides under a lock on the **Session**:
    - No **Booking**: the **Session** is deleted.
    - Only ended **Bookings** (**Cancelled**, **Refund Pending**, **Refunded** or **Rejected**): it is marked **Cancelled**, with no reason. No **Booking** changes and no **Notification** is written. This is not a **Session Cancellation**. A **Refund Pending** **Booking** can still be marked **Refunded**, and the **Host** can add the same date and time again as a new **Session**.
    - Booked **Seats**, or a **Pending Verification**, **Confirmed** or **Checked In** **Booking**: it is refused. The form refuses this before it writes anything when it can see it.
  - Saving a **Published** **Listing** never changes or deletes a **Session** that has started. It deletes only upcoming **Sessions** that the form loaded and the **Host** then removed. Publishing or editing a **Published** **Listing** cannot add a **Session** that has already started.

The **Session** owns the seat count, so every **Booking** command that takes or releases **Seats** also updates its **Session** in the same transaction.

### Booking

- **Root:** Booking (table `bookings`). Points to one **Session** and one **Guest** (or a **Walk-in Guest**).
- **Holds:** **Adult Seats** and **Youth Seats** (or selected **Package Options**), contact, **Payment Method**, **Transfer Slip** (plus **Slip Check** records in `payment_verifications`), **Booking Status**, **Ticket** code, and **snapshots** of the price, **Booking Total**, selected **Package Options**, and **Cancellation Policy** at booking time. A paid **Booking** also keeps a copy of its **PromptPay Target** in `booking_promptpay_targets`, which only the Worker reads (for **Slip Check**) and no one can change.
- **Rules:**
  - At least one **Seat**, and non-empty Guest contact info (phone number or LINE ID). A **Walk-in Guest** can have none.
  - The Guest name and contact are at most 100 characters and the note at most 280. A contact that is given has a letter or a digit in any script. A name from the profile is cut to 100. The rules apply to new values only, so an old **Booking** over a limit can still change status.
  - The **Studio** owner cannot book their own **Listing**. They add a **Walk-in Guest** to hold a **Seat**.
  - A **Listing** with **Package Options** takes only a **Booking** that chooses one.
  - A **Guest** has at most one live **Free** **Booking** per **Session**. A repeat for the same **Seats** and **Package Options** returns it, and a different one is refused. A paid **Booking** does not count.
  - Only a **Published** **Listing** with an **Open** **Session** that has not started can be booked.
  - A **Free Listing** uses the **Free** checkout. A **Paid Listing** uses **PromptPay** with a **Transfer Slip**.
  - **Youth Seats** only when the **Listing** allows youth (standard checkout without **Package Options**), free or paid.
  - A **Transfer Slip** is accepted only when its file is stored in the private bucket, also for a replacement.
  - **Check-in** opens 12 hours before the **Session** starts. A **Walk-in Guest** can be checked in when added.
  - One **Pending Verification** **Booking** per **Guest** per **Session**.
  - Price, **Booking Total**, selected **Package Options**, and **Cancellation Policy** are copied when the **Booking** is made. Later edits to the **Listing** do not change existing **Bookings**.
  - The server computes the **Booking Total** when the **Booking** is made.
  - A paid **Booking** may name a previous **Static PromptPay QR** of its **Listing**, with no time limit. It copies that QR's **PromptPay Target** and is marked `paid_to_previous_qr`, as decided when the **Booking** is made. A later swap marks nothing.
  - A **Checkout** is not part of the aggregate: it holds no **Seats** and the server never sees it until it becomes a **Booking**.
  - Each **Ticket** code is unique.
  - A **Guest** can replace a **Transfer Slip** at most once, and only while **Pending Verification** after a failed **Slip Check** (`mismatch`, `not_found`, or `fraud`).

### Review

- **Root:** Review (table `reviews`). Points to one **Listing** and one **User**.
- **Rules:**
  - Rating is 1 to 5 stars and the comment is at most 2,000 characters.
  - One **Review** per **User** per **Listing**.
  - Only a **Guest** with a **Checked In** **Booking** of a **Session** that has ended and is not **Cancelled** can write a **Review**.
  - The **Studio** owner cannot review their own **Listing**.

### User

- **Root:** profile (table `profiles`), linked one-to-one to the Supabase Auth user.
- **Holds:** name, contact, **Interests**, **Favorite Neighborhoods**, admin flag.
- **Rules:** nobody can grant themselves the admin flag. The profile email is a copy of the confirmed Supabase Auth email, empty until one is confirmed; only the database and the service role write it. Only the **User** and a **Platform Admin** can read a profile. A **Host** reads the name, contact and note saved on the **Booking**, and the **Guest**'s account email for each **Booking** of their **Studio** (`booking_guest_email`).

## 4. Lifecycles

### Booking

```mermaid
stateDiagram-v2
  [*] --> PendingVerification: Guest uploads Transfer Slip (Seat Hold)
  [*] --> Confirmed: Free checkout / Walk-in
  [*] --> CheckedIn: Walk-in checked in now
  PendingVerification --> Confirmed: Slip Check passes or Host approves slip
  PendingVerification --> Rejected: Duplicate bank ref (Slip Check) or Host rejects (Seats released)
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

- A **Guest** can cancel only a **Pending Verification** or **Confirmed** **Booking**, only under **Free Cancellation (24h)** (`free_24h`), and only more than 24 hours before the **Session**. Under **48-hour Reschedule** (`reschedule_48h`), self-cancellation is blocked and the **Guest** is directed to contact the **Host** at least 48 hours ahead. **Non-refundable** (`non_refundable`) allows no Guest cancellation. Cancelling releases the **Seats**.
- A **Seat Hold** never expires on a timer (ADR 0003). **Slip Check** (ADR 0011) confirms clean slips automatically; any mismatch or error remains **Pending Verification** for the **Host** (and after 12 hours becomes an **Overdue Slip**). A **Booking** paid to a previous **Static PromptPay QR** is never confirmed automatically, neither by the Worker nor by `system_confirm_booking`: the **Host** sees "Paid to your previous QR" on it while it is **Pending Verification**, whatever the check found, and decides. The Pay page sends the ID of the QR it showed; when a refresh of the **Listing** brings a different QR, it keeps the old one on screen and asks the **Guest** whether they already paid.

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
  Open --> Full: booked Seats reach Capacity, or the Host marks it Full
  Full --> Open: unmarked and Seats released (cancel, reject, Capacity raised)
  Full --> Open: the Host reopens it and Seats are left
  Open --> Cancelled: Session Cancellation
  Full --> Cancelled: Session Cancellation
  Open --> Cancelled: removed with only ended Bookings
  Full --> Cancelled: removed with only ended Bookings
```

### Listing

```mermaid
stateDiagram-v2
  [*] --> Draft: New Listing or 1-tap Duplicate (0 Sessions)
  Draft --> Published: Passes publish validation & publish gate (one-way)
  Draft --> Deleted: Host deletes it and it has Bookings
  Published --> Deleted: Host deletes it and only past or closed Bookings exist
```

One-way lifecycle: new **Listings** and duplicated **Listings** start as **Draft** (stored as `'paused'` in `listings.status` for backward compatibility) and move to **Published** once they pass publish validation and the publish gate. A **Published** **Listing** cannot revert to **Draft**.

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

Events are named in the past tense. No email goes out: the Worker builds one, but no `RESEND_API_KEY` is set, so it logs a dry run (#595). Each one except `slip_overdue` and `host_applied` writes a **Notification** row for its recipient. Postgres triggers on `bookings` and `studios` write the rows (`supabase/migrations/202612190400_notifications.sql`), so every path is covered. A **Booking** cancelled while its **Session** is already cancelled counts as `session_cancelled`, otherwise as `guest_cancelled`. No row is written for a **Walk-in Guest**, or for a **Free Listing** **Booking** created as **Confirmed**. The **Booking** events are sent by `worker/routes/bookingLifecycle.ts`, which also sends their Web Push (`worker/bookingPush.ts`) when the `VAPID_*` secrets are set: today in dev, not in production. **Host Verification** events send no Web Push. Services send them through the `BookingNotifier` in `src/lib/bookingNotifications.ts`. The **Host Verification** events live in `worker/routes/hostVerification.ts`.

| Event               | Raised when                                                      | Told                    |
| ------------------- | ---------------------------------------------------------------- | ----------------------- |
| `slip_uploaded`     | A **Guest** uploads a **Transfer Slip**                          | **Host**                |
| `booking_approved`  | **Slip Check** or a **Host** confirms a **Booking**              | **Guest**               |
| `booking_rejected`  | **Slip Check** (duplicate ref) or a **Host** rejects a slip      | **Guest**               |
| `guest_cancelled`   | A **Guest** cancels a **Booking**                                | **Host**                |
| `session_cancelled` | A **Host** cancels a **Session**                                 | Each affected **Guest** |
| `booking_refunded`  | A **Host** marks a **Refund** sent                               | **Guest**               |
| `slip_overdue`      | A slip becomes an **Overdue Slip** (handler exists, no cron yet) | **Host**                |
| `host_applied`      | A **Host** submits **Host Verification**                         | **Platform Admin**      |
| `host_approved`     | A **Platform Admin** approves a **Studio**                       | **Host**                |
| `host_rejected`     | A **Platform Admin** rejects a **Studio**                        | **Host**                |

## 6. Commands and where the rules live

| Command (glossary words)                         | Code                                                                                                         |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Book a **Free Listing**                          | `create_free_booking` RPC                                                                                    |
| Book a **Paid Listing**                          | `create_paid_booking` RPC                                                                                    |
| Auto-verify a **Transfer Slip** (**Slip Check**) | `claim_slip_check`, `system_start_slip_check`, `system_confirm_booking`, `system_reject_duplicate_slip` RPCs |
| Replace a failed **Transfer Slip**               | `guest_replace_transfer_slip` RPC                                                                            |
| Approve / reject a **Transfer Slip**             | `host_approve_booking`, `host_reject_booking` RPCs                                                           |
| **Check-in**                                     | `host_check_in_booking` RPC                                                                                  |
| Add a **Walk-in Guest**                          | `host_add_walk_in_guest` RPC                                                                                 |
| **Guest** cancels a **Booking**                  | `guest_cancel_booking` RPC                                                                                   |
| **Session Cancellation**                         | `host_cancel_session` RPC                                                                                    |
| Mark a **Refund** sent                           | `host_mark_booking_refunded` RPC                                                                             |
| Read **Studio** **Host Contact**                 | `get_booking_host_contact` RPC                                                                               |
| Edit a **Session**                               | `host_update_session` RPC                                                                                    |
| Remove a **Session**                             | `host_remove_session` RPC                                                                                    |
| Mark a **Session** **Full**, or reopen it        | `host_set_session_full` RPC                                                                                  |
| Write a **Review**                               | `submit_listing_review` RPC                                                                                  |
| Publish a **Listing**                            | `enforce_listing_publish_gate` trigger, `validatePublishListing`                                             |
| Duplicate a **Listing**                          | `duplicateListing` (clones into a **Draft** with 0 **Sessions**)                                             |

The frontend calls these through `src/services/` and keeps local state in `src/store/AppStoreContext.tsx`. No screen calls `host_cancel_session` in this release phase (before a payment gateway): the **Host** arranges changes with **Guests** and marks the **Session** **Full**.

## 7. Where the code still uses old words

These names predate the glossary. Use the glossary word in new code, and rename the old ones when you next touch that area. Do not rename the `localStorage` keys without following rule 4 in `AGENTS.md`.

| In the code                                                          | Glossary word                                                   |
| -------------------------------------------------------------------- | --------------------------------------------------------------- |
| `Booking.activitySlug`, `activityTitle`, `activityImage`; "activity" | **Listing**                                                     |
| `Listing.slots`, `nextSlot`, "slot"                                  | **Session**                                                     |
| `Booking.status` holding `upcoming`/`completed`/`cancelled`          | My Bookings tab (`BookingTab`), not a **Booking Status**        |
| "Explorer" in onboarding and profile copy                            | **Guest**                                                       |
| "Workshop Host" in profile copy                                      | **Host** (marketing copy may still say "workshop")              |
| `Listing.maxGroupSize`                                               | default **Capacity** for new **Sessions**                       |
| `profiles` table                                                     | **User**                                                        |
| `listings.status = 'paused'` (`ListingStatus` `'paused'`)            | **Draft** (DB value `'paused'` kept for backward compatibility) |

## 8. How to change the language

1. Propose the new or changed term in the issue or pull request.
2. Update `GLOSSARY.md` in the same pull request as the code that uses it.
3. If the change is hard to reverse and a real trade-off, also write an ADR (see `AGENTS.md`).
