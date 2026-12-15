import type { Result } from '../services/typedSupabase';

// Services return { ..., error } and do not throw; a query needs a throw to enter its error state.
export async function unwrapService<R extends Result>(
  call: Promise<R>,
): Promise<Omit<R, 'error'>> {
  const { error, ...data } = await call;
  if (error) throw new Error(error);
  return data;
}
