# Clean code audit (2026-12-13)

This audit checks the codebase against the clean code principles in [nghorbani/clean-code-skill](https://github.com/nghorbani/clean-code-skill) (`SKILL.md` and `cheatsheet.md`). Where the two disagree, the project rules in `AGENTS.md` win. For example, one-line "why" comments are allowed.

- **Scope:** `src/`, `worker/`, `tests/` and `scripts/`, about 42,000 lines of TypeScript.
- **Method:** 4 parallel read-only reviews (services, pages, components and store, worker and tests). The main claims were then checked again with `grep`.
- **Effort:** S is under 1 hour, M is about half a day, L is 1 to 3 days.

## Summary

Most issues fall under 2 rules:

- **G5, duplication:** the same logic is copied 2 or 3 times, and the copies have already started to differ.
- **SRP, one responsibility:** large files and functions mix data fetching, business rules and rendering.

### What already works well

- Pure business rules live in `src/utils/` and have unit tests (`getGuestCancellationEligibility`, `isOverduePendingSlip`, `hostGuestsBuckets`, `listingForm`).
- Store actions are already split into `useBookingActions`, `useHostListingActions` and `useProfileActions`, with typed dependencies in `storeActionDeps.ts`.
- The worker composes its guard middleware once in `worker/api.ts`. Routes take `fetch` and the database client by injection, so their tests are deterministic.
- `tests/unit/worker/fakes.ts` fails like PostgREST does on unknown columns, so the test fixtures follow the real schema.
- Comments explain why, in one line, as `AGENTS.md` asks.

## Recommended order

### Quick wins (S)

| #   | Change                                                     | Evidence                                                                                                                                                                                                                                                                                                                                                                    |
| --- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Move the duplicated service helpers into one shared module | `unwrapJoin` in `bookingsService.ts:213`, `cancellationService.ts:148` and `hostGuestsService.ts:190`. `isEmailTransport` in `cancellationService.ts:153` and `hostGuestsService.ts:195`. `randomShortHex` in `bookingsService.ts:587` and `hostListingsService.ts:159`. Near-identical upload helpers in `bookingsService.ts:602-648` and `hostListingsService.ts:208-262` |
| 2   | Add one email sender, `worker/email.ts`                    | `bookingLifecycle.ts:221-259` and `hostVerification.ts:259-319` each build their own Resend request. They already differ: one reads `EMAIL_FROM`, the other `RESEND_FROM_EMAIL?.trim()`, and they return different response shapes                                                                                                                                          |
| 3   | Keep one party summary formatter                           | `utils/booking.ts:1`, `GuestRowCard.tsx:56` and `bookingNotifications.ts:70` each fall back to a different default ("1 Adult", "1 Guest", "1 seat")                                                                                                                                                                                                                         |
| 4   | Turn on test coverage                                      | `vitest.config.ts` has no `coverage` block. These modules have no tests: `listingSort.ts`, `listingCardLabels.ts`, `guestListFileActions.ts`, `promptpayQrDownload.ts`, `transferSlipImage.ts` and `slipCheckService.ts`                                                                                                                                                    |
| 5   | Add a shared `<LoadingScreen>`                             | The loading screen is built inline in `AdminVerificationPage.tsx:191`, `HostOnboardingPage.tsx:426`, `LoginPage.tsx:347`, `HostListingFormPage.tsx:189`, `TicketConfirmationPage.tsx:152` and `CheckoutLoading`                                                                                                                                                             |

### Medium (M)

| #   | Change                               | Evidence                                                                                                                                         |
| --- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 6   | Add one image resize helper          | Canvas resize code exists 3 times: `CoverPhotoPicker.tsx:21-69`, `PromptPayQrUploader.tsx:~60-100` and `transferSlipImage.ts:33-64`              |
| 7   | Add a `useMyStudio()` hook           | The same `fetchMyStudio()` effect is copied in `HostVerifyPage.tsx:82-130`, `HostStudioProfilePage.tsx:75-122` and `HostListingFormPage.tsx:~93` |
| 8   | Split `BookingPayPage.handleSubmit`  | `BookingPayPage.tsx:363-505` is about 140 lines and handles 5 concerns                                                                           |
| 9   | Reduce page state with flow hooks    | `HostGuestsPage` has 18 `useState` calls and `HostOnboardingPage` has 19. The OTP and error state code is copied across 3 auth pages             |
| 10  | Add shared integration test fixtures | Each file in `tests/integration/` builds the same studio, listing and session setup (for example `t13:61-150`)                                   |

### Larger refactors (L)

| #   | Change                                          | Evidence                                                                                                                                                           |
| --- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 11  | Use one error strategy in services              | Services mix thrown errors, result objects, empty `catch {}` blocks and `console.error`-only handling. The text "Supabase is not configured." is repeated 34 times |
| 12  | Move the live or local data choice out of pages | `isSupabaseConfigured` appears 127 times in `src/pages/`                                                                                                           |
| 13  | Break up the large units                        | `AppStoreContext`, `AuthContext`, `AddWalkInModal.tsx` (700 lines) and long functions such as `updateListingWithSessions` (about 188 lines)                        |

## Detailed findings

### Services (`src/services/`)

1. **Copied helpers (G5, effort S).** The helpers in quick win 1 are copied across services. A fix to the MIME or file name rules must be made in 2 places. Move them to `src/services/_shared/` (`dbJoin.ts`, `uploadUtils.ts`, `notificationOptions.ts`).
2. **Copied notification options code (G5, F1, effort M).**
   - `normalizeNotificationOptions` (`hostGuestsService.ts:213-243`) and `normalizeOptions` (`cancellationService.ts:162-195`) are the same function.
   - The code that picks a notifier is repeated at `cancellationService.ts:352-363` and `462-472`.
   - The first argument has a union type (`EmailTransport | Options | null`) and there is an extra `clientOverride`, so the code needs type checks to tell them apart.
   - Fix: add one `resolveNotifier(client, opts)` that takes a single options object.
3. **Inconsistent error handling (effort M to L).**
   - There are about 12 custom `*Result` interfaces. Other functions throw (`bookingsService.ts:605`, `hostListingsService.ts:215`).
   - Some errors are silently swallowed (`listingQuery.ts:111/129`, `slipCheckService.ts:24/64`) or only logged (`hostGuestsService.ts:465`).
   - Fix: use one shared `Result<T>` type and one `requireClient()`, and migrate one service at a time.
4. **Long functions (F3, G30, G34, effort L).**
   - `updateListingWithSessions` at `hostListingsService.ts:854-1041` (about 188 lines).
   - `submitStudioVerification` at `studioService.ts:613-754`.
   - `mapDbBookingToLiveBooking` at `bookingsService.ts:415-549`.
   - `createListingWithSessions` at `hostListingsService.ts:732-852`.
   - Fix: extract `requireOwnedStudio`, `insertListingWithUniqueSlug` and `insertSessionsOrRollback`, and split the mapper.
5. **Duplicated cancel flows (G5, effort S to M).** `guestCancelBooking` and `hostCancelSession` (`cancellationService.ts:325-380` and `428-494`) repeat the RPC, notify and error steps. Extract `toNotifyPayload()` and `notifySafely()`.
6. **Unchecked casts at the Supabase boundary (effort M).** There are 21 `as unknown as` casts in `src/services/`. Wrap the RPC and select calls in typed functions that cast and validate once.
7. **Mixed concerns in one file (SRP, effort M).** `bookingsService.ts` mixes display formatting with data access. `studioService.ts:136-276` builds HTML emails next to database calls. Move these into `bookingDisplay.ts` and `hostVerificationEmail.ts`.
8. **Naming (effort S).** Three different functions are named `resolveClient` or `resolveClientArg`. `listingPrefetch.ts:26` and `slipCheckService.ts:7` each define a different `Result` type. `cancellationService.ts:379` says "Host cancellation email failed" in the guest cancellation path.

### Pages (`src/pages/`)

1. **`BookingPayPage` does too much (SRP, G6, effort M).**
   - `handleSubmit` (lines 363-505) handles sign-in, free listings, validation, the Supabase flow and the local fallback.
   - The page has 12 `useState` and 4 `useEffect` calls.
   - Fix: extract `submitLiveBooking`, `submitLocalBooking`, `validatePayInputs` and a `useSlipUpload()` hook.
2. **Copied studio loader (G5, effort M).** This is quick win 7. `HostVerifyPage.tsx:132-136` also copies the database studio into local state, which is unnecessary. Add `useMyStudio()`.
3. **`HostGuestsPage` holds too much state (SRP, effort M).** It has 18 `useState` calls (lines 61-82) for 3 modal flows. The handlers at lines 181-295 repeat the same set busy, call, toast and reload steps. `guestName?.trim() || 'Guest'` appears 6 times. Extract the flow hooks, a `runHostAction()` helper and a `displayGuestName()` helper.
4. **Copied loading screens (G5, effort S).** This is quick win 5.
5. **`HostOnboardingPage` does too much (SRP, G6, effort L).**
   - It has 19 `useState` calls and mixes 4 concerns: the wizard, the form, OTP sign-in and submit.
   - The hydration effects at lines 89-125 need `hydrated*Ref` guards to avoid running again.
   - Fix: extract `useStudioOnboardingForm()` and `useEmailOtpAuth()`.
6. **Sign-in code copied 3 times (G5, effort M).** `LoginPage.tsx:135-193`, `OnboardingPage.tsx:96-230` and `HostOnboardingPage.tsx` repeat the OTP and error handling. Add `useAuthFormState()` and `useEmailOtp()`.
7. **One very large render block (G6, effort M).** `HostVerifyPage.tsx` returns about 470 lines of JSX (lines 243-714), and its `summary` memo builds the view model inside the component. Move `buildStudioSummary()` to `utils/studioApplicationDisplay.ts` and split the JSX by status. `HostStudioProfilePage.tsx` (835 lines) has the same problem.
8. **Pages choose between live and local data (G6, effort L).** `isSupabaseConfigured` appears 127 times in pages. Move that choice into data hooks, starting with `useBooking(id)`.

### Components, store, utils and lib

1. **Image resizing copied 3 times (G5, effort M).** This is medium change 6. Add `utils/imageResize.ts` with `resizeImageToJpeg(file, { maxDimension, quality, as })`.
2. **Party summary formatter copied 3 times (G5, effort S).** This is quick win 3.
3. **`AuthContext` does too much (SRP, effort M).**
   - The file is 440 lines and has 11 actions.
   - It queries `profiles` and `studios` directly (lines 67-73), which breaks the rule that pages and contexts do not access storage directly.
   - Its context interface has 23 members.
   - Fix: move persistence into `services/` and sign-in actions into `useAuthActions`.
4. **`AppStoreContext` holds too much (SRP, effort L).** It has about 12 state or ref hooks and 6 effects. Extract `usePublicListings` and an analytics consent hook, so that the provider only combines them.
5. **`AddWalkInModal` does too much (SRP, F1, effort M).** The file is 700 lines. A `useSupabaseRpc` flag at line 39 switches between 2 code paths. Extract `useWalkInForm()`, the subcomponents and a single `submitWalkIn` function.
6. **`GuestRowCard` derives status inline (SRP, G30, effort M).**
   - Lines 83-113 compute about 15 status booleans.
   - The `isHostGuestBooking` check at line 75 only calls another function, so it can go.
   - Fix: add `deriveGuestStatus(booking)` in `utils/guestBookingStatus.ts` that returns a single status value, and move the reject form into its own `RejectReasonForm` component.
7. **Formatting helpers in the wrong places (G6, effort S to M).**
   - `formatPrice` lives in mock data (`data/listings`).
   - `formatNextSessionLabel` lives in the store (`store/hostListing.ts:43`).
   - `GuestRowCard.tsx:67` uses the browser locale.
   - `bookingNotifications.ts:~84` formats THB by hand.
   - `SessionBuilder.tsx:45` has its own `toIsoDate`.
   - Fix: add `utils/format.ts` with `formatThb`, `formatDate`, `formatTime` and `toIsoDate`, each with an explicit locale.
8. **Naming and magic numbers (effort S).** `Brand.tsx` (573 lines) holds the logo and 2 large illustrations, so split out `Illustrations.tsx`. `CoverPhotoPicker.tsx:360` hard-codes `width={1200}`.

### Worker (`worker/`)

1. **Resend calls not wrapped (G5, boundaries, effort S).** This is quick win 2.
2. **`processSlipCheck` does too much (SRP, G30, effort M).** `slipCheck.ts:403-555` (about 150 lines) handles idempotency, path safety, target lookup, the claim, verification and 3 outcome paths. Extract `replayRecordedResult`, `loadPromptpayTarget` and `handleOutcome`.
3. **Handlers mix authorization and I/O (SRP, G28, effort M).**
   - `handleBookingLifecycle` (`bookingLifecycle.ts:293-413`) has its authorization in a nested ternary at lines 359-368.
   - `handleHostVerification` (`hostVerification.ts:176-320`) has the same structure.
   - Fix: extract a pure `canTrigger(event, roles)` and `loadBookingContext()`.
4. **Inconsistent error responses (G5, effort S).**
   - Error bodies come in 3 shapes: `{ ok: false, error }`, `{ error }` and `{ sent: false, mode, error }`.
   - The same 403 response is built by hand 4 times.
   - Fix: add `worker/http.ts` with `forbidden()` and `apiError()`, and derive the event list from a `const` tuple so the type and the list stay in sync.
5. **Two near-identical functions in `buildEmail` (effort S).** `toHost` and `toGuest` (`bookingLifecycle.ts:156-177`) are almost the same and take 4 positional strings each. Replace them with one `to(recipient, opts)`.

### Tests

1. **Copied fixture setup (clean tests, effort M).** Each integration file builds the same studio, listing and session setup. Date helpers are copied in `t7:44`, `t9:21` and `t15:10`. Add `tests/integration/helpers/fixtures.ts`.
2. **Tests check several behaviors at once (F.I.R.S.T., effort M).**
   - `t8-cancellations-refunds.test.ts:339`, `:462` and `:574` are each about 120 lines and check 4 or 5 behaviors.
   - Some tests in t6, t7 and t8 seem to depend on data left by earlier tests. This was not fully confirmed.
   - Fix: write one `it` per behavior, with fresh setup for each test.
3. **No coverage tool (T, effort S for the tool, M for the tests).** This is quick win 4.
