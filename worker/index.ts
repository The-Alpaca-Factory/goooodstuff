import { app } from './api';
import { DISCOVER_PATH, handleDiscoverRequest } from './discover';
import type { Env } from './types';

export default {
  fetch: (req, env, ctx) => {
    const { pathname } = new URL(req.url);
    if (pathname === DISCOVER_PATH) {
      return handleDiscoverRequest(req, env, ctx);
    }
    // Only /api/* and /discover reach the Worker (run_worker_first), so this is the API.
    return app.fetch(req, env, ctx);
  },
} satisfies ExportedHandler<Env>;
