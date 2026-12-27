import { app } from './api';
import { isAppRoute } from './appRoutes';
import {
  asNotFound,
  fetchAppShell,
  isFilePath,
  missingFileResponse,
} from './appShell';
import { INGEST_PREFIX, handleIngestRequest } from './ingest';
import {
  DISCOVER_PATH,
  handleDiscoverRequest,
  handleRootRequest,
  plainRequest,
} from './discover';
import { reportError } from './errorTracking';
import { LISTINGS_PREFIX, handleListingRequest } from './listing';
import { requestIdFor, runWithRequestId } from './requestId';
import { withRobotsRule } from './robots';
import {
  ROBOTS_PATH,
  SITEMAP_PATH,
  handleRobotsTxtRequest,
  handleSitemapRequest,
} from './sitemap';
import { handleSlipCheckBatch, type SlipCheckMessage } from './slipCheck';
import { STUDIOS_PREFIX, handleStudioRequest } from './studio';
import type { Env } from './types';

// Cloudflare finds the Durable Object class by this export
export { TaskRunner } from './taskRunner';

const API_PREFIX = '/api/';

async function route(req: Request, env: Env, ctx: ExecutionContext) {
  const { pathname } = new URL(req.url);
  if (pathname.startsWith(INGEST_PREFIX)) {
    return handleIngestRequest(req);
  }
  if (pathname === '/') {
    return handleRootRequest(req, env, ctx);
  }
  if (pathname === DISCOVER_PATH || pathname === `${DISCOVER_PATH}/`) {
    return handleDiscoverRequest(req, env, ctx);
  }
  if (pathname.startsWith(LISTINGS_PREFIX)) {
    return handleListingRequest(req, env, ctx);
  }
  if (pathname.startsWith(STUDIOS_PREFIX)) {
    return handleStudioRequest(req, env, ctx);
  }
  if (pathname === SITEMAP_PATH) {
    return handleSitemapRequest(req, env);
  }
  if (pathname === ROBOTS_PATH) {
    return handleRobotsTxtRequest(req, env);
  }
  if (pathname.startsWith(API_PREFIX)) {
    return app.fetch(req, env, ctx);
  }
  // Everything else reached the Worker because no static asset matched: a missing file or a client route.
  if (isFilePath(pathname)) return missingFileResponse();
  const reads = req.method === 'GET' || req.method === 'HEAD';
  return !reads || isAppRoute(pathname)
    ? fetchAppShell(req, env)
    : asNotFound(await env.ASSETS.fetch(plainRequest(req)));
}

export default {
  fetch: (req, env, ctx) =>
    runWithRequestId(requestIdFor(req), async () => {
      try {
        return withRobotsRule(req, env, await route(req, env, ctx));
      } catch (error) {
        reportError(env, ctx, error);
        throw error;
      }
    }),
  queue: (batch: MessageBatch<SlipCheckMessage>, env, ctx) =>
    handleSlipCheckBatch(batch, env, ctx),
} satisfies ExportedHandler<Env, SlipCheckMessage>;
