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

// Reads at most `limit` bytes, so a large body never sits in memory; null means it was too large
async function readBodyWithLimit(
  req: Request,
  limit: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const declared = Number(req.headers.get('Content-Length') ?? '0');
  if (declared > limit) return null;
  if (!req.body) return new Uint8Array();
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

// The bytes of a JSON body, or the answer that refuses it
export async function readJsonBytes(req: Request, limit: number) {
  const mediaType = (req.headers.get('Content-Type') ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (mediaType !== 'application/json') {
    return apiError('Content-Type must be application/json', 415);
  }
  return (
    (await readBodyWithLimit(req, limit)) ??
    apiError('Request body is too large', 413)
  );
}
