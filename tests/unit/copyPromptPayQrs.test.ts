import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import {
  copyPromptPayQrs,
  reportLines,
} from '../../scripts/copy-promptpay-qrs';

const USER = '11111111-2222-3333-4444-555555555555';
const STEM = '1760000000000-somchai-jaidee';
const PATH = `${USER}/${STEM}.png`;

const db = {
  storage: {
    from: (bucket: string) => ({
      list: async (folder: string) => {
        if (bucket !== 'promptpay-qrs') return { data: [], error: null };
        const data = folder
          ? [{ id: 'object-1', name: `${STEM}.png` }]
          : [{ id: null, name: USER }];
        return { data, error: null };
      },
      copy: async () => ({
        error: { message: `could not copy ${PATH} (${STEM}) for ${USER}` },
      }),
    }),
  },
} as unknown as SupabaseClient;

describe('copy-promptpay-qrs', () => {
  it('names a failed object without its user ID or filename', async () => {
    const result = await copyPromptPayQrs(db, { apply: true });
    const report = reportLines(result, true).join('\n');
    expect(report).toContain('Failed: 1');
    expect(report).toContain('object object-1: could not copy <path>');
    expect(report).not.toContain(USER);
    expect(report).not.toContain('somchai');
  });
});
