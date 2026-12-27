// Scores a Workers AI model on schedule samples kept outside the repo (ADR 0019). macOS only (sips).
// CLOUDFLARE_ACCOUNT_ID=... node scripts/test-schedule-model.ts <samples> <out> [--model m] [--only 01,02] [--no-strips] [--no-json] [--think] [--rescore]
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import {
  basename,
  dirname,
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
} from 'node:path';
import { parseArgs } from 'node:util';
import { encode } from 'jpeg-js';
import { PNG } from 'pngjs';
import { getPlatformProxy } from 'wrangler';
import {
  checkAgainstText,
  combineReads,
  isCalendarGrid,
  normalizeTitle,
  parseScheduleReading,
  scheduleGridCrops,
  sessionKey,
  SCHEDULE_MAX_IMAGE_INPUT_TOKENS,
  SCHEDULE_MAX_INPUT_TOKENS,
  scheduleImageCrops,
  SCHEDULE_MAX_IMAGE_EDGE,
  SCHEDULE_MAX_OUTPUT_TOKENS,
  SCHEDULE_MODEL,
  SCHEDULE_READING_SCHEMA,
  scheduleSystemPrompt,
  toDrafts,
  type DraftSession,
  type ScheduleDrafts,
} from '../shared/utils/scheduleImport.ts';

const DAILY_NEURON_LIMIT = 2000;
// Neurons per million input and output tokens, from the Workers AI pricing page.
const RATES: Record<string, [number, number]> = {
  [SCHEDULE_MODEL]: [9091, 27273],
  '@cf/meta/llama-4-scout-17b-16e-instruct': [24545, 77273],
  '@cf/mistralai/mistral-small-3.1-24b-instruct': [31876, 50488],
};

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  allowNegative: true,
  options: {
    model: { type: 'string', default: SCHEDULE_MODEL },
    only: { type: 'string' },
    json: { type: 'boolean', default: true },
    think: { type: 'boolean', default: false },
    rescore: { type: 'boolean', default: false },
    strips: { type: 'boolean', default: true },
  },
});
const [samples, out] = positionals.map((path) => resolve(path));
const repo = resolve(import.meta.dirname, '..');
const rates = RATES[options.model];
if (!samples || !out || !rates) {
  throw new Error('Give <samples folder> <output folder> and a priced model');
}
// The raw answers hold real schedule text.
const fromRepo = relative(repo, out);
if (!isAbsolute(fromRepo) && !fromRepo.startsWith('..')) {
  throw new Error('Give an output folder outside the repo');
}
mkdirSync(out, { recursive: true });

// One file per machine, so no samples or output folder can reset the count.
const ledgerPath = join(homedir(), '.cache', 'goooodstuff-neurons.json');
mkdirSync(dirname(ledgerPath), { recursive: true });
// Read again before each use, so a second run cannot overwrite this run's count.
const readLedger = (): Record<string, number> =>
  existsSync(ledgerPath) ? JSON.parse(readFileSync(ledgerPath, 'utf8')) : {};
function addNeurons(day: string, neurons: number) {
  const ledger = readLedger();
  ledger[day] = (ledger[day] ?? 0) + neurons;
  writeFileSync(ledgerPath, JSON.stringify(ledger));
}
const utcDay = () => new Date().toISOString().slice(0, 10);
const neuronsFor = (input: number, output: number) =>
  (input * rates[0] + output * rates[1]) / 1_000_000;

const files = [
  ['real', samples],
  ['made-up', join(samples, 'synthetic')],
].flatMap(([set, folder]) =>
  readdirSync(folder)
    .filter((file) => /\.(png|jpe?g|webp|txt)$/i.test(file))
    .sort()
    .map((file) => ({
      set,
      name: basename(file, extname(file)),
      path: join(folder, file),
    })),
);

const runName = [
  options.model.split('/').at(-1),
  options.strips ? 'strips' : 'whole',
  options.json ? 'json' : 'plain',
  options.think ? 'think' : 'nothink',
].join('-');
mkdirSync(join(out, runName), { recursive: true });

