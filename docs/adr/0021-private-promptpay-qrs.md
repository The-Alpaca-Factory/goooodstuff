---
status: accepted
---

# Static PromptPay QRs are private, served by signed URL

A Static PromptPay QR decodes to a PromptPay Target, which can be a national ID. Anyone with the anon key could read every Target and list every QR image (#512). Under the PDPA (#27) these are personal data of the Host, and a Guest needs them only to pay. So only the owning Host, Platform Admins and signed-in Guests who are paying get them. QR images move to the private bucket `promptpay-qrs-private`. A Guest reads payment details with `get_payment_details`, which allows 20 different Listings per User per hour, always allows the Listing of a Pending Verification Booking, and masks a national ID. A 13-digit PromptPay ID counts as a national ID unless it is the same phone number as a phone Target. That read is also the grant that the Storage policy checks, so the browser then signs a 10-minute link with its own token. This keeps authorization in Postgres and needs no service role in a user route (ADR 0008).

## Considered options

- **A Worker route that signs with the service role**: the server would fix the link lifetime. Not chosen, because ADR 0008 keeps the service role out of routes for signed-in users. The cost of our choice: a User who may read an image can sign a longer link to it. That gives nothing that a download of the image does not.
- **Keep the images public and hide only the text columns**: the public image decodes to the same Target.

## Consequences

The URL stored on a Listing is now a reference, not a link. An older reference names the public bucket; the app looks for the same path in the private bucket first. The change ships in two deploys (rule 7): the public bucket and the public column reads are removed only after the images are copied and the frontend no longer uses them. The service worker never caches a signed link (ADR 0015).

Open for PR 2: `listing_payment_destination` can take the PromptPay ID from the Studio default while the QR and Target come from the Listing, so an ID can be shown beside a different QR. It is not changed here, because the live frontend and the booking function use it.
