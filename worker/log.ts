import { currentRequestId } from './requestId';

type Level = 'info' | 'warn' | 'error';

// One JSON object per line so Workers Logs can filter on fields. Never pass emails, tokens or request bodies.
export function log(
  level: Level,
  message: string,
  fields: Record<string, unknown> = {},
): void {
  console[level](
    JSON.stringify({ message, requestId: currentRequestId(), ...fields }),
  );
}

export function errorFields(err: unknown): Record<string, unknown> {
  return err instanceof Error
    ? { error: err.message, errorName: err.name }
    : { error: String(err) };
}

// Resend error bodies can echo recipient addresses, so keep only the error name
export async function resendErrorName(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { name?: unknown };
    return typeof body.name === 'string' ? body.name : 'unknown';
  } catch {
    return 'unparseable';
  }
}
