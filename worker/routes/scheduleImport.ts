import {
  SCHEDULE_GRID_PARTS,
  SCHEDULE_MAX_IMAGE_EDGE,
  SCHEDULE_MAX_IMAGE_PART_BYTES,
  SCHEDULE_MAX_IMAGE_TOTAL_BYTES,
  SCHEDULE_MAX_IMAGE_INPUT_TOKENS,
  SCHEDULE_MAX_IMAGE_PARTS,
  SCHEDULE_MAX_INPUT_TOKENS,
  SCHEDULE_MAX_OUTPUT_TOKENS,
  SCHEDULE_MAX_SESSIONS,
  SCHEDULE_MAX_TEXT_LENGTH,
  SCHEDULE_MODEL,
  SCHEDULE_READING_SCHEMA,
  ScheduleTooLargeError,
  checkAgainstText,
  combineReads,
  isCalendarGrid,
  parseScheduleReading,
  scheduleSystemPrompt,
  sessionKey,
  toDrafts,
  type ScheduleDrafts,
  type ScheduleReading,
} from '../../shared/utils/scheduleImport';
import { apiError, jsonResponse, readJsonBytes } from '../http';
import { log } from '../log';
import { imageTypeOf, readImagePart } from '../schedule/imagePart';
import { scheduleReader, type ScheduleReader } from '../schedule/reader';
import type { RouteContext } from '../types';

// Base64 adds a third; the rest is room for the JSON around it
export const MAX_SCHEDULE_BODY_BYTES = 1.5 * 1024 * 1024;

// Both stay far below the 5 minutes after which an unsettled reservation gives its credit back
export const MODEL_CALL_TIMEOUT_MS = 60_000;
export const MODEL_TOTAL_TIMEOUT_MS = 100_000;

// Neurons per million input and output tokens of SCHEDULE_MODEL, from the Workers AI pricing page
const INPUT_RATE = 9_091;
const OUTPUT_RATE = 27_273;
const BANGKOK_OFFSET_MS = 7 * 3_600_000;

const neuronsFor = (input: number, output: number) =>
  (input * INPUT_RATE + output * OUTPUT_RATE) / 1_000_000;

// The most an import can cost: a text is read once, an image twice when it is a calendar grid
export function reservedNeurons(kind: ScheduleImportPayload['kind']) {
  const [calls, input] =
    kind === 'text'
      ? [1, SCHEDULE_MAX_INPUT_TOKENS]
      : [2, SCHEDULE_MAX_IMAGE_INPUT_TOKENS];
  return Math.ceil(calls * neuronsFor(input, SCHEDULE_MAX_OUTPUT_TOKENS));
}

export type ScheduleImportPayload =
  | { kind: 'text'; text: string }
  | { kind: 'image'; parts: string[]; gridParts: string[] };

// Returns an error code, never a part of the input
export function parseScheduleImportPayload(
  value: unknown,
): ScheduleImportPayload | string {
  const body = (value ?? {}) as Record<string, unknown>;
  if (body.kind === 'text') {
    const { text } = body;
    if (typeof text !== 'string' || !text.trim()) return 'invalid_input';
    if (text.length > SCHEDULE_MAX_TEXT_LENGTH) return 'too_large';
    return { kind: 'text', text };
  }
  if (body.kind !== 'image') return 'invalid_input';
  const { parts, gridParts } = body;
  if (
    !Array.isArray(parts) ||
    !Array.isArray(gridParts) ||
    parts.length < 1 ||
    parts.length > SCHEDULE_MAX_IMAGE_PARTS ||
    gridParts.length !== SCHEDULE_GRID_PARTS
  ) {
    return 'invalid_input';
  }
  let total = 0;
  for (const part of [...parts, ...gridParts]) {
    if (typeof part !== 'string') return 'invalid_input';
    if (part.length > Math.ceil(SCHEDULE_MAX_IMAGE_PART_BYTES / 3) * 4) {
      return 'too_large';
    }
    const image = readImagePart(part);
    if (!image) return 'unsupported_type';
    total += image.bytes;
    if (
      image.bytes > SCHEDULE_MAX_IMAGE_PART_BYTES ||
      total > SCHEDULE_MAX_IMAGE_TOTAL_BYTES ||
      Math.max(image.width, image.height) > SCHEDULE_MAX_IMAGE_EDGE
    ) {
      return 'too_large';
    }
  }
  return { kind: 'image', parts, gridParts };
}

