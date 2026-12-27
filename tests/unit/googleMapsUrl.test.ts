import { describe, expect, it } from 'vitest';
import { isListingUsingStudioLocation } from '../../src/utils/listingForm';
import { getSafeGoogleMapsUrl } from '../../shared/utils/url';
import {
  ACCEPTED_MAPS_URLS,
  REFUSED_MAPS_URLS,
} from '../helpers/googleMapsUrls';

describe('getSafeGoogleMapsUrl (#698)', () => {
  it.each(ACCEPTED_MAPS_URLS)('accepts %s', (url) => {
    expect(getSafeGoogleMapsUrl(`  ${url}  `)).toBe(url);
  });

  it.each(REFUSED_MAPS_URLS)('refuses %s', (url) => {
    expect(getSafeGoogleMapsUrl(url)).toBeNull();
  });
});

it('shows a saved refused link in the form, not the Studio default', () => {
  const studio = {
    default_google_maps_url: 'https://maps.app.goo.gl/studio',
    default_meeting_point: 'Soi 1',
  };
  expect(
    isListingUsingStudioLocation(
      { googleMapsUrl: 'https://example.com/old', meetingPoint: 'Soi 1' },
      studio,
    ),
  ).toBe(false);
});
