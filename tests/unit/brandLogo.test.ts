import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GooodStuffLogo } from '../../src/components/Brand';

describe('GooodStuffLogo', () => {
  it('has a role that allows its name (#705)', () => {
    expect(renderToStaticMarkup(createElement(GooodStuffLogo))).toContain(
      'role="img" aria-label="Goooodstuff"',
    );
  });
});
