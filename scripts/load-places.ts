/**
 * Fills the "places" Storage bucket for the Host place search (ADR 0025): `bun run load:places`.
 * Needs the DuckDB CLI (`brew install duckdb`) and uses VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local.
 * To choose a release, for example when the catalog is busy: `bun run load:places 2026-12-16.0`.
 * Safe to run again: each run writes a new folder, and the index moves to it last.
 */
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import {
  buildPlaceFiles,
  placeFile,
  PLACES_BUCKET,
  PLACES_INDEX_FILE,
  type PlaceIndex,
  type PlaceRow,
} from '../src/utils/placeIndex.ts';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const CATALOG_URL = 'https://stac.overturemaps.org/catalog.json';
const BANGKOK = { west: 100.3, east: 100.95, south: 13.45, north: 14.0 };
const MIN_CONFIDENCE = 0.5;
const UPLOADS_AT_ONCE = 16;
const ATTEMPTS = 3;
const YEAR = '31536000';
const HOUR = '3600';
const RELEASE = /^\d{4}-\d{2}-\d{2}\.\d+$/;

const url = process.env.VITE_SUPABASE_URL?.trim();
const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if (!url || !key) {
  console.error(
    'Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local.',
  );
  process.exit(1);
}
const { storage } = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const bucket = storage.from(PLACES_BUCKET);

async function newestRelease(): Promise<string> {
  const res = await fetch(CATALOG_URL);
  if (!res.ok) throw new Error(`Overture catalog answered ${res.status}`);
  const releases = (await res.text()).match(/\d{4}-\d{2}-\d{2}\.\d+/g) ?? [];
  const newest = releases.sort().at(-1);
  if (!newest) throw new Error('No release in the Overture catalog');
  return newest;
}

function exportBangkok(release: string, file: string) {
  const sql = `
    install httpfs; load httpfs; install spatial; load spatial;
    set s3_region = 'us-west-2';
    copy (
      select trim(names.primary) as name,
             coalesce(trim(addresses[1].freeform), '') as address,
             round(bbox.ymin, 5) as lat, round(bbox.xmin, 5) as lng,
             round(confidence, 2) as confidence
        from read_parquet('s3://overturemaps-us-west-2/release/${release}/theme=places/type=place/*')
       where bbox.xmin between ${BANGKOK.west} and ${BANGKOK.east}
         and bbox.ymin between ${BANGKOK.south} and ${BANGKOK.north}
         and confidence >= ${MIN_CONFIDENCE}
         and trim(names.primary) <> ''
         and coalesce(operating_status, 'open') <> 'permanently_closed'
    ) to '${file}' (format json);`;
  execFileSync('duckdb', ['-c', sql], { stdio: 'inherit' });
}

async function upload(file: string, value: unknown, cacheControl: string) {
  const body = gzipSync(JSON.stringify(value));
  for (let attempt = 1; ; attempt++) {
    const { error } = await bucket.upload(file, body, {
      contentType: 'application/gzip',
      cacheControl,
      upsert: true,
    });
    if (!error) return;
    if (attempt === ATTEMPTS) throw new Error(`${file}: ${error.message}`);
  }
}

async function currentFolder(): Promise<string | null> {
  const { data: root, error } = await bucket.list();
  if (error) throw new Error(error.message);
  if (!root.some(({ name }) => name === PLACES_INDEX_FILE)) return null;
  const { data, error: readError } = await bucket.download(PLACES_INDEX_FILE);
  if (readError) throw new Error(readError.message);
  const json = gunzipSync(Buffer.from(await data.arrayBuffer())).toString();
  return (JSON.parse(json) as PlaceIndex).folder;
}

async function removeFoldersExcept(keep: (string | null)[]) {
  const { data: root, error } = await bucket.list();
  if (error) throw new Error(error.message);
  const old = root.filter(
    ({ name }) => name !== PLACES_INDEX_FILE && !keep.includes(name),
  );
  for (const { name: folder } of old) {
    for (;;) {
      const { data: files, error: listError } = await bucket.list(folder, {
        limit: 1000,
      });
      if (listError) throw new Error(listError.message);
      if (files.length === 0) break;
      const { error: removeError } = await bucket.remove(
        files.map(({ name }) => `${folder}/${name}`),
      );
      if (removeError) throw new Error(removeError.message);
    }
  }
}

const dir = await mkdtemp(path.join(tmpdir(), 'places-'));
try {
  const release = process.argv[2] ?? (await newestRelease());
  if (!RELEASE.test(release)) throw new Error(`Not a release: ${release}`);
  console.log(`Overture ${release} -> ${new URL(url).host}`);
  // Before the slow export: listing a missing bucket gives no error
  const { error } = await storage.getBucket(PLACES_BUCKET);
  if (error) throw new Error(`${PLACES_BUCKET}: ${error.message}`);
  const live = await currentFolder();
  const exported = path.join(dir, 'places.ndjson');
  exportBangkok(release, exported);
  const rows = (await readFile(exported, 'utf8'))
    .split('\n')
    .filter((line) => line.trim())
    .map((line): PlaceRow => {
      const place = JSON.parse(line);
      return [
        place.name,
        place.address,
        place.lat,
        place.lng,
        place.confidence,
      ];
    });
  // An empty export must never replace the live files
  if (rows.length === 0) throw new Error('The export has no places');

  const { first, files } = buildPlaceFiles(rows);
  // A new name for each run, because browsers keep the files for a year
  const folder = `${release}-${Date.now().toString(36)}`;
  console.log(`${rows.length} places in ${files.length} files`);
  let next = 0;
  await Promise.all(
    Array.from({ length: UPLOADS_AT_ONCE }, async () => {
      while (next < files.length) {
        const file = next++;
        await upload(placeFile(folder, file), files[file], YEAR);
        if (file % 1000 === 999) console.log(`${file + 1} files`);
      }
    }),
  );
  await upload(PLACES_INDEX_FILE, { folder, first } satisfies PlaceIndex, HOUR);
  // An open app can hold the last index for an hour, so its files stay until the next run
  await removeFoldersExcept([folder, live]);
  console.log(`Done: ${rows.length} places`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