// The browser does this with a canvas; here sips resizes and jpeg-js encodes each crop.
function userContent(path: string, secondRead: boolean) {
  if (path.endsWith('.txt')) return readFileSync(path, 'utf8');
  const small = join(out, `${basename(path, extname(path))}.png`);
  const edge = String(SCHEDULE_MAX_IMAGE_EDGE);
  execFileSync('sips', ['-Z', edge, '-s', 'format', 'png', path, '-o', small]);
  const { data, width, height } = PNG.sync.read(readFileSync(small));
  const all = secondRead
    ? scheduleGridCrops(height)
    : scheduleImageCrops(width, height);
  return (options.strips ? all : all.slice(0, 1)).map((crop) => {
    const rows = data.subarray(
      crop.top * width * 4,
      (crop.top + crop.height) * width * 4,
    );
    const jpeg = encode({ data: rows, width, height: crop.height }, 85).data;
    const url = `data:image/jpeg;base64,${jpeg.toString('base64')}`;
    return { type: 'image_url', image_url: { url } };
  });
}

// The most one call on this input can cost.
const worstFor = (path: string) =>
  neuronsFor(
    path.endsWith('.txt')
      ? textInputBound(readFileSync(path, 'utf8'))
      : SCHEDULE_MAX_IMAGE_INPUT_TOKENS,
    SCHEDULE_MAX_OUTPUT_TOKENS,
  );

// A token is at least one byte; the margin covers what the chat template adds.
const textInputBound = (text: string) =>
  Math.min(
    SCHEDULE_MAX_INPUT_TOKENS,
    Buffer.byteLength(
      scheduleSystemPrompt('2026-01-01') +
        JSON.stringify(SCHEDULE_READING_SCHEMA) +
        text,
    ) + 500,
  );

function requireRoom(neurons: number) {
  const used = readLedger()[utcDay()] ?? 0;
  if (used + neurons > DAILY_NEURON_LIMIT) {
    throw new Error(`Daily limit: ${used.toFixed(0)} Neurons already used`);
  }
}

type Env = { AI: { run: (model: string, input: object) => Promise<unknown> } };
let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>> | undefined;
async function callModel(path: string, today: string, secondRead = false) {
  const content = userContent(path, secondRead);
  const worst = worstFor(path);
  requireRoom(worst);
  if (!proxy) {
    const config = join(out, 'wrangler.json');
    writeFileSync(
      config,
      JSON.stringify({
        name: 'schedule-model-test',
        compatibility_date: '2026-12-07',
        ai: { binding: 'AI', remote: true },
      }),
    );
    proxy = await getPlatformProxy<Env>({ configPath: config, persist: false });
  }
  // Counted before the call, so a failed or interrupted call still counts.
  const day = utcDay();
  addNeurons(day, worst);
  const started = Date.now();
  const response = (await proxy.env.AI.run(options.model, {
    messages: [
      { role: 'system', content: scheduleSystemPrompt(today, secondRead) },
      { role: 'user', content },
    ],
    max_completion_tokens: SCHEDULE_MAX_OUTPUT_TOKENS,
    max_tokens: SCHEDULE_MAX_OUTPUT_TOKENS,
    temperature: 0,
    ...(options.model === SCHEDULE_MODEL && {
      chat_template_kwargs: { enable_thinking: options.think },
    }),
    ...(options.json && {
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'schedule', schema: SCHEDULE_READING_SCHEMA },
      },
    }),
  })) as {
    choices?: { message: { content: string }; finish_reason: string }[];
    response?: unknown;
    usage: { prompt_tokens: number; completion_tokens: number };
  };
  const latency = Date.now() - started;
  const input = response.usage.prompt_tokens;
  const output = response.usage.completion_tokens;
  addNeurons(day, neuronsFor(input, output) - worst);
  const answer =
    response.choices?.[0]?.message.content ??
    (typeof response.response === 'string'
      ? response.response
      : JSON.stringify(response.response));
  return {
    answer,
    finish: response.choices?.[0]?.finish_reason,
    input,
    output,
    latency,
  };
}

type Read = Awaited<ReturnType<typeof callModel>>;

async function importSchedule(path: string, today: string) {
  // Room for both reads, so the daily stop cannot pose as a failed second read.
  requireRoom(worstFor(path) * (path.endsWith('.txt') ? 1 : 2));
  const first = await callModel(path, today);
  const reading = parseScheduleReading(first.answer);
  if (path.endsWith('.txt') || !reading || !isCalendarGrid(reading)) {
    return first;
  }
  try {
    return { ...first, second: await callModel(path, today, true) };
  } catch (error) {
    console.error('Second read failed:', String(error));
    return { ...first, second: null };
  }
}

