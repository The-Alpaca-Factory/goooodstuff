import { app } from './api';
import { INGEST_PREFIX, handleIngestRequest } from './ingest';
import { DISCOVER_PATH, handleDiscoverRequest } from './discover';
import { reportError } from './errorTracking';
import { LISTINGS_PREFIX, handleListingRequest } from './listing';
import { requestIdFor, runWithRequestId } from './requestId';
import { handleSlipCheckBatch, type SlipCheckMessage } from './slipCheck';
import type { Env } from './types';

function route(req: Request, env: Env, ctx: ExecutionContext) {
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
  // Only /api/*, /discover, /listings/* and /ingest/* reach the Worker (run_worker_first), so this is the API.
  return app.fetch(req, env, ctx);
}

export default {
  fetch: (req, env, ctx) =>
    runWithRequestId(requestIdFor(req), async () => {
      try {
        return await route(req, env, ctx);
      } catch (error) {
        reportError(env, ctx, error);
        throw error;
      }
    }),
  queue: (batch: MessageBatch<SlipCheckMessage>, env, ctx) =>
    handleSlipCheckBatch(batch, env, ctx),
} satisfies ExportedHandler<Env, SlipCheckMessage>;
