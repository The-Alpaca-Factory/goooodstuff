---
status: accepted
---

# The Worker Puts the First Discover Cards in the HTML

The `/discover` LCP image is a listing photo, so it could only paint after the JS bundle had loaded and React had rendered the card (about 3 s on mobile, #252). Client-side changes cannot move that floor. We now run the Worker first for `/discover` (ADR 0008 allowed Worker routes next to the SPA): it reads `index.html` from the assets binding, fetches the published card rows from Supabase with the anon key (same query as the client, so RLS applies), and uses `HTMLRewriter` to write static markup for the first two cards into `#root` plus the rows into a `<script type="application/json">` data block. React replaces the markup with `createRoot`, reads the rows from the data block instead of fetching, and removes the early fetch script of #241 from that response. On any error, timeout (300 ms), empty result or render failure, the plain `index.html` is served unchanged. The rows are cached for 60 seconds in isolate memory and in the Cache API, which is a no-op on `workers.dev`.

We chose this over full SSR with hydration (high cost: router, store and auth are not SSR-safe) and over build-time pre-rendering (the cards come from live data, so the image would still not be in the HTML). The price is a second copy of the first screen: `worker/discoverMarkup.ts` is a string template of `DiscoverScreen`, and `tests/unit/worker/discoverMarkup.test.ts` renders the React tree and fails when the two differ, so a change to that screen needs the template updated. The default state is assumed (Top rated sort, no filters), so a signed-in user whose profile sorts by "For you" sees a reorder when React takes over.
