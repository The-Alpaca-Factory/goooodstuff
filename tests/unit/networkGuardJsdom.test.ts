// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { itBlocksSockets } from './helpers/socketGuardCases';

describe('unit test network guard in jsdom', () => {
  it('runs in jsdom', () => {
    expect(window.document).toBeDefined();
  });

  itBlocksSockets();
});
