// One-off backfill (#331): decode each stored Static PromptPay QR and write its PromptPay Target.
// Dry run by default. A human runs `--apply` once per environment; see README.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import jpeg from 'jpeg-js';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import {
  parsePromptPayQr,
  promptPayIdMirror,
  type PromptPayTarget,
} from '../src/utils/promptpayQr';
import {
  PRIVATE_QR_BUCKET,
  qrObjectPath,
} from '../src/services/paymentQrService';

type Outcome =
  | { kind: 'decoded'; target: PromptPayTarget }
  | { kind: 'fixed_amount' }
  | { kind: 'unreadable' };

interface Row {
  id: string;
  qr: string;
}

function decodeImage(bytes: Uint8Array): string | null {
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
  const image = isPng
    ? (() => {
        const png = PNG.sync.read(Buffer.from(bytes));
        return { data: png.data, width: png.width, height: png.height };
      })()
    : jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true });
  return (
    jsQR(new Uint8ClampedArray(image.data), image.width, image.height)?.data ??
    null
  );
}

// A private reference (#512) needs the service role; any other URL is fetched as it is
async function readImage(
  db: SupabaseClient,
  url: string,
): Promise<Blob | null> {
  const path = url.includes('/promptpay-qrs-private/')
    ? qrObjectPath(url)
    : null;
  if (path) {
    const { data } = await db.storage.from(PRIVATE_QR_BUCKET).download(path);
    return data;
  }
  const response = await fetch(url);
  return response.ok ? response.blob() : null;
}

async function classify(db: SupabaseClient, url: string): Promise<Outcome> {
  try {
    const image = await readImage(db, url);
    if (!image) return { kind: 'unreadable' };
    const text = decodeImage(new Uint8Array(await image.arrayBuffer()));
    if (!text) return { kind: 'unreadable' };
    const parsed = parsePromptPayQr(text);
    if ('type' in parsed) return { kind: 'decoded', target: parsed };
    return parsed.error === 'fixed_amount' || parsed.error === 'dynamic'
      ? { kind: 'fixed_amount' }
      : { kind: 'unreadable' };
  } catch {
    return { kind: 'unreadable' };
  }
}

const mask = (value: string) => `${value.slice(0, 3)}…${value.slice(-3)}`;

async function main() {
  const apply = process.argv.includes('--apply');
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  if (apply && !process.env.SUPABASE_URL) {
    throw new Error('--apply needs SUPABASE_URL set explicitly.');
  }
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      'Set SUPABASE_URL (or VITE_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.',
    );
  }
  const db = createClient(url, key, { auth: { persistSession: false } });

  const tables = [
    {
      table: 'listings',
      qr: 'promptpay_qr_url',
      type: 'promptpay_target_type',
      target: 'promptpay_target',
      mirror: 'promptpay_id',
    },
    {
      table: 'studios',
      qr: 'default_promptpay_qr_url',
      type: 'default_promptpay_target_type',
      target: 'default_promptpay_target',
      mirror: 'default_promptpay_id',
    },
  ] as const;

  console.log(`${apply ? 'APPLY' : 'DRY RUN'} against ${new URL(url).host}`);
  const counts: Record<string, number> = {};
  const bump = (name: string) => {
    counts[name] = (counts[name] ?? 0) + 1;
  };

  for (const t of tables) {
    let columns = `id, ${t.qr}, ${t.target}`;
    let result = await db.from(t.table).select(columns).not(t.qr, 'is', null);
    if (result.error && !apply && /does not exist/.test(result.error.message)) {
      // The migration is not applied here yet: a dry run can still decode
      console.log(
        `${t.table}: ${t.target} is missing, run the migration before --apply`,
      );
      columns = `id, ${t.qr}`;
      result = await db.from(t.table).select(columns).not(t.qr, 'is', null);
    }
    if (result.error) throw new Error(`${t.table}: ${result.error.message}`);
    const rows = (
      result.data as unknown as Array<Record<string, string | null>>
    )
      .filter((r) => r[t.qr]?.trim())
      .map((r) => ({ id: r.id!, qr: r[t.qr]!, has: Boolean(r[t.target]) }));

    for (const row of rows as Array<Row & { has: boolean }>) {
      if (row.has) {
        bump(`${t.table}: already has a target`);
        continue;
      }
      const outcome = await classify(db, row.qr);
      if (outcome.kind === 'decoded') {
        bump(`${t.table}: decoded ${outcome.target.type}`);
        console.log(
          `${t.table} ${row.id}: ${outcome.target.type} ${mask(outcome.target.target)}`,
        );
        if (apply) {
          const { error: updateError } = await db
            .from(t.table)
            .update({
              [t.type]: outcome.target.type,
              [t.target]: outcome.target.target,
              [t.mirror]: promptPayIdMirror(outcome.target),
            })
            .eq('id', row.id);
          if (updateError) {
            throw new Error(`${t.table} ${row.id}: ${updateError.message}`);
          }
        }
      } else if (outcome.kind === 'fixed_amount') {
        bump(`${t.table}: rejected, fixed amount`);
        console.log(`${t.table} ${row.id}: fixed amount, left unchanged`);
      } else {
        bump(`${t.table}: unreadable`);
        console.log(`${t.table} ${row.id}: unreadable, left unchanged`);
      }
    }
  }

  console.log('\nSummary');
  for (const [name, count] of Object.entries(counts).sort()) {
    console.log(`  ${name}: ${count}`);
  }
  if (!apply) console.log('\nDry run: nothing was written. Use --apply.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
