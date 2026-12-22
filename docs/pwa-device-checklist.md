# PWA device checklist

Run this list on a real phone before a release that changes the service worker, the manifest or push. The automated checks in `tests/e2e/pwa*.spec.ts` and the smoke check after a deploy cover the files and the logic. Only a phone shows the install flow, the notch, the keyboard and a real push.

**Devices.** One iPhone with iOS 16.4 or later (Safari, Home Screen app) and one Android phone (Chrome). Use the dev environment first, then production after a release.

**Test accounts.** One Guest account with a confirmed Booking that has a Ticket. One Host account that owns the Listing of that Booking. Keep the Host's phone or a second device ready for the push steps.

**How to read it.** Each step has an action and an expected result. Mark each as pass or fail for iOS and Android. On a fail, write the step number, the phone and what you saw in the issue or PR.

## 1. Install

| #   | Step                                                                                                                                            | Expected result                                                                                                                                      |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.1 | **Android.** Open the app in Chrome. Finish a Booking, or open the menu and tap the install item.                                               | The install card or item appears. Chrome shows its own install dialog. After Install, the app icon is on the home screen.                            |
| 1.2 | **iOS.** Open the app in Safari. Open the menu and tap the install item, then follow the guide sheet: Share, then Add to Home Screen, then Add. | The guide sheet shows text steps. The icon with the correct name (`Goooodstuff` or `Goooodstuff Dev`) is on the home screen and is not a blank tile. |
| 1.3 | Look at the icon on the home screen.                                                                                                            | The icon is sharp and not cropped. On Android the maskable icon fills the shape.                                                                     |
| 1.4 | **Both.** Open the app inside the LINE app browser and try to install.                                                                          | The sheet says to open the page in a browser. It does not show a broken install button.                                                              |

## 2. Launch and safe areas

| #   | Step                                                                                | Expected result                                                                              |
| --- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 2.1 | Open the installed app from the home screen icon.                                   | It opens on `/discover` with no browser bar. No install card shows inside the installed app. |
| 2.2 | Look at the top and bottom edges on `/discover`, a Listing, `/profile` and `/host`. | No text or button sits under the notch, the status bar or the home indicator.                |
| 2.3 | Rotate to landscape and back.                                                       | The content stays inside the safe areas. Nothing is cut off.                                 |
| 2.4 | Scroll a long page (Discover, then a Listing).                                      | The bottom bar and the buttons stay reachable above the home indicator.                      |

## 3. Keyboard and forms

| #   | Step                                                       | Expected result                                                                                     |
| --- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 3.1 | Tap each field in sign in and in the Booking contact step. | The page does not zoom in on iOS. The focused field and its button stay visible above the keyboard. |
| 3.2 | Close the keyboard.                                        | The layout returns with no gap and no horizontal scroll.                                            |

## 4. Way back

| #   | Step                                                                                                                | Expected result                                                                                   |
| --- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 4.1 | From Discover open a Listing, then the Booking steps. Go back with the app back control and the phone back gesture. | Each back goes to the screen before it. It never loops between the Listing and the Booking steps. |
| 4.2 | Open a Ticket from `/bookings` and go back.                                                                         | You return to `/bookings`.                                                                        |
| 4.3 | Close the app from the app switcher and open it again.                                                              | It opens on `/discover` and keeps the signed-in state.                                            |

## 5. Sign in

| #   | Step                                                                                                     | Expected result                                                                                               |
| --- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 5.1 | In the installed app, sign in with a password.                                                           | You land signed in and stay inside the installed app.                                                         |
| 5.2 | Sign in with Google or an email link. On iOS the link opens Safari, so open the app again.               | Note the result. If the session does not carry into the installed app, record it: iOS keeps separate storage. |
| 5.3 | Close and reopen the app.                                                                                | The session is still there.                                                                                   |
| 5.4 | Sign out. Tap Forgot password?, enter the email, type the code from the email and choose a new password. | You land signed in and never leave the installed app. The new password works at the next sign-in.             |

## 6. Offline Ticket

| #   | Step                                                                                                | Expected result                                                                                                                                                                                                                                          |
| --- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 6.1 | Online, sign in and open the Ticket of a confirmed Booking once. Wait for it to load fully.         | The Ticket shows the code and the QR. The app saves a copy on the phone.                                                                                                                                                                                 |
| 6.2 | Turn on airplane mode. Close the app from the app switcher and open it again. Open the same Ticket. | The Ticket opens with the same code and QR. A notice says "Saved copy, updated" with the Bangkok time of the last save. The meeting point map link and the Host Contact show. The Guest's own note, name, contact and Transfer Slip are not in the copy. |
| 6.3 | Offline, open a Ticket that you did not open before.                                                | The screen says "You're offline" and "Connect to the internet to load" the page, with a Try again button. It shows no blank screen and no browser error.                                                                                                 |
| 6.4 | Offline, open `/discover` and `/bookings`.                                                          | A banner says "You're offline. Actions that need the internet are paused." The pages open. A page that has no saved data shows the "You're offline" screen with Try again. The browser's "no internet" page never shows.                                 |
| 6.5 | Tap Try again while still offline, then turn airplane mode off.                                     | While offline, Try again keeps the offline screen. After reconnect the banner goes away within a few seconds and fresh data loads without a manual reload.                                                                                               |

