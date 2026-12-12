import { app } from './api';
import { INGEST_PREFIX, handleIngestRequest } from './ingest';
import { DISCOVER_PATH, handleDiscoverRequest } from './discover';
import { LISTINGS_PREFIX, handleListingRequest } from './listing';
import type { Env } from './types';

export default {
  fetch: (req, env, ctx) => {
    const { pathname } = new URL(req.url);
    if (pathname.startsWith(INGEST_PREFIX)) {
      return handleIngestRequest(req);
    }
    if (pathname === DISCOVER_PATH) {
      return handleDiscoverRequest(req, env, ctx);
    }
    if (pathname.startsWith(LISTINGS_PREFIX)) {
      return handleListingRequest(req, env, ctx);
    }
    // Only /api/*, /discover and /listings/* reach the Worker (run_worker_first), so this is the API.
    return app.fetch(req, env, ctx);
  },
} satisfies ExportedHandler<Env>;
