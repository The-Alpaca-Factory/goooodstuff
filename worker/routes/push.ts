import { apiError, jsonResponse } from '../http';
import { isAllowedPushEndpoint, readPushConfig } from '../push';
import type { Env, RouteContext } from '../types';

// Browsers give unpadded base64url: an uncompressed P-256 point is 65 bytes (87 characters), the auth secret 16 bytes (22)
const P256DH_PATTERN = /^[A-Za-z0-9_-]{87}$/;
const AUTH_PATTERN = /^[A-Za-z0-9_-]{22}$/;
const MAX_LABEL_LENGTH = 100;

export function handlePushStatus(env: Env) {
  const config = readPushConfig(env);
  return jsonResponse({
    enabled: config !== null,
    publicKey: config?.publicKey ?? null,
  });
}

export interface SubscribePushRequest {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  deviceLabel: string | null;
}

export function parseSubscribePayload(
  value: unknown,
): SubscribePushRequest | string {
  const payload = value as {
    endpoint?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown } | null;
    deviceLabel?: unknown;
  } | null;
  if (!payload || !isAllowedPushEndpoint(payload.endpoint)) {
    return 'endpoint must be an HTTPS URL on a known push service.';
  }
  const { p256dh, auth } = payload.keys ?? {};
  if (
    typeof p256dh !== 'string' ||
    !P256DH_PATTERN.test(p256dh) ||
    typeof auth !== 'string' ||
    !AUTH_PATTERN.test(auth)
  ) {
    return 'keys.p256dh and keys.auth are required.';
  }
  const label =
    typeof payload.deviceLabel === 'string' ? payload.deviceLabel.trim() : '';
  return {
    endpoint: payload.endpoint,
    keys: { p256dh, auth },
    deviceLabel: label ? label.slice(0, MAX_LABEL_LENGTH) : null,
  };
}

export function parseUnsubscribePayload(
  value: unknown,
): { endpoint: string } | string {
  const endpoint = (value as { endpoint?: unknown } | null)?.endpoint;
  return typeof endpoint === 'string' && endpoint.length <= 2048
    ? { endpoint }
    : 'endpoint is required.';
}

// RLS limits both calls to the caller's own rows; a phone moves to the new User through the save function
export async function handleSubscribePush(
  payload: SubscribePushRequest,
  ctx: RouteContext,
) {
  if (!readPushConfig(ctx.env)) {
    return apiError('Push is not enabled', 503);
  }
  const { error } = await ctx.userClient.rpc('save_push_subscription', {
    p_endpoint: payload.endpoint,
    p_p256dh: payload.keys.p256dh,
    p_auth: payload.keys.auth,
    p_device_label: payload.deviceLabel ?? undefined,
  });
  if (error?.code === 'PT409') {
    return apiError('This device is already registered', 409);
  }
  if (error) {
    return apiError('Could not save the push subscription', 500);
  }
  return jsonResponse({ saved: true });
}

export async function handleUnsubscribePush(
  payload: { endpoint: string },
  ctx: RouteContext,
) {
  const { error } = await ctx.userClient
    .from('push_subscriptions')
    .delete()
    .eq('endpoint', payload.endpoint);
  if (error) {
    return apiError('Could not remove the push subscription', 500);
  }
  return jsonResponse({ removed: true });
}
