---
status: accepted
---

# Static PromptPay QRs are private, served by signed URL

A Static PromptPay QR decodes to a PromptPay Target, which can be a national ID. Anyone with the anon key could read every Target and list every QR image (#512). Under the PDPA (#27) these are personal data of the Host, and a Guest needs them only to pay. So only the owning Host, Platform Admins and signed-in Guests who are paying get them. QR images move to the private bucket `promptpay-qrs-private`. A Guest reads payment details with `get_payment_details`, which allows 20 different Listings per User per hour, always allows the Listing of a Pending Verification Booking, and masks a national ID. That read is also the grant that the Storage policy checks, so the browser then signs a 10-minute link with its own token. This keeps authorization in Postgres and needs no service role in a user route (ADR 0008).

## Considered options

- **A Worker route that signs with the service role**: the server would fix the link lifetime. Not chosen, because ADR 0008 keeps the service role out of routes for signed-in users. The cost of our choice: a User who may read an image can sign a longer link to it. That gives nothing that a download of the image does not.
- **Keep the images public and hide only the text columns**: the public image decodes to the same Target.

## Consequences

The URL stored on a Listing is now a reference, not a link. An older reference names the public bucket; the app looks for the same path in the private bucket. The service worker never caches a signed link (ADR 0015).

The change ships in two deploys (rule 7). The first adds the private read path. The second closes the old public bucket (its objects stay), revokes the anon and authenticated column grants on the five PromptPay columns of `listings` and the five Studio default columns (the #178 pattern), and leaves `listing_payment_destination` to the service role and database functions. The owner and Admins read through `get_host_payment_details`. A new public column on `listings` must be added to the grant. The second migration stops with an error while a QR that a row names is only in the old bucket, so a forgotten copy fails the deploy and breaks no QR. Only a frontend with the first deploy works after the second.

`listing_payment_destination` no longer borrows a PromptPay ID: the ID comes from the same record as the QR. A typed ID of 13 digits or more, in any Unicode script, is masked unless it is the decoded phone number or e-wallet ID of that QR, so an e-wallet ID on a QR that could not be decoded is masked too.