## 7. Offline messages

| #   | Step                                                                                         | Expected result                                                                                                                                                                                  |
| --- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 7.1 | Offline, open the payment step and the Slip upload, and open the cancel dialog of a Booking. | The pay button, the Slip check button and the cancel button are disabled. Anything you typed or chose stays. If the connection drops during a Slip upload, the Slip stays and the submit pauses. |
| 7.2 | Go back online and send again.                                                               | The action works once. A lost answer to the create-Booking call never makes a second Booking.                                                                                                    |

## 8. Update

| #   | Step                                                                                                                  | Expected result                                                                 |
| --- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 8.1 | Install a build. Deploy a newer build. Open the installed app and use it for a minute, or close it and open it again. | The message "New version available" appears with an Update button.              |
| 8.2 | Tap Update.                                                                                                           | The app reloads once on the same screen with the new version. It does not loop. |
| 8.3 | Repeat 8.1, then go to the payment step before the message shows.                                                     | The message waits until you leave the payment step.                             |

## 9. Push (needs the VAPID settings of the environment)

Automated in `tests/e2e/push-opt-in.spec.ts` with a fake push service: the Profile switch, the card after a Booking, sign-out cleanup and the blocked state. Only a phone shows the real system prompt and a real delivery.

| #   | Step                                                                                                                                                                             | Expected result                                                                                                                                                                                                                                                         |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 9.1 | **iOS, in Safari (not installed).** Sign in and open `/profile`.                                                                                                                 | The Notifications row says to add Goooodstuff to the home screen first. The switch does not turn on.                                                                                                                                                                    |
| 9.2 | **iOS, installed app.** In `/profile`, turn on the "Notifications on this device" switch and accept the system prompt.                                                           | The switch shows on. The row says you get a message when a booking changes.                                                                                                                                                                                             |
| 9.3 | **Android.** In `/profile`, turn on the switch and accept the prompt.                                                                                                            | The switch shows on.                                                                                                                                                                                                                                                    |
| 9.4 | Finish a Booking. Look for the "Turn on notifications" card. Close it.                                                                                                           | The card shows only while push is off and no install card shows with it. After Close it does not return for 30 days.                                                                                                                                                    |
| 9.5 | **App closed.** Close the app. From the Host account, approve a paid Booking of this Guest on the Guest List.                                                                    | A notification titled "Booking confirmed" arrives within a minute. Its text is the Listing title, then " · ", then the Session time in Bangkok, like "Pottery class · Sat, 2 Jan, 10:00". It has no Guest name, amount or contact. Tap it: the app opens on the Ticket. |
| 9.6 | **App open.** Keep the app open on `/discover`. From the Host account, reject a Transfer Slip of this Guest.                                                                     | A notification titled "Transfer Slip rejected" shows with the same kind of text. It shows once, and a second event for the same Booking replaces it. Tap it: the app opens on the Ticket.                                                                               |
| 9.7 | Sign in as the Host on a second phone with push on. As the Guest, upload a Transfer Slip. Then turn the switch off on the Guest phone and have the Host approve another Booking. | The Host phone gets "Transfer Slip to review". Tap it: the app opens the Guest List of that Listing. The Guest phone gets no notification after the switch is off.                                                                                                      |
| 9.8 | In the phone settings, block notifications for the app. Open `/profile`.                                                                                                         | The row says "Notifications are blocked for this app" and shows how to allow them.                                                                                                                                                                                      |

## 10. Sign out and uninstall

| #    | Step                                                                                            | Expected result                                                                                       |
| ---- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 10.1 | Sign out in `/profile`. Turn on airplane mode and open the Ticket URL you opened before.        | The saved copy is gone: no code and no QR show. The offline screen or a sign-in prompt shows instead. |
| 10.2 | Sign in as another account on the same phone. Check `/bookings`.                                | You see only the new account's Bookings. No push goes to the old account.                             |
| 10.3 | **Android.** Press and hold the icon, then Uninstall. **iOS.** Press and hold, then Remove App. | The icon is gone. Opening the site in the browser still works.                                        |
| 10.4 | Install the app again and open it.                                                              | It starts clean, with no old Ticket and no old session.                                               |

## After the run

Post the results in the PR or issue: the phones and OS versions, the build or release tag, and every step that failed. If a bad service worker is live on a phone, follow `docs/pwa-off-switch.md`.
