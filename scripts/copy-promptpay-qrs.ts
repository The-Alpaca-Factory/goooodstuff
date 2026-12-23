// #512: copy every Static PromptPay QR from the public bucket to the private one, at the same path.
// Dry run by default. A person runs `--apply` once per environment; see README. Safe to run again.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const FROM = 'promptpay-qrs';
const TO = 'promptpay-qrs-private';
const PAGE = 1000;

// Folders have no id; every QR sits under its Host's folder
async function listPaths(
  db: SupabaseClient,
  bucket: string,
  folder = '',
): Promise<string[]> {
  const paths: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await db.storage
      .from(bucket)
      .list(folder, { limit: PAGE, offset });
    if (error) throw new Error(`list ${bucket}: ${error.message}`);
    for (const entry of data) {
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.id) paths.push(path);
      else paths.push(...(await listPaths(db, bucket, path)));
    }
    if (data.length < PAGE) return paths;
  }
}

export async function copyPromptPayQrs(
  db: SupabaseClient,
  { apply }: { apply: boolean },
): Promise<{ copied: number; present: number; failed: string[] }> {
  const present = new Set(await listPaths(db, TO));
  const result = { copied: 0, present: 0, failed: [] as string[] };
  for (const path of await listPaths(db, FROM)) {
    if (present.has(path)) {
      result.present += 1;
      continue;
    }
    if (apply) {
      const { error } = await db.storage
        .from(FROM)
        .copy(path, path, { destinationBucket: TO });
      if (error) {
        result.failed.push(`${path}: ${error.message}`);
        continue;
      }
    }
    result.copied += 1;
  }
  return result;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  }
  const db = createClient(url, key, { auth: { persistSession: false } });
  console.log(`${apply ? 'APPLY' : 'DRY RUN'} against ${new URL(url).host}`);
  const { copied, present, failed } = await copyPromptPayQrs(db, { apply });
  console.log(`${apply ? 'Copied' : 'To copy'}: ${copied}`);
  console.log(`Already in ${TO}: ${present}`);
  for (const line of failed) console.log(`Failed ${line}`);
  if (failed.length > 0) process.exit(1);
  if (!apply) console.log('Dry run: nothing was written. Use --apply.');
}

// Importing this file runs nothing
if (process.argv[1]?.endsWith('copy-promptpay-qrs.ts')) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
