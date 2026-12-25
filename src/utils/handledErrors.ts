// Errors the app already recovers from. The same object is thrown on, so error tracking checks it here.
const handled = new WeakSet<object>();

export function markErrorHandled(error: unknown): void {
  if (typeof error === 'object' && error !== null) handled.add(error);
}

export function isHandledError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && handled.has(error);
}
