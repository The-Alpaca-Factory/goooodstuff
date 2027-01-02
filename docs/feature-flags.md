# Feature flags

Flags come from PostHog and are evaluated on the Worker only (`docs/adr/0018-feature-flags-evaluated-on-the-worker.md`). The browser reads them from `GET /api/flags`.

| Flag                 | Gates                                                                                                                     | Targeting                  |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `facebook-sign-in`   | The Facebook sign-in button (#756) and Connect in My Profile (#770).                                                      | `environment = dev` (#755) |
| `line-sign-in`       | The LINE sign-in button (#756) and Connect in My Profile (#770).                                                          | `environment = dev` (#755) |
| `ai-schedule-import` | The AI Schedule Importer (#589, #590).                                                                                    | `environment = dev`        |
| `slip-check`         | Slip Check (ADR 0011), evaluated for the Guest. Off, or PostHog down, means the Host reviews the slip.                    | `environment = dev` (#586) |
| `venue-pin`          | The venue map, pasted Google Maps links and Overture place search for Hosts (ADR 0025), also in the Studio address field. | `environment = dev`        |

A sign-in flag only hides a button: Supabase decides if a provider works. A signed-out Visitor reads it, so its release condition must match on `environment` only. A device remembers the last answer, so after a flag is turned off it can show the button for one more visit to a sign-in screen. To stop a provider at once, turn it off in Supabase.

`venue-pin` does not gate the migration or the public `places` Storage bucket, which holds only open data. Run `bun run load:places` in an environment before you turn the flag on there. Turning it off keeps the saved pins.

## Add a flag

1. Add the key to `FEATURE_FLAG_KEYS` in `shared/lib/featureFlags.ts`. Use kebab-case named after the feature. A flag for a feature that uses AI starts with `ai-`, for example `ai-schedule-import`.
2. In PostHog, create a boolean flag with the same key. Add a release condition on the person property `environment`: `dev` to turn it on in dev, `production` for production. Leave production out until the feature is ready. To try it with chosen Hosts, add a condition on the property `distinct_id` (their user UUIDs) together with `environment`. PostHog adds the request distinct id to the person properties, so no person profile is needed.
3. In a component, read it with `useFeatureFlag('ai-schedule-import')`. It is `false` while loading and on any error, so render the flagged UI only when it is `true`.
4. On the Worker, check it again before doing the work: `(await evaluateFlags(env, ctx, userId))['ai-schedule-import']`. Return 404 when it is off, so a hidden button cannot be bypassed.

## Local runs and E2E

Without `POSTHOG_KEY` every flag is off. To force one on, set `FLAG_OVERRIDES` in `.dev.vars`, for example `FLAG_OVERRIDES=ai-schedule-import=true`. Separate several flags with commas. The Worker ignores it when `ENVIRONMENT` is `production`.

## Remove a flag

When a feature is on for everyone in production, delete the checks, remove the key from `FEATURE_FLAG_KEYS`, then delete the flag in PostHog.
