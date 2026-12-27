import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { app } from '../../../../worker/api';
import { TaskRunner as RealTaskRunner } from '../../../../worker/taskRunner';
import type { Env } from '../../../../worker/types';

// Shared by the Worker and the object: a local run keeps both in one isolate
const calls: { name: string; args: unknown }[] = [];
let modelStarted = false;
let modelStopped = false;
const keys = generateKeyPair('ES256', { extractable: true });

globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
  const url = input instanceof Request ? input.url : String(input);
  if (url.endsWith('/jwks.json')) {
    const jwk = await exportJWK((await keys).publicKey);
    return Response.json({ keys: [{ ...jwk, kid: 'test', alg: 'ES256' }] });
  }
  const name = url.split('/rpc/')[1];
  if (!name) return new Response(null, { status: 404 });
  const args = JSON.parse(String(init?.body));
  calls.push({ name, args });
  return Response.json(
    name === 'reserve_ai_credit'
      ? { reservation_id: 'r-1', credits_left: 9 }
      : 10,
  );
}) as typeof fetch;

// The text "slow" never gets an answer, so only Cancel ends it
const ai = {
  run: (
    _model: string,
    inputs: { messages: { content: string }[] },
    { signal }: { signal: AbortSignal },
  ) => {
    if (inputs.messages[1].content !== 'slow') {
      return Promise.resolve({
        choices: [
          {
            message: {
              content:
                '{"month":null,"year":null,"entries":[],"cells":[],"closed":[],"titlesWithoutTime":["Open Studio"]}',
            },
          },
        ],
        usage: { prompt_tokens: 1_000, completion_tokens: 100 },
      });
    }
    modelStarted = true;
    return new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => {
        modelStopped = true;
        reject(new Error('stopped'));
      });
    });
  },
};

const testEnv = {
  ENVIRONMENT: 'dev',
  FLAG_OVERRIDES: 'ai-schedule-import=true',
  SUPABASE_URL: 'https://proj.supabase.co',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_ROLE_KEY: 'service',
  AI_DAILY_NEURON_BUDGET: '2000',
  AI: ai,
} as unknown as Env;

export class TaskRunner extends RealTaskRunner {
  constructor(ctx: DurableObjectState) {
    super(ctx, testEnv);
  }
}

export default {
  async fetch(req, _env, ctx) {
    const { pathname } = new URL(req.url);
    if (pathname === '/token') {
      return new Response(
        await new SignJWT({})
          .setProtectedHeader({ alg: 'ES256', kid: 'test' })
          .setSubject('host-1')
          .setIssuer('https://proj.supabase.co/auth/v1')
          .setAudience('authenticated')
          .setExpirationTime('5m')
          .sign((await keys).privateKey),
      );
    }
    if (pathname === '/state') {
      return Response.json({ calls, modelStarted, modelStopped });
    }
    if (pathname === '/unknown-task') {
      return ctx.exports.TaskRunner.getByName('test').fetch(req);
    }
    if (!req.headers.has('X-Test-Cancel')) return app.fetch(req, testEnv, ctx);
    // The local dev proxy does not pass on a closed connection, so the abort starts here
    const cancel = new AbortController();
    const answer = app.fetch(
      new Request(req, { signal: cancel.signal }),
      testEnv,
      ctx,
    );
    while (!modelStarted) await new Promise((done) => setTimeout(done, 20));
    cancel.abort();
    return answer;
  },
} satisfies ExportedHandler;
