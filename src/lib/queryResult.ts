import type { Result } from '../services/typedSupabase';

// Carries what the service returned next to its error, for a screen that still wants a partial result.
export class ServiceError<D = unknown> extends Error {
  readonly partial: D;

  constructor(message: string, partial: D) {
    super(message);
    this.name = 'ServiceError';
    this.partial = partial;
  }
}

export function partialOf<D>(error: unknown): D | undefined {
  return error instanceof ServiceError ? (error.partial as D) : undefined;
}

// Services return { ..., error } and do not throw; a query needs a throw to enter its error state.
export async function unwrapService<R extends Result>(
  call: Promise<R>,
): Promise<Omit<R, 'error'>> {
  const { error, ...data } = await call;
  if (error) throw new ServiceError(error, data);
  return data;
}
