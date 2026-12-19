---
status: accepted
---

# Offline Tickets Live in IndexedDB, Owned by One User

A Guest with no signal needs the Ticket QR (#447). We save an explicit copy of the Guest's upcoming Bookings in IndexedDB (`goooodstuff_offline`), behind `src/lib/offlineBookings.ts`, and not in the service worker cache (ADR 0015) or in `goooodstuff_poc_v1`. The copy belongs to one User ID. It holds only what the Ticket shows: ticket code, Booking Status, Listing title, Session time, seats, meeting point, map link and Host Contact. It holds no Transfer Slip path, signed URL, guest note, guest name, contact or price, to keep personal data low (PDPA). Each online load replaces it, so a cancelled Booking does not stay. It is deleted on sign-out, on a forced sign-out, when another User signs in (also on a cold start, where the stored owner differs), and 24 hours after the Session ends. A network error never deletes it.

The alternative was caching the Supabase reads in the service worker. We rejected it because that cache is shared by the whole origin, is hard to delete per User on a shared phone, and ADR 0015 says the worker never caches Supabase reads. The cost is a second store to keep correct and a start-up rule in `src/store/authSession.ts`: when a saved session cannot be refreshed with no connection, the Guest is not signed out, and the saved User ID (read from the auth storage key) owns the copy.
