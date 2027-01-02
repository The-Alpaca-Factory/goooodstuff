import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';
import { venueMapStyle } from '../../src/components/host/wizard/venueMapStyle';

describe('venueMapStyle', () => {
  it.each(['en', 'th'] as const)('is a valid map style in %s', (language) => {
    expect(validateStyleMin(venueMapStyle(language))).toEqual([]);
  });

  it('labels the map in the language of the app', () => {
    expect(JSON.stringify(venueMapStyle('th'))).toContain('name:th');
    expect(JSON.stringify(venueMapStyle('en'))).toContain('name:en');
  });
});
