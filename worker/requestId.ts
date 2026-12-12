import { AsyncLocalStorage } from 'node:async_hooks';

const store = new AsyncLocalStorage<string>();

// cf-ray is set by Cloudflare on every request, so a log line matches the ray in the dashboard
export function requestIdFor(req: Request): string {
  return req.headers.get('cf-ray') ?? crypto.randomUUID();
}

export function runWithRequestId<R>(requestId: string, fn: () => R): R {
  return store.run(requestId, fn);
}

export function currentRequestId(): string | undefined {
  return store.getStore();
}
