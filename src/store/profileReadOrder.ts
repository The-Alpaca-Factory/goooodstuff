import type { ProfileRow } from '../lib/supabase';

type Profile = ProfileRow | null;

// Keeps a slow profile read from replacing a profile that was saved after the read started.
export function createProfileReadOrder(apply: (profile: Profile) => void) {
  let savedCount = 0;
  let savesRunning = 0;
  let held: { profile: Profile } | null = null;

  return {
    startRead() {
      const startedAt = savedCount;
      return (profile: Profile) => {
        if (startedAt !== savedCount) return;
        // The running save decides: its own row wins, or this read is used when it fails
        if (savesRunning > 0) held = { profile };
        else apply(profile);
      };
    },
    async save<T extends { profile: Profile }>(
      run: () => Promise<T>,
    ): Promise<T> {
      savesRunning += 1;
      let saved: Profile = null;
      try {
        const result = await run();
        saved = result.profile;
        return result;
      } finally {
        savesRunning -= 1;
        if (saved) {
          savedCount += 1;
          held = null;
          apply(saved);
        } else if (held && savesRunning === 0) {
          const { profile } = held;
          held = null;
          apply(profile);
        }
      }
    },
    forgetHeld() {
      held = null;
    },
  };
}
