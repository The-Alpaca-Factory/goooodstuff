import { buildPushPayload } from '@block65/webcrypto-web-push';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  isNotificationKind,
  type NotificationKind,
} from '../shared/pwa/notificationKinds';
import { errorFields, log } from './log';
import type { Env, RouteContext } from './types';

// Web Push straight from the Worker with VAPID (ADR 0016). #452 sends Booking messages and #33 sends the reminder with `sendPush`.

export interface PushMessage {
  title: string;
  body: string;
  // An app path such as /bookings/abc; the service worker opens it when the User taps the message
  path: string;
  // A message with the same tag replaces the earlier one on the device
  tag: string;
  // The kind of message; the app counts opens by it, so it is one of a fixed list
  kind?: NotificationKind;
}

const EXACT_PUSH_HOSTS = new Set([
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
]);
const PUSH_HOST_SUFFIXES = [
  '.push.services.mozilla.com',
  '.push.apple.com',
  '.notify.windows.com',
];

// The Worker fetches this URL, so an endpoint is only valid on the Apple, Google, Mozilla and Microsoft push hosts
export function isAllowedPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > 2048) return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port !== '') return false;
  if (url.username !== '' || url.password !== '') return false;
  const host = url.hostname.toLowerCase();
  return (
    EXACT_PUSH_HOSTS.has(host) ||
    PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))
  );
}

type PushEnv = Pick<
  Env,
  'VAPID_PUBLIC_KEY' | 'VAPID_PRIVATE_KEY' | 'VAPID_SUBJECT'
>;

export interface PushConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

// Push is on only when all three VAPID settings are set
export function readPushConfig(env: PushEnv): PushConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  const subject = env.VAPID_SUBJECT?.trim();
  return publicKey && privateKey && subject
    ? { publicKey, privateKey, subject }
    : null;
}

export const isPushEnabled = (env: PushEnv) => readPushConfig(env) !== null;

interface DeviceRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

const MAX_DEVICES_PER_USER = 20;
const TTL_SECONDS = 24 * 60 * 60;
const SEND_TIMEOUT_MS = 10_000;
const RETRY_DELAY_MS = 1_000;

const truncate = (value: string, max: number) =>
  value.length > max ? `${value.slice(0, max - 1)}…` : value;

// A path that is not a single-slash app path falls back to the home screen, so a message never opens another site
function safePath(path: string): string {
  return path.startsWith('/') && !path.startsWith('//') ? path : '/';
}

export function payloadFor(message: PushMessage) {
  return {
    title: truncate(message.title, 100),
    body: truncate(message.body, 300),
    path: safePath(message.path),
    tag: truncate(message.tag, 100),
    ...(isNotificationKind(message.kind) ? { kind: message.kind } : {}),
  };
}

type Outcome = 'sent' | 'gone' | 'failed';

async function sendToDevice(
  device: DeviceRow,
  config: PushConfig,
  message: PushMessage,
  fetchImpl: typeof fetch,
  retryDelayMs: number,
  subscriptionLog: Record<string, unknown>,
): Promise<Outcome> {
  if (!isAllowedPushEndpoint(device.endpoint)) {
    log('warn', 'push endpoint not allowed', subscriptionLog);
    return 'failed';
  }

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    let status: number | null = null;
    try {
      const request = await buildPushPayload(
        { data: payloadFor(message), options: { ttl: TTL_SECONDS } },
        {
          endpoint: device.endpoint,
          expirationTime: null,
          keys: { p256dh: device.p256dh, auth: device.auth },
        },
        {
          subject: config.subject,
          publicKey: config.publicKey,
          privateKey: config.privateKey,
        },
      );
      const response = await fetchImpl(device.endpoint, {
        ...request,
        // A redirect would send the encrypted message to another host, so a 3xx is a failure
        redirect: 'manual',
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      status = response.status;
      // The body is never read or logged: it can echo the endpoint
      await response.body?.cancel().catch(() => {});
    } catch (err) {
      // The error text can hold the endpoint, so log only its name
      log('warn', 'push send threw', {
        ...subscriptionLog,
        attempt,
        errorName: errorFields(err).errorName ?? 'Error',
      });
    }

    if (status !== null && status >= 200 && status < 300) return 'sent';
    if (status === 404 || status === 410) return 'gone';
    const temporary = status === null || status === 429 || status >= 500;
    if (!temporary) {
      log('error', 'push send failed', { ...subscriptionLog, status });
      return 'failed';
    }
    if (attempt === 2) {
      log('error', 'push send failed', { ...subscriptionLog, status });
      return 'failed';
    }
    if (retryDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }
  return 'failed';
}

export interface DeliverPushOptions {
  retryDelayMs?: number;
}

type DeliverContext = Pick<RouteContext, 'env' | 'fetch'> & {
  db: SupabaseClient | null;
};

// Sends to every device of one User and resolves when all are done. It never throws.
export async function deliverPush(
  ctx: DeliverContext,
  userId: string,
  message: PushMessage,
  options: DeliverPushOptions = {},
): Promise<void> {
  const config = readPushConfig(ctx.env);
  if (!config) return;
  if (!ctx.db) {
    log('warn', 'push skipped: no service client');
    return;
  }
  const db = ctx.db;
  const retryDelayMs = options.retryDelayMs ?? RETRY_DELAY_MS;

  try {
    const { data, error } = await db
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('user_id', userId)
      .limit(MAX_DEVICES_PER_USER);
    if (error) {
      log('error', 'push subscriptions read failed', { code: error.code });
      return;
    }
    const devices = (data ?? []) as DeviceRow[];

    await Promise.allSettled(
      devices.map(async (device) => {
        const outcome = await sendToDevice(
          device,
          config,
          message,
          ctx.fetch,
          retryDelayMs,
          { subscriptionId: device.id, userId },
        );
        if (outcome === 'gone') {
          await db.from('push_subscriptions').delete().eq('id', device.id);
        } else if (outcome === 'sent') {
          await db
            .from('push_subscriptions')
            .update({ last_used_at: new Date().toISOString() })
            .eq('id', device.id);
        }
      }),
    );
  } catch (err) {
    log('error', 'push delivery failed', { userId, ...errorFields(err) });
  }
}

type SendContext = Pick<
  RouteContext,
  'env' | 'fetch' | 'createServiceClient' | 'waitUntil'
>;

// Fire and forget: the work runs after the response, so it never delays or fails the caller.
// Does nothing, and logs nothing, when the VAPID settings are missing.
export function sendPush(
  ctx: SendContext,
  userId: string,
  message: PushMessage,
): void {
  if (!isPushEnabled(ctx.env)) return;
  ctx.waitUntil(
    deliverPush(
      {
        env: ctx.env,
        fetch: ctx.fetch,
        db: ctx.createServiceClient ? ctx.createServiceClient() : null,
      },
      userId,
      message,
    ),
  );
}
