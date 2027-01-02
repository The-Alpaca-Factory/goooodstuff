import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildPlaceFiles,
  filesForQuery,
  matchPlaces,
  type PlaceRow,
} from '../../src/utils/placeIndex';

vi.mock('../../src/lib/supabase', () => ({
  getSupabase: async () => ({
    storage: {
      from: (bucket: string) => ({
        getPublicUrl: (path: string) => ({
          data: { publicUrl: `https://files.test/${bucket}/${path}` },
        }),
      }),
    },
  }),
}));

const row = (name: string, lat = 13.78, confidence = 0.9): PlaceRow => [
  name,
  'Soi Ari 4',
  lat,
  100.54,
  confidence,
];
const filler = Array.from({ length: 3000 }, (_, i) =>
  row(`Shop ${String.fromCharCode(97 + (i % 26))}${i} Bangkok`),
);
const rows = [
  ...filler,
  row('Zyx Clay Studio Annex'),
  row('Zyx Clay'),
  row('Zyx Clay', 13.7801, 0.6),
  row('Café Zyx'),
  row('โรงแรมริเวอร์ซิตี้'),
  row('Arion'),
  row('Vi Ari Residence'),
];
const { first, files } = buildPlaceFiles(rows);
const find = (query: string) =>
  matchPlaces(
    filesForQuery(first, query).flatMap((file) => files[file]),
    query,
  ).map(([name]) => name);

describe('place files', () => {
  it('puts the exact name first and drops a duplicate', () => {
    expect(find('zyx clay')).toEqual(['Zyx Clay', 'Zyx Clay Studio Annex']);
  });

  it('finds words in any order, without accents and while typing', () => {
    expect(find('annex zyx')).toEqual(['Zyx Clay Studio Annex']);
    expect(find('cafe zy')).toEqual(['Café Zyx']);
  });

  it('finds a word inside a Thai name', () => {
    expect(find('ริเวอร์')).toEqual(['โรงแรมริเวอร์ซิตี้']);
  });

  it('puts a whole word before a part of a word', () => {
    expect(find('ari')[0]).toBe('Vi Ari Residence');
  });

  it('reads at most three files, also for a word in every name', () => {
    expect(files.length).toBeGreaterThan(10);
    expect(filesForQuery(first, 'bangkok')).toHaveLength(3);
    expect(filesForQuery(first, 'shop a26 bangkok').length).toBeLessThan(4);
    expect(find('shop a26 bangkok')[0]).toBe('Shop a26 Bangkok');
  });

  it('finds every place by its full name', () => {
    for (const [name] of rows) expect(find(name)).toContain(name);
  });

  it('reads nothing below three letters', () => {
    expect(filesForQuery(first, ' q% ')).toEqual([]);
    expect(filesForQuery([], 'zyx')).toEqual([]);
  });
});

describe('searchPlaces', () => {
  const signal = new AbortController().signal;
  const gz = (value: unknown) =>
    new Response(new Uint8Array(gzipSync(JSON.stringify(value))));

  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  it('reads the index once, and tries again after a failure', async () => {
    const asked: string[] = [];
    let broken = true;
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url.replace('https://files.test/places/', ''));
      if (broken) return new Response('', { status: 404 });
      if (url.endsWith('index.json.gz')) return gz({ folder: 'r1', first });
      return gz(files[Number(/r1\/(\d+)/.exec(url)?.[1])]);
    });
    const { searchPlaces } =
      await import('../../src/services/placeSearchService');
    await expect(searchPlaces('zyx clay', signal)).rejects.toThrow('404');
    broken = false;
    const [place] = await searchPlaces('zyx clay', signal);
    expect(place).toMatchObject({
      name: 'Zyx Clay',
      address: 'Soi Ari 4',
      pin: { lat: 13.78, lng: 100.54 },
    });
    await searchPlaces('annex', signal);
    expect(asked.filter((path) => path === 'index.json.gz')).toHaveLength(2);
  });
});
