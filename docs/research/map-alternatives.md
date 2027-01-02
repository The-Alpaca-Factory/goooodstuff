# Google Maps alternatives with type-to-search places

Researched 2027-01-02. Decision: ADR 0025, which also reads the pin from a pasted Google Maps link. Prices and terms are from the providers' own pages on that day.

## Recommendation

1. **Place search:** load the Bangkok part of [Overture Maps Places](https://docs.overturemaps.org/guides/places/) into files in Supabase Storage and search them as the Host types. No API key and no fee per search, and we may store the results.
2. **Map, only if product wants one:** [MapLibre GL JS](https://maplibre.org/) with [OpenFreeMap](https://openfreemap.org/) tiles.
3. **Directions:** keep "Open in Google Maps", but build the link from the chosen place. Such links [need no key and no billing account](https://developers.google.com/maps/documentation/urls/get-started).

If we do not want to own the data, test Longdo Map next. Its free plan is large and its data is Thai-first, but its terms on stored results need a written answer first.

## What the app does today

- No map and no Google API. A Listing stores a venue name (`meetingPoint`) and, optionally, a Google Maps link. The app shows the link as a button.
- The wizard's venue field (`StepMeetingPoint.tsx`) was plain text.
- The Studio profile's address field did search, on the public Nominatim server. Its policy forbids that, and our Content Security Policy does not allow the request, so only a built-in list of neighborhoods could appear in a deployed app.
- Listings had no coordinates.
- #926 puts a real map and place search out of scope, and records that P0 has no map preview. Place search needs a new issue.

## Test: pins in Google Maps short links

Of 128 public `maps.app.goo.gl` links found on GitHub, 122 still worked and 107 of those (88%) held the exact pin in their first redirect. Most of the others held only a name and address, as a share from the phone app does.

## Options for place search

| Option                       | Search as you type                                                                   | Cost                                                                                                                                          | May we store the chosen place?                                                                              | Main problem                                                                                  |
| ---------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **Overture in Supabase**     | Yes, we build it                                                                     | No fee; about 76 MB of Storage (139 MB as a database table)                                                                                   | Yes: [CDLA Permissive 2.0, Apache 2.0 or CC0](https://docs.overturemaps.org/attribution/) by source         | We load updates and tune ranking. Weak on streets                                             |
| **Longdo Map**               | [Yes, `suggest`](https://map.longdo.com/docs/v2/javascript/search/search-webservice) | [Free to 100,000 service calls a month, 5,000 a day, 60 a minute](https://map.longdo.com/products/pricing); then ฿8,250 a month               | Unclear: [terms](https://map.longdo.com/api/terms/?locale=en) limit content to display inside the service   | 60 calls a minute is low for typing; storage terms                                            |
| **Geoapify**                 | [Yes](https://apidocs.geoapify.com/docs/geocoding/address-autocomplete/)             | [3,000 credits a day free, 1 per call](https://www.geoapify.com/pricing/); then $59 a month                                                   | [Yes](https://www.geoapify.com/geocoding-api/)                                                              | Its Places data is OpenStreetMap, so expect similar gaps to Photon. Attribution link required |
| **Photon, public server**    | [Yes](https://photon.komoot.io/)                                                     | Free                                                                                                                                          | Yes, with [OpenStreetMap credit (ODbL)](https://www.openstreetmap.org/copyright)                            | Heavy use is throttled, no availability promise. Misses small studios                         |
| **Mapbox Search Box**        | Yes                                                                                  | [500 sessions a month free, then $3 per 1,000](https://www.mapbox.com/pricing.md)                                                             | [No](https://docs.mapbox.com/help/getting-started/search/)                                                  | We must store the venue                                                                       |
| **Google Places** (baseline) | Yes                                                                                  | [10,000 autocomplete calls a month free, then $2.83 per 1,000](https://developers.google.com/maps/billing-and-pricing/pricing); needs billing | Only `place_id`; [coordinates for 30 days](https://cloud.google.com/maps-platform/terms/maps-service-terms) | Results may not be used with a non-Google map                                                 |

Ruled out:

- **Public Nominatim:** its policy [forbids autocomplete](https://operations.osmfoundation.org/policies/nominatim/).
- **Stadia Maps:** the free plan [bans commercial use](https://stadiamaps.com/pricing/), and storing results needs the $80 plan.
- **MapTiler:** the free plan is for [testing and non-commercial use](https://www.maptiler.com/cloud/pricing/); then $30 a month.
- **LocationIQ:** the free plan allows only [2 requests a second](https://locationiq.com/pricing), shared by all Hosts.

HERE was not assessed: its pricing page did not load.

## Test: 25 Bangkok searches

Both sources got the same 25 searches, in English and Thai. Overture was release 2026-12-16.0, confidence 0.5 or higher, with a simple "contains every word" match ordered by confidence. The list is hand-picked and small, so read it as a direction, not a score.

|                                                                             | Overture                                                | Photon (OpenStreetMap)               |
| --------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------ |
| The place itself in the top 3                                               | 17                                                      | 18                                   |
| Small creative venues: Yarnnakarn, Warin Lab, Tentacles, TCDC, Roots Coffee | 5 of 5                                                  | 0 of 5                               |
| Streets: Song Wat, Thonglor 13, Ekkamai 10                                  | 0 of 3, only shops on or near them                      | 3 of 3 (Ekkamai 10 as its side sois) |
| Typical cause of a miss                                                     | Ranking: shops inside EmQuartier came before EmQuartier | No match at all for the venue        |

The totals are equal, but the misses differ. Ranking by name similarity put a place named "Emquartier" first in a second test. Photon does have TCDC and Roots, but under other names ("ศูนย์สร้างสรรค์งานออกแบบ", "Roots"). It returned nothing useful for Yarnnakarn, Warin Lab and Tentacles, and ranking cannot fix that. "Charmlearn Studio" and "Open House Central Embassy" failed in both, so **typing a venue by hand must stay possible**.

Longdo, Geoapify, Mapbox and Google were not tested, because each needs an account or a key.

## Test: Overture in Postgres

Run in a throwaway local `supabase/postgres` 17 container with `pg_trgm`.

- Greater Bangkok has 603,535 places; 460,257 have confidence 0.5 or higher and a name.
- Table plus indexes: 107 MB in this test, **139 MB** for the final table. The Supabase Free plan has [500 MB per project](https://supabase.com/pricing).
- Specific names, Thai and English: about 1 ms. Broad words ("central", "studio"): 13 to 36 ms. The very common Thai word "ร้าน": 226 ms. These exclude the network.

This table was replaced by files in Supabase Storage, to keep the load off the database: 4,290 files, 76 MB, about 18 kB for each file and 42 kB for the index. Of the same kind of 25 searches, the database's first result was in the first five of the file search for 23, and 400 of 400 full names were found.

Overture itself warns of [duplicates and a high junk rate](https://docs.overturemaps.org/guides/places/), so results need a confidence limit and duplicate removal. Releases are monthly; a refresh every few months is enough.

## Options for the map

| Option                                | Cost                                                                                | Notes                                                                                                                            |
| ------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **MapLibre + OpenFreeMap**            | [Free, no key, commercial use allowed, no request limit](https://openfreemap.org/)  | No uptime promise; it [may stop without notice](https://openfreemap.org/tos/). The style is a URL, so changing provider is small |
| MapLibre + Protomaps on Cloudflare R2 | Storage only                                                                        | We host the tiles. [R2 latency can be 500 ms or more](https://docs.protomaps.com/deploy/cloudflare)                              |
| Longdo tiles                          | [Free to 800,000 map transactions a month](https://map.longdo.com/products/pricing) | [Works in MapLibre](https://map.longdo.com/docs/v2/javascript/map-service/third-party/maplibre)                                  |
| openstreetmap.org tiles               | Free                                                                                | [No SLA; may block without notice](https://operations.osmfoundation.org/policies/tiles/)                                         |

MapLibre's main file is about 270 kB gzipped, plus a worker file. Load it only when a map opens.
