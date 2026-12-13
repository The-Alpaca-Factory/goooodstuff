import type { User } from '@supabase/supabase-js';
import { useEffect, useRef, useState } from 'react';
import type { ProfileRow } from '../lib/supabase';

export function useHostAccountForm(
  dbProfile: ProfileRow | null,
  user: User | null,
  initialName: string,
  initialEmail: string,
) {
  const hydratedRef = useRef(false);
  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState(initialEmail);
  const [authEmail, setAuthEmail] = useState(initialEmail);

  // One shot: without the guard, clearing the name would refill it from the profile
  useEffect(() => {
    if (!dbProfile || hydratedRef.current) return;
    hydratedRef.current = true;
    if (!name && dbProfile.display_name.trim()) {
      setName(dbProfile.display_name.trim());
    }
    const dbEmail = user?.email?.trim() || dbProfile.email?.trim() || '';
    if (!email && dbEmail) {
      setEmail(dbEmail);
    }
    if (!authEmail && dbEmail) {
      setAuthEmail(dbEmail);
    }
  }, [dbProfile, user, name, email, authEmail]);

  return { name, setName, email, setEmail, authEmail, setAuthEmail };
}
