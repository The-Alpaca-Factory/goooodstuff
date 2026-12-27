import { reportError } from './errorTracking';
import { apiError } from './http';
import { log } from './log';
import { currentRequestId } from './requestId';
import type { TaskName, TaskRunner } from './taskRunner';
import type { Env } from './types';

type TaskRunnerNamespace = Pick<
  DurableObjectNamespace<TaskRunner>,
  'getByName'
>;

// Passes the request on without reading its body, so this Worker stays within 10 ms of CPU (ADR 0024)
export async function runTask(
  task: TaskName,
  req: Request,
  userId: string,
  env: Env,
  ctx: unknown,
): Promise<Response> {
  // Only these headers go on, so a browser can never name the User
  const headers = new Headers({
    'Content-Type': req.headers.get('Content-Type') ?? '',
    'X-Task-User': userId,
    'X-Request-Id': currentRequestId() ?? crypto.randomUUID(),
  });
  const stubCode = req.headers.get('X-Stub-Schedule');
  if (stubCode) headers.set('X-Stub-Schedule', stubCode);
  try {
    const { TaskRunner: runners } = (
      ctx as { exports: { TaskRunner: TaskRunnerNamespace } }
    ).exports;
    const target = new Request(`https://task-runner/${task}`, req);
    const res = await runners
      .getByName(`${task}:${userId}`)
      .fetch(new Request(target, { headers }));
    // A fetched response has read-only headers
    return new Response(res.body, res);
  } catch (error) {
    // The object is down, or its daily free allowance is used up
    if (!req.signal.aborted) {
      log('error', 'task runner failed', {
        task,
        errorName: error instanceof Error ? error.name : 'unknown',
      });
      reportError(env, ctx as ExecutionContext | undefined, error);
    }
    return apiError('unavailable', 503);
  }
}
