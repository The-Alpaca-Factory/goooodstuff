import { isRepeatClientImport } from '../lib/supabase';
import { markErrorHandled } from '../utils/handledErrors';

let reloading = false;

// A deploy removes old hashed chunks, so a stale tab fails to load a lazy page; reload once to get the new build.
// A background retry must not reload, which would clear a typed field: only a tap on Try again does that.
// Vite throws the error on after this, so a failure that the reload repairs is marked as handled and not reported.
// Other chunks can fail before the page unloads; the loop guard refuses them, but the same reload repairs them.
// A chunk that fails offline is not a stale deploy; the offline screen reloads once the phone is back.
export function onPreloadError(deps: {
  online: () => boolean;
  // True when the reload started, false when the loop guard refused it
  reload: () => boolean;
  error: unknown;
}): void {
  if (isRepeatClientImport() || !deps.online()) return;
  if (deps.reload()) reloading = true;
  if (reloading) markErrorHandled(deps.error);
}
