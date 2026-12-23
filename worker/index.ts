import { app } from './api';
import { fetchAppShell, isFilePath, missingFileResponse } from './appShell';
import { INGEST_PREFIX, handleIngestRequest } from './ingest';
import {
  DISCOVER_PATH,
  handleDiscoverRequest,
  handleWelcomeRequest,
} from './discover';
import { reportError } from './errorTracking';
import { LISTINGS_PREFIX, handleListingRequest } from './listing';
import { requestIdFor, runWithRequestId } from './requestId';
import { handleSlipCheckBatch, type SlipCheckMessage } from './slipCheck';
import type { Env } from './types';

const API_PREFIX = '/api/';

function route(req: Request, env: Env, ctx: ExecutionContext) {
  const { pathname } = new URL(req.url);
  if (pathname.startsWith(INGEST_PREFIX)) {
    return handleIngestRequest(req);
  }
  if (pathname === '/') {
    return handleWelcomeRequest(req, env, ctx);
  }
  if (pathname === DISCOVER_PATH) {
    return handleDiscoverRequest(req, env, ctx);
  }
  if (pathname.startsWith(LISTINGS_PREFIX)) {
    return handleListingRequest(req, env, ctx);
  }
  if (pathname.startsWith(API_PREFIX)) {
    return app.fetch(req, env, ctx);
  }
  // Everything else reached the Worker because no static asset matched: a missing file or a client route.
  return isFilePath(pathname) ? missingFileResponse() : fetchAppShell(req, env);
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
