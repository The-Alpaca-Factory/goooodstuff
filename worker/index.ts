import { handleApiRequest } from './api';
import { jsonResponse } from './http';
import { errorFields, log } from './log';
import type { Env } from './types';

export default {
  async fetch(req, env) {
    try {
      return await handleApiRequest(req, env);
    } catch (err) {
      log('error', 'unhandled api error', {
        path: new URL(req.url).pathname,
        ...errorFields(err),
      });
      return jsonResponse({ error: 'Internal error' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