function draftsFrom(
  raw: Read & { second?: Read | null },
  today: string,
  text: string | null,
) {
  const reading = parseScheduleReading(raw.answer);
  if (!reading) return null;
  const read = toDrafts(reading, today);
  const drafts = text === null ? read : checkAgainstText(read, text);
  if (!isCalendarGrid(reading)) return drafts;
  const second = raw.second && parseScheduleReading(raw.second.answer);
  return combineReads(drafts, second ? toDrafts(second, today) : null);
}

const keyOf = (s: DraftSession) => sessionKey(s.title, s.date, s.startTime);

function score(expected: ScheduleDrafts, actual: ScheduleDrafts) {
  const wanted = new Map(expected.sessions.map((s) => [keyOf(s), s]));
  const got = new Set(actual.sessions.map(keyOf));
  const wrong = actual.sessions.filter((s) => !wanted.has(keyOf(s)));
  const untimed = (drafts: ScheduleDrafts) =>
    drafts.titlesWithoutTime.map(normalizeTitle).sort().join();
  return {
    total: wanted.size,
    correct: [...wanted.keys()].filter((key) => got.has(key)).length,
    returned: actual.sessions.length,
    wrongUnmarked: wrong.filter((s) => !s.unclear).length,
    missingMark: actual.sessions.filter(
      (s) => !s.unclear && wanted.get(keyOf(s))?.unclear,
    ).length,
    extraMark: actual.sessions.filter(
      (s) => s.unclear && wanted.get(keyOf(s))?.unclear === false,
    ).length,
    untimedOk: untimed(expected) === untimed(actual),
    missed: [...wanted.keys()].filter((key) => !got.has(key)),
    wrong: wrong.map(keyOf),
  };
}

const rows: Record<string, string | number | boolean>[] = [];
const only = options.only?.split(',');
try {
  for (const file of files) {
    if (only && !only.some((part) => file.name.startsWith(part))) continue;
    const answers = JSON.parse(
      readFileSync(join(samples, 'answers', `${file.name}.json`), 'utf8'),
    ) as ScheduleDrafts & { today: string };
    const rawPath = join(out, runName, `${file.name}.json`);
    if (!options.rescore) {
      const result = await importSchedule(file.path, answers.today);
      writeFileSync(rawPath, JSON.stringify(result, null, 2));
    }
    if (!existsSync(rawPath)) continue;
    const raw = JSON.parse(readFileSync(rawPath, 'utf8'));
    const text = file.path.endsWith('.txt')
      ? readFileSync(file.path, 'utf8')
      : null;
    const drafts = draftsFrom(raw, answers.today, text);
    const { missed, wrong, ...counts } = score(
      answers,
      drafts ?? { sessions: [], titlesWithoutTime: [] },
    );
    const reads: Read[] = [raw, raw.second].filter(Boolean);
    const total = (of: (read: Read) => number) =>
      reads.reduce((sum, read) => sum + of(read), 0);
    const input = total((read) => read.input);
    const output = total((read) => read.output);
    const neurons = Math.round(neuronsFor(input, output) * 10) / 10;
    rows.push({
      set: file.set,
      sample: file.name,
      ...counts,
      valid: Boolean(drafts),
      reads: reads.length,
      input,
      output,
      neurons,
      seconds: total((read) => read.latency) / 1000,
    });
    writeFileSync(
      join(out, runName, `${file.name}.diff.json`),
      JSON.stringify({ missed, wrong }, null, 2),
    );
  }
} finally {
  await proxy?.dispose();
}

console.log(runName);
console.table(rows);
for (const set of ['real', 'made-up']) {
  const chosen = rows.filter((row) => row.set === set);
  const sum = (key: string) =>
    chosen.reduce((total, row) => total + Number(row[key]), 0);
  if (chosen.length === 0) continue;
  console.log(
    `${set}: correct ${sum('correct')}/${sum('total')} (${((100 * sum('correct')) / sum('total')).toFixed(1)}%), ` +
      `wrong without mark ${sum('wrongUnmarked')}/${sum('returned')} (${((100 * sum('wrongUnmarked')) / (sum('returned') || 1)).toFixed(1)}%), ` +
      `missing mark ${sum('missingMark')}, ${sum('neurons').toFixed(0)} Neurons`,
  );
}
console.log(
  `Used today (UTC): ${(readLedger()[utcDay()] ?? 0).toFixed(0)} Neurons`,
);
