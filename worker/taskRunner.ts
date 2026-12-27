import { DurableObject } from 'cloudflare:workers';
import { reportError } from './errorTracking';
import { apiError } from './http';
import { errorFields, log } from './log';
import { runWithRequestId } from './requestId';
import { scheduleImportTask } from './routes/scheduleImport';
import { serviceClientFactory } from './serviceClient';
import type { Env, RouteContext } from './types';

type TaskContext = Pick<
  RouteContext,
  'env' | 'userId' | 'createServiceClient' | 'waitUntil'
>;

const TASKS = {
  'schedule-import': scheduleImportTask,
} satisfies Record<
  string,
  (req: Request, ctx: TaskContext) => Promise<Response>
>;

export type TaskName = keyof typeof TASKS;

const isTask = (name: string): name is TaskName => Object.hasOwn(TASKS, name);

// For work that needs more CPU than Workers Free gives a request (ADR 0024). It never uses its storage.
// Only runTask calls it, after the Worker has checked the User.
export class TaskRunner extends DurableObject<Env> {
  async fetch(req: Request): Promise<Response> {
    const task = new URL(req.url).pathname.slice(1);
    const userId = req.headers.get('X-Task-User');
    if (!isTask(task) || !userId) return apiError('Unknown task', 404);
    const requestId = req.headers.get('X-Request-Id') ?? crypto.randomUUID();
    return runWithRequestId(requestId, async () => {
      try {
        return await TASKS[task](req, {
          env: this.env,
          userId,
          createServiceClient: serviceClientFactory(this.env),
          waitUntil: (promise) => this.ctx.waitUntil(promise),
        });
      } catch (error) {
        log('error', 'unhandled task error', { task, ...errorFields(error) });
        reportError(this.env, this.ctx, error);
        return apiError('Internal error', 500);
      }
    });
  }
}
