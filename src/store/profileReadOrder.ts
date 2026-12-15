import type { ProfileRow } from '../lib/supabase';

type Profile = ProfileRow | null;

interface UserReads {
  userId: string | null;
  hasProfile: boolean;
  savedCount: number;
  savesRunning: number;
  held: { profile: Profile } | null;
}

function startUser(userId: string | null): UserReads {
  return {
    userId,
    hasProfile: false,
    savedCount: 0,
    savesRunning: 0,
    held: null,
  };
}

// Keeps a slow profile read from replacing a profile that was saved after the read started.
export function createProfileReadOrder(apply: (profile: Profile) => void) {
  // A new object for each User, so late results of an earlier User change nothing
  let current = startUser(null);

  function show(profile: Profile) {
    current.hasProfile = profile !== null;
    apply(profile);
  }

  return {
    setUser(userId: string | null) {
      if (userId !== current.userId) current = startUser(userId);
    },
    startRead(userId: string) {
      const mine = current;
      const startedAt = mine.savedCount;
      return (profile: Profile) => {
        if (mine !== current || mine.userId !== userId) return;
        if (startedAt !== mine.savedCount) return;
        // A first profile never waits: until it shows, screens would edit placeholder values
        if (mine.savesRunning > 0 && mine.hasProfile) mine.held = { profile };
        else show(profile);
      };
    },
    async save<T extends { profile: Profile }>(
      userId: string,
      run: () => Promise<T>,
    ): Promise<T> {
      if (userId !== current.userId) return run();
      const mine = current;
      let saved: Profile = null;
      mine.savesRunning += 1;
      try {
        const result = await run();
        saved = result.profile;
        return result;
      } finally {
        mine.savesRunning -= 1;
        if (mine === current) {
          if (saved) {
            mine.savedCount += 1;
            mine.held = null;
            show(saved);
          } else if (mine.held && mine.savesRunning === 0) {
            const { profile } = mine.held;
            mine.held = null;
            show(profile);
          }
        }
      }
    },
  };
}
