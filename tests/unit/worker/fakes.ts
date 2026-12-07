import type { SupabaseClient } from '@supabase/supabase-js';
import type { Env, RouteContext } from '../../../worker/types';

type Row = Record<string, unknown>;

// Minimal stand-in for the query builder: select(...).eq(col, val).maybeSingle()
export function fakeClient(tables: Record<string, Row[]>): SupabaseClient {
  return {
    from(table: string) {
      const filters: Array<[string, unknown]> = [];
      const builder = {
        select: () => builder,
        eq: (column: string, value: unknown) => {
          filters.push([column, value]);
          return builder;
        },
        maybeSingle: async () => ({
          data:
            (tables[table] ?? []).find((row) =>
              filters.every(([column, value]) => row[column] === value),
            ) ?? null,
          error: null,
        }),
      };
      return builder;
    },
  } as unknown as SupabaseClient;
}

export function makeContext(options: {
  userId: string;
  userTables?: Record<string, Row[]>;
  serviceTables?: Record<string, Row[]> | null;
  env?: Partial<Env>;
  fetchImpl?: typeof fetch;
}): RouteContext {
  const serviceTables = options.serviceTables;
  return {
    env: {
      SUPABASE_URL: 'https://proj.supabase.co',
      SUPABASE_ANON_KEY: 'anon',
      ...options.env,
    },
    userId: options.userId,
    userClient: fakeClient(options.userTables ?? {}),
    createServiceClient: serviceTables ? () => fakeClient(serviceTables) : null,
    fetch:
      options.fetchImpl ??
      ((() => {
        throw new Error('unexpected fetch');
      }) as typeof fetch),
  };
}

export function postJson(body: unknown): Request {
  return new Request('https://example.test/api', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}
