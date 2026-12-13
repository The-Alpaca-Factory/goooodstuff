import { vi } from 'vitest';
import type { DbClient } from '../../../src/lib/supabase';

export type Outcome = { data: unknown; error: unknown };
export type RecordedCall = {
  target: string;
  ops: Array<[string, unknown[]]>;
};

export const ok = (data: unknown = null): Outcome => ({ data, error: null });
export const fail = (message: string, code?: string): Outcome => ({
  data: null,
  error: code ? { message, code } : { message },
});

// Records every from() and rpc() call with its chained operations, in creation order.
export function recordingClient(
  respond: (call: RecordedCall) => Outcome | undefined,
  userId: string | null = 'u1',
) {
  const calls: RecordedCall[] = [];
  const start = (prefix: string) => (name: string) => {
    const call: RecordedCall = { target: `${prefix}${name}`, ops: [] };
    calls.push(call);
    const proxy: unknown = new Proxy(
      {},
      {
        get(_t, prop) {
          if (prop === 'then') {
            return (resolve: (v: Outcome) => unknown) =>
              resolve(respond(call) ?? ok());
          }
          return (...args: unknown[]) => {
            call.ops.push([String(prop), args]);
            return proxy;
          };
        },
      },
    );
    return proxy;
  };
  const rpcCalls = start('rpc:');
  const client = {
    from: vi.fn(start('from:')),
    rpc: vi.fn((name: string, args: unknown) => {
      const proxy = rpcCalls(name);
      calls[calls.length - 1].ops.push(['args', [args]]);
      return proxy;
    }),
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: {
          session: userId ? { user: { id: userId, email: 'u@x.co' } } : null,
        },
        error: null,
      }),
    },
  } as unknown as DbClient;
  return { client, calls };
}