const imageContent = (parts: string[]) =>
  parts.map((data) => ({
    type: 'image_url',
    image_url: { url: `data:${imageTypeOf(data)};base64,${data}` },
  }));

type StopReason = 'timeout' | 'disconnected';

class ModelStopped extends Error {
  constructor(readonly reason: StopReason) {
    super(reason);
  }
}

async function runModel(
  reader: ScheduleReader,
  inputs: object,
  timeoutMs: number,
  client: AbortSignal,
) {
  const controller = new AbortController();
  let stop = (_reason: StopReason) => {};
  const stopped = new Promise<never>((_resolve, reject) => {
    stop = (reason) => {
      controller.abort();
      reject(new ModelStopped(reason));
    };
  });
  const timer = setTimeout(() => stop('timeout'), timeoutMs);
  const onAbort = () => stop('disconnected');
  client.addEventListener('abort', onAbort);
  try {
    // The race also covers a model call that does not honour its signal
    return await Promise.race([
      reader(SCHEDULE_MODEL, inputs, { signal: controller.signal }),
      stopped,
    ]);
  } finally {
    clearTimeout(timer);
    client.removeEventListener('abort', onAbort);
  }
}

interface ModelAnswer {
  choices?: { message?: { content?: unknown }; finish_reason?: unknown }[];
  response?: unknown;
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
}

// Null means unknown, which keeps the whole reservation counted
function neuronsOf(answer: ModelAnswer): number | null {
  const { prompt_tokens: input, completion_tokens: output } =
    answer.usage ?? {};
  if (typeof input !== 'number' || typeof output !== 'number') return null;
  const neurons = neuronsFor(input, output);
  return neurons > 0 && Number.isFinite(neurons) ? neurons : null;
}

function readingOf(answer: ModelAnswer): ScheduleReading | null {
  const choice = answer.choices?.[0];
  if (choice?.finish_reason === 'length') return null;
  const content = choice?.message?.content ?? answer.response;
  if (content === undefined || content === null) return null;
  return parseScheduleReading(
    typeof content === 'string' ? content : JSON.stringify(content),
  );
}

type Failure =
  | 'timeout'
  | 'disconnected'
  | 'error'
  | 'invalid'
  | 'allowance'
  | 'capacity'
  | 'too_many';

// https://developers.cloudflare.com/workers-ai/platform/errors/
function failureOf(error: unknown): Failure {
  if (error instanceof ModelStopped) return error.reason;
  if (error instanceof ScheduleTooLargeError) return 'too_many';
  const message = error instanceof Error ? error.message : '';
  // Only the leading code of workerd's "<code>: <description>": the rest can quote the schedule
  if (/^(3036|4006):/.test(message)) return 'allowance';
  return message.startsWith('3040:') ? 'capacity' : 'error';
}

// Cloudflare refused these before running the model, so they used nothing
const usedNothing = (failure: Failure) =>
  failure === 'allowance' || failure === 'capacity';

type ReadResult =
  | { ok: true; drafts: ScheduleDrafts; past: Set<string> }
  | { ok: false; failure: Failure };

