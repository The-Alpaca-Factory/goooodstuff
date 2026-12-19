import type { SupabaseClient } from '@supabase/supabase-js';
import type { Env, RouteContext } from '../../../worker/types';

type Row = Record<string, unknown>;

// Minimal stand-in for the query builder: select(...).eq(col, val).maybeSingle()
// A selected column that the table's rows lack fails like PostgREST does (42703), so fixtures act as the schema.
export function fakeClient(tables: Record<string, Row[]>): SupabaseClient {
  return {
    from(table: string) {
      const filters: Array<[string, unknown]> = [];
      let columns: string[] = [];
      const builder = {
        select: (list = '*') => {
          columns = list === '*' ? [] : list.split(',').map((c) => c.trim());
          return builder;
        },
        eq: (column: string, value: unknown) => {
          filters.push([column, value]);
          return builder;
        },
        maybeSingle: async () => {
          const sample = (tables[table] ?? [])[0];
          const missing = sample
            ? columns.find((column) => !(column in sample))
            : undefined;
          if (missing) {
            return {
              data: null,
              error: {
                code: '42703',
                message: `column ${table}.${missing} does not exist`,
              },
            };
          }
          return {
            data:
              (tables[table] ?? []).find((row) =>
                filters.every(([column, value]) => row[column] === value),
              ) ?? null,
            error: null,
          };
        },
      };
      return builder;
    },
    rpc(name: string, args: { p_studio_ids?: string[] }) {
      if (name !== 'get_studio_private_fields') {
        throw new Error(`unexpected rpc ${name}`);
      }
      const rows = (tables.studios ?? [])
        .filter((row) => args.p_studio_ids?.includes(row.id as string))
        .map((row) => ({
          studio_id: row.id,
          verification_link: row.verification_link ?? null,
          verification_note: row.verification_note ?? null,
          verification_documents: row.verification_documents ?? [],
          rejection_note: row.rejection_note ?? null,
        }));
      return {
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      };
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
    waitUntil: (promise) => {
      void promise;
    },
  };
}
