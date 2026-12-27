import { TaskRunner } from '../../../worker/taskRunner';
import type { Env } from '../../../worker/types';

type Runner = { fetch(req: Request): Promise<Response> };

// An execution context whose ctx.exports.TaskRunner runs the real class in Node
export function contextWithTaskRunner(
  env: Env,
  { runner, names = [] }: { runner?: Runner; names?: string[] } = {},
) {
  const ctx = {
    waitUntil: () => {},
    passThroughOnException: () => {},
    props: {},
    exports: {
      TaskRunner: {
        getByName: (name: string) => {
          names.push(name);
          return runner ?? new TaskRunner(ctx as never, env);
        },
      },
    },
  };
  return ctx as never;
}