// Never logs an error message: Workers AI errors can quote the input or the answer
async function readSchedule(
  payload: ScheduleImportPayload,
  reader: ScheduleReader,
  today: string,
  client: AbortSignal,
  usage: (number | null)[],
): Promise<ReadResult> {
  const started = Date.now();
  const past = new Set<string>();
  const call = async (secondRead: boolean, content: unknown) => {
    const left = MODEL_TOTAL_TIMEOUT_MS - (Date.now() - started);
    // The Host left before this call, so it is never made and uses nothing
    if (client.aborted) {
      usage.push(0);
      throw new ModelStopped('disconnected');
    }
    // Counted as unknown until the answer says what it used
    const at = usage.push(null) - 1;
    const answer = (await runModel(
      reader,
      {
        messages: [
          { role: 'system', content: scheduleSystemPrompt(today, secondRead) },
          { role: 'user', content },
        ],
        max_completion_tokens: SCHEDULE_MAX_OUTPUT_TOKENS,
        max_tokens: SCHEDULE_MAX_OUTPUT_TOKENS,
        temperature: 0,
        chat_template_kwargs: { enable_thinking: false },
        response_format: {
          type: 'json_schema',
          json_schema: { name: 'schedule', schema: SCHEDULE_READING_SCHEMA },
        },
      },
      Math.min(MODEL_CALL_TIMEOUT_MS, Math.max(left, 0)),
      client,
    ).catch((error: unknown) => {
      if (usedNothing(failureOf(error))) usage[at] = 0;
      throw error;
    })) as ModelAnswer;
    usage[at] = neuronsOf(answer);
    const reading = readingOf(answer);
    if (!reading) return null;
    try {
      return {
        reading,
        drafts: toDrafts(reading, today, (key) => past.add(key)),
      };
    } catch (error) {
      // Too many Sessions is the Host's schedule, so it gets its own answer; the rest is a bad read
      if (error instanceof ScheduleTooLargeError && !error.tooManySessions) {
        return null;
      }
      throw error;
    }
  };

  try {
    const first = await call(
      false,
      payload.kind === 'text' ? payload.text : imageContent(payload.parts),
    );
    if (!first) return { ok: false, failure: 'invalid' };
    if (payload.kind === 'text') {
      first.drafts = checkAgainstText(first.drafts, payload.text);
    }
    if (!isCalendarGrid(first.reading)) {
      return { ok: true, drafts: first.drafts, past };
    }
    let second: ScheduleDrafts | null = null;
    if (payload.kind === 'image') {
      try {
        second =
          (await call(true, imageContent(payload.gridParts)))?.drafts ?? null;
      } catch (error) {
        const failure = failureOf(error);
        if (failure === 'disconnected') return { ok: false, failure };
        log('warn', 'schedule import second read failed', { failure });
      }
    }
    const drafts = combineReads(first.drafts, second);
    // Two reads that disagree add up
    return drafts.sessions.length > SCHEDULE_MAX_SESSIONS
      ? { ok: false, failure: 'too_many' }
      : { ok: true, drafts, past };
  } catch (error) {
    return { ok: false, failure: failureOf(error) };
  }
}

const REFUSALS = {
  studio_not_approved: 403,
  no_ai_credits: 402,
  ai_day_limit: 429,
  ai_minute_limit: 429,
  ai_budget_exhausted: 429,
} as const;

type Refusal = keyof typeof REFUSALS;

const isRefusal = (message: string): message is Refusal =>
  Object.hasOwn(REFUSALS, message);

type ImportContext = Pick<
  RouteContext,
  'env' | 'userId' | 'createServiceClient' | 'waitUntil'
>;

export type ScheduleImportResponse = Awaited<
  ReturnType<typeof handleScheduleImport>
>;

// Runs in TaskRunner (ADR 0024)
export async function scheduleImportTask(req: Request, ctx: ImportContext) {
  const body = await readJsonBytes(req, MAX_SCHEDULE_BODY_BYTES);
  if (body instanceof Response) return body;
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(body));
  } catch {
    // Never logged: the message can quote the schedule
    return apiError('invalid_input', 400);
  }
  const payload = parseScheduleImportPayload(value);
  if (typeof payload === 'string') return apiError(payload, 400);
  return handleScheduleImport(payload, ctx, {
    signal: req.signal,
    stubCode: req.headers.get('X-Stub-Schedule'),
  });
}

function handleScheduleImport(
  payload: ScheduleImportPayload,
  ctx: ImportContext,
  request: { signal: AbortSignal; stubCode: string | null },
) {
  const work = importSchedule(payload, ctx, request);
  // Keeps the Worker alive to settle when the Host disconnects
  ctx.waitUntil(work.catch(() => {}));
  return work;
}

