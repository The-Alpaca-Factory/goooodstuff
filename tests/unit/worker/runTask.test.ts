import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { app } from '../../../worker/api';
import type { Env } from '../../../worker/types';
import { contextWithTaskRunner } from './taskRunnerContext';

vi.mock('../../../worker/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../worker/auth')>()),
  verifyAccessToken: vi.fn(async () => 'host-1'),
}));

const env = {
  ENVIRONMENT: 'dev',
  FLAG_OVERRIDES: 'ai-schedule-import=true',
  SUPABASE_URL: 'https://proj.supabase.co',
  SUPABASE_ANON_KEY: 'anon',
} as unknown as Env;

let logged: string[];

beforeEach(() => {
  logged = [];
  vi.spyOn(console, 'error').mockImplementation((line) => logged.push(line));
});

afterEach(() => vi.restoreAllMocks());

const send = (
  runner: { fetch(req: Request): Promise<Response> },
  init: RequestInit = {},
  names: string[] = [],
) =>
  app.request(
    '/api/schedule-import',
    {
      method: 'POST',
      body: '{"kind":"text","text":"SECRET"}',
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token',
        ...init.headers,
      },
    },
    env,
    contextWithTaskRunner(env, { runner, names }),
  );

it('passes the body on before it has all arrived, to one object for the task and the User', async () => {
  // The rest of the body comes only after the object has the request, so a Worker that reads it all hangs here
  let arrived = () => {};
  const objectHasRequest = new Promise<void>((resolve) => (arrived = resolve));
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      controller.enqueue(encoder.encode('{"kind":'));
      await objectHasRequest;
      controller.enqueue(encoder.encode('"text"}'));
      controller.close();
    },
  });
  const names: string[] = [];
  let received = '';
  const res = await send(
    {
      fetch: async (req) => {
        arrived();
        received = await req.text();
        return Response.json({ ok: true });
      },
    },
    { body, duplex: 'half' } as RequestInit,
    names,
  );
  expect(res.status).toBe(200);
  expect(received).toBe('{"kind":"text"}');
  expect(names).toEqual(['schedule-import:host-1']);
});

it('takes the User from the sign-in, and passes on no other browser header', async () => {
  let headers = new Headers();
  await send(
    {
      fetch: async (req) => {
        headers = req.headers;
        return Response.json({ ok: true });
      },
    },
    { headers: { 'X-Task-User': 'someone-else', Cookie: 'a=b' } },
  );
  expect(headers.get('X-Task-User')).toBe('host-1');
  expect([...headers.keys()].sort()).toEqual([
    'content-type',
    'x-request-id',
    'x-task-user',
  ]);
});

it('answers 503 unavailable when the object cannot run, and logs no input', async () => {
  const res = await send({
    fetch: async () => {
      throw new Error('Exceeded allowed duration in Durable Objects free tier');
    },
  });
  expect(res.status).toBe(503);
  expect(await res.json()).toEqual({ ok: false, error: 'unavailable' });
  expect(logged.join()).toContain('task runner failed');
  expect(logged.join()).not.toContain('SECRET');
});
