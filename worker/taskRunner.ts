import { DurableObject } from 'cloudflare:workers';
import { apiError } from './http';
import type { Env } from './types';

// For work that needs more CPU than Workers Free gives a request (ADR 0024). It never uses its storage.
export class TaskRunner extends DurableObject<Env> {
  // No task exists yet (#885 adds the first), so every call is refused
  fetch(): Response {
    return apiError('Unknown task', 404);
  }
}
