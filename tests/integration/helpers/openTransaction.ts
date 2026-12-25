import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';

// PostgREST runs one transaction per request, so a transaction that stays open needs psql in the local database container.
function dbContainer(): string {
  const projectId =
    process.env.SUPABASE_PROJECT_ID ??
    /^project_id\s*=\s*"([^"]+)"/m.exec(
      readFileSync('supabase/config.toml', 'utf8'),
    )?.[1];
  return `supabase_db_${projectId}`;
}

export async function openTransaction(statement: string) {
  const psql = spawn(
    'docker',
    [
      'exec',
      '-i',
      dbContainer(),
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-qAt',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { stdio: ['pipe', 'pipe', 'pipe'] },
  );
  let out = '';
  let errors = '';
  psql.stdout.on('data', (chunk) => (out += chunk));
  psql.stderr.on('data', (chunk) => (errors += chunk));

  async function run(sql: string): Promise<string> {
    out = '';
    psql.stdin.write(`${sql};\n\\echo __done__\n`);
    while (!out.includes('__done__')) {
      if (psql.exitCode !== null) throw new Error(`psql: ${errors}`);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return out.replace('__done__', '').trim();
  }

  await run('begin');
  await run(statement);

  return {
    run,
    // True once another backend waits for a lock that this transaction holds
    async isBlockingSomeone(): Promise<boolean> {
      await run('select pg_stat_clear_snapshot()');
      const count = await run(
        'select count(*) from pg_stat_activity where pg_backend_pid() = any(pg_blocking_pids(pid))',
      );
      return count !== '0';
    },
    async commit(): Promise<void> {
      if (psql.exitCode !== null) return;
      await run('commit');
      psql.stdin.end();
      await once(psql, 'close');
    },
  };
}
