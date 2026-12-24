import { isRepeatClientImport } from '../lib/supabase';

// A deploy removes old hashed chunks, so a stale tab fails to load a lazy page; reload once to get the new build.
// A background retry must not reload, which would clear a typed field: only a tap on Try again does that.
// A chunk that fails offline is not a stale deploy; the offline screen reloads once the phone is back.
export function onPreloadError(deps: {
  online: () => boolean;
  reload: () => void;
}): void {
  if (isRepeatClientImport() || !deps.online()) return;
  deps.reload();
}
