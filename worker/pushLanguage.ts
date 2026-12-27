import {
  DEFAULT_LANGUAGE,
  isLanguage,
  type Language,
} from '../shared/i18n/language';
import { ANONYMOUS_DISTINCT_ID, evaluateFlags } from './featureFlags';
import { errorFields, log } from './log';
import type { RouteContext } from './types';

export type PushLanguages = ReadonlyMap<string, Language>;

const READ_TIMEOUT_MS = 3_000;

type LanguageContext = Pick<
  RouteContext,
  'env' | 'fetch' | 'createServiceClient' | 'waitUntil'
>;

async function readSaved(
  ctx: LanguageContext,
  userIds: string[],
): Promise<PushLanguages> {
  // Off means English even for a saved choice, so the flag also turns Thai pushes off. It is targeted by environment (ADR 0020).
  const flags = await evaluateFlags(
    ctx.env,
    { waitUntil: ctx.waitUntil },
    ANONYMOUS_DISTINCT_ID,
    { fetch: ctx.fetch },
  );
  if (!flags['thai-language'] || !ctx.createServiceClient) return new Map();

  const { data, error } = await ctx
    .createServiceClient()
    .from('profiles')
    .select('id, language')
    .in('id', userIds);
  if (error) {
    log('warn', 'push language read failed', { code: error.code });
    return new Map();
  }
  return new Map(
    (data ?? []).map((row: { id: string; language: unknown }) => [
      row.id,
      isLanguage(row.language) ? row.language : DEFAULT_LANGUAGE,
    ]),
  );
}

// Never throws. A User missing from the result gets English.
export async function readPushLanguages(
  ctx: LanguageContext,
  userIds: string[],
): Promise<PushLanguages> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const tooSlow = new Promise<PushLanguages>((resolve) => {
    timer = setTimeout(() => {
      log('warn', 'push language read timed out');
      resolve(new Map());
    }, READ_TIMEOUT_MS);
  });
  try {
    return await Promise.race([readSaved(ctx, userIds), tooSlow]);
  } catch (err) {
    log('warn', 'push language read failed', errorFields(err));
    return new Map();
  } finally {
    clearTimeout(timer);
  }
}
