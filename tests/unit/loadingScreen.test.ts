// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LoadingScreen } from '../../src/components/LoadingScreen';

describe('LoadingScreen', () => {
  it('renders the message in the shared Checkout loading look', () => {
    const html = renderToStaticMarkup(
      createElement(LoadingScreen, { message: 'Loading your Ticket…' }),
    );
    expect(html).toContain('Loading your Ticket…');
    expect(html).toContain('role="status"');
    expect(html).toContain('animate-spin');
    expect(html).toContain('text-muted-foreground');
    expect(html).toContain('flex-1');
  });
});
