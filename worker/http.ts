import type { TypedResponse } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { JSONParsed } from 'hono/utils/types';

export const MAX_BODY_BYTES = 8 * 1024;

const API_HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Strict-Transport-Security': 'max-age=31536000',
};

export type JsonResponse<T, S extends ContentfulStatusCode> = Response &
  TypedResponse<JSONParsed<T>, S, 'json'>;

// Typed like Hono's c.json so the RPC client sees each route's bodies and statuses
export function jsonResponse<T, S extends ContentfulStatusCode = 200>(
  body: T,
  status?: S,
  extraHeaders: Record<string, string> = {},
): JsonResponse<T, S> {
  return new Response(JSON.stringify(body), {
    status: status ?? 200,
    headers: { ...API_HEADERS, ...extraHeaders },
  }) as JsonResponse<T, S>;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// The one error body for every Worker API route
export function apiError<S extends ContentfulStatusCode>(
  error: string,
  status: S,
  extraHeaders: Record<string, string> = {},
): JsonResponse<{ ok: false; error: string }, S> {
  return jsonResponse({ ok: false as const, error }, status, extraHeaders);
}

export const forbidden = () =>
  apiError('Not allowed to send this notification', 403);

export function noContentResponse(): Response {
  return new Response(null, { status: 204, headers: API_HEADERS });
}
