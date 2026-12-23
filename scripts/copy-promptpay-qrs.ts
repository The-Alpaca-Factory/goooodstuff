// #512: copy every Static PromptPay QR from the public bucket to the private one, at the same path.
// Dry run by default. A person runs `--apply` once per environment; see README. Safe to run again.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const FROM = 'promptpay-qrs';
const TO = 'promptpay-qrs-private';
const PAGE = 1000;

interface StoredObject {
  id: string;
  path: string;
}

// A path holds the Host's user ID and filename, so a failure names only the object's ID
export interface CopyResult {
  copied: number;
  present: number;
  failed: { id: string; error: string }[];
}

// Folders have no id; every QR sits under its Host's folder
async function listObjects(
  db: SupabaseClient,
  bucket: string,
  folder = '',
): Promise<StoredObject[]> {
  const objects: StoredObject[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await db.storage
      .from(bucket)
      .list(folder, { limit: PAGE, offset });
    if (error) throw new Error(`list ${bucket}: ${error.message}`);
    for (const entry of data) {
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.id) objects.push({ id: entry.id, path });
      else objects.push(...(await listObjects(db, bucket, path)));
    }
    if (data.length < PAGE) return objects;
  }
}

// Storage can repeat the path, or a part of it, in its message
function withoutPath(message: string, path: string): string {
  const parts = path.split('/').flatMap((part) => {
    const stem = part.replace(/\.[^.]*$/, '');
    return [part, stem, encodeURIComponent(part), encodeURIComponent(stem)];
  });
  return [path, encodeURI(path), ...parts]
    .filter(Boolean)
    .reduce((text, part) => text.replaceAll(part, '<path>'), message);
}

export async function copyPromptPayQrs(
  db: SupabaseClient,
  { apply }: { apply: boolean },
): Promise<CopyResult> {
  const present = new Set(
    (await listObjects(db, TO)).map((object) => object.path),
  );
  const result: CopyResult = { copied: 0, present: 0, failed: [] };
  for (const { id, path } of await listObjects(db, FROM)) {
    if (present.has(path)) {
      result.present += 1;
      continue;
    }
    if (apply) {
      const { error } = await db.storage
        .from(FROM)
        .copy(path, path, { destinationBucket: TO });
      if (error) {
        result.failed.push({ id, error: withoutPath(error.message, path) });
        continue;
      }
    }
    result.copied += 1;
  }
  return result;
}

export function reportLines(
  { copied, present, failed }: CopyResult,
  apply: boolean,
): string[] {
  const lines = [
    `${apply ? 'Copied' : 'To copy'}: ${copied}`,
    `Already in ${TO}: ${present}`,
  ];
  if (failed.length > 0) {
    lines.push(
      `Failed: ${failed.length}`,
      ...failed.map(({ id, error }) => `  object ${id}: ${error}`),
      `To find one: select name from storage.objects where id = '<object>';`,
    );
  } else if (!apply) {
    lines.push('Dry run: nothing was written. Use --apply.');
  }
  return lines;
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
  const result = await copyPromptPayQrs(db, { apply });
  for (const line of reportLines(result, apply)) console.log(line);
  if (result.failed.length > 0) process.exit(1);
}

// Importing this file runs nothing
if (process.argv[1]?.endsWith('copy-promptpay-qrs.ts')) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
