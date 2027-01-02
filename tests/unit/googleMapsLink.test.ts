import { describe, expect, it } from 'vitest';
import {
  findGoogleMapsUrl,
  googleMapsUrlForPin,
  isPinOnlyGoogleMapsUrl,
  readGoogleMapsPlace,
  toMapPin,
} from '../../shared/utils/googleMapsLink';
import { getSafeGoogleMapsUrl } from '../../shared/utils/url';

describe('readGoogleMapsPlace', () => {
  it('uses the place pin, not the centre of the view', () => {
    expect(
      readGoogleMapsPlace(
        'https://www.google.com/maps/place/River+City+Bangkok/@13.7219581,100.4907694,14.52z/data=!3m1!5s0x30e2:0x6f37!4m6!3m5!1s0x30e2:0x7835!8m2!3d13.7302124!4d100.5132654!16s%2Fm%2F0411bj6?entry=tts',
      ),
    ).toEqual({
      pin: { lat: 13.7302124, lng: 100.5132654 },
      name: 'River City Bangkok',
    });
  });

  it('reads a Thai name', () => {
    expect(
      readGoogleMapsPlace(
        `https://www.google.com/maps/place/${encodeURIComponent('ช่างชุ่ย')}/data=!8m2!3d13.789!4d100.4711`,
      ).name,
    ).toBe('ช่างชุ่ย');
  });

  it('gives only the text for a share from the phone app', () => {
    expect(
      readGoogleMapsPlace(
        'https://maps.google.com/?q=Shindo+Ramen,+65/29+Salaya&ftid=0x30e2:0x1ed0&entry=gps',
      ),
    ).toEqual({ pin: null, name: 'Shindo Ramen, 65/29 Salaya' });
  });

  it.each([
    'https://www.google.com/maps/search/?api=1&query=13.7111%2C100.5412',
    'https://maps.google.com/?q=13.7111,100.5412',
    'https://www.google.com/maps/search/13.7111,+100.5412',
  ])('reads plain coordinates from %s', (url) => {
    expect(readGoogleMapsPlace(url)).toEqual({
      pin: { lat: 13.7111, lng: 100.5412 },
      name: null,
    });
  });

  it('reads a dropped pin without using its degrees as the name', () => {
    expect(
      readGoogleMapsPlace(
        `https://www.google.com/maps/place/${encodeURIComponent('13°42\'40.0"N 100°32\'28.3"E')}/@13.7,100.5,17z/data=!8m2!3d13.7111!4d100.5412`,
      ),
    ).toEqual({ pin: { lat: 13.7111, lng: 100.5412 }, name: null });
  });

  it.each([
    'https://www.google.com/maps/@13.7,100.5,15z',
    'https://www.google.com/maps/dir/A/B/data=!3d13.7!4d100.5',
    'https://example.com/maps/place/X/data=!3d13.7!4d100.5',
    'https://www.google.com/maps/place/%E0%A4%A/data=!3d13.7!4d100.5',
    'not a link',
  ])('finds no pin in %s', (url) => {
    expect(readGoogleMapsPlace(url).pin).toBeNull();
  });
});

describe('findGoogleMapsUrl', () => {
  it('finds the link in shared text, and ignores an address', () => {
    expect(
      findGoogleMapsUrl(
        'River City\nhttps://maps.app.goo.gl/8kJ9LSKNC8QHNm349',
      ),
    ).toBe('https://maps.app.goo.gl/8kJ9LSKNC8QHNm349');
    expect(findGoogleMapsUrl('Soi Ari 4, Bangkok')).toBeNull();
  });
});

describe('googleMapsUrlForPin', () => {
  it('makes a link that the app accepts and can read back', () => {
    const url = googleMapsUrlForPin({ lat: 13.7111, lng: 100.5412 });
    expect(getSafeGoogleMapsUrl(url)).toBe(url);
    expect(isPinOnlyGoogleMapsUrl(url)).toBe(true);
    expect(isPinOnlyGoogleMapsUrl('https://maps.app.goo.gl/abc')).toBe(false);
  });
});

it('toMapPin refuses missing and impossible coordinates', () => {
  expect(toMapPin(null, 100)).toBeNull();
  expect(toMapPin(91, 100)).toBeNull();
  expect(toMapPin(0, 0)).toEqual({ lat: 0, lng: 0 });
});