async function importSchedule(
  payload: ScheduleImportPayload,
  ctx: ImportContext,
  request: { signal: AbortSignal; stubCode: string | null },
) {
  const rawBudget = String(ctx.env.AI_DAILY_NEURON_BUDGET ?? '').trim();
  const budget = /^\d+$/.test(rawBudget) ? Number(rawBudget) : 0;
  const reader = scheduleReader(ctx.env, request.stubCode);
  const db = ctx.createServiceClient?.();
  if (!budget || !reader || !db) {
    log('error', 'schedule import not configured', {
      budget: budget > 0,
      reader: reader !== null,
      service: Boolean(db),
    });
    return apiError('unavailable', 503);
  }

  const { data: reserved, error: reserveError } = await db
    .rpc('reserve_ai_credit', {
      p_user_id: ctx.userId,
      p_reserve_neurons: reservedNeurons(payload.kind),
      p_daily_neuron_budget: budget,
    })
    .single<{ reservation_id: string; credits_left: number }>();
  if (reserveError || !reserved) {
    const message = reserveError?.message ?? '';
    if (!isRefusal(message)) {
      log('error', 'schedule import reserve failed', {
        code: reserveError?.code,
      });
      return apiError('unavailable', 503);
    }
    return jsonResponse(
      {
        ok: false as const,
        error: message,
        ...(message === 'no_ai_credits'
          ? { resetDate: reserveError?.details }
          : {}),
      },
      REFUSALS[message],
    );
  }

  // Returns the credits left, or null when the ledger did not take the answer
  const settle = async (spend: boolean, usage: (number | null)[]) => {
    const known = usage.length > 0 && usage.every((used) => used !== null);
    const neurons = usage.reduce<number>((sum, used) => sum + (used ?? 0), 0);
    try {
      const { data, error } = await db.rpc('settle_ai_credit', {
        p_reservation_id: reserved.reservation_id,
        p_spend_credit: spend,
        ...(known ? { p_neurons_used: neurons } : {}),
      });
      if (!error && typeof data === 'number') return data;
      log('error', 'schedule import settle failed', { code: error?.code });
    } catch {
      log('error', 'schedule import settle failed');
    }
    return null;
  };

  const usage: (number | null)[] = [];
  const now = new Date(Date.now() + BANGKOK_OFFSET_MS).toISOString();
  const today = now.slice(0, 10);
  let result: ReadResult;
  try {
    result = await readSchedule(payload, reader, today, request.signal, usage);
  } catch {
    result = { ok: false, failure: 'error' };
  }
  // A Host who left never sees the drafts, so the credit goes back
  if (!result.ok || request.signal.aborted) {
    const failure = result.ok ? 'disconnected' : result.failure;
    log('warn', 'schedule import failed', { failure });
    const creditsLeft = await settle(false, usage);
    const [error, status] =
      failure === 'allowance'
        ? (['ai_budget_exhausted', 429] as const)
        : failure === 'too_many'
          ? (['too_many_dates', 422] as const)
          : (['import_failed', 502] as const);
    return jsonResponse({ ok: false as const, error, creditsLeft }, status);
  }

  const { drafts, past } = result;
  const sessions = drafts.sessions.filter((session) => {
    const gone =
      session.date === today && session.startTime <= now.slice(11, 16);
    if (gone) {
      past.add(sessionKey(session.title, session.date, session.startTime));
    }
    return !gone;
  });
  const creditsLeft = await settle(sessions.length > 0, usage);
  const outcome: 'drafts' | 'only_past' | 'no_schedule' = sessions.length
    ? 'drafts'
    : past.size
      ? 'only_past'
      : 'no_schedule';
  log('info', 'schedule import read', { outcome, reads: usage.length });
  return jsonResponse({
    ok: true as const,
    outcome,
    sessions,
    titlesWithoutTime: drafts.titlesWithoutTime,
    pastDropped: past.size,
    creditsLeft,
  });
}
