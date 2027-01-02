import { useEffect, useRef, useState } from 'react';
import { Map as MapLibreMap, Marker, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { MapPin } from '../../../../shared/types';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import { useLanguage } from '../../../i18n/useLanguage';
import { venueMapStyle } from './venueMapStyle';

// The bundler moves the library, so it cannot find its worker file by itself
setWorkerUrl(new URL(workerUrl, window.location.href).href);

const BANGKOK: [number, number] = [100.5347, 13.7466];
const PIN_ZOOM = 16;
const CITY_ZOOM = 11;

export interface VenueMapProps {
  pin: MapPin | null;
  onChange: (pin: MapPin) => void;
}

export default function VenueMap({ pin, onChange }: VenueMapProps) {
  const { t } = useHostListingTranslation();
  const language = useLanguage();
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const latest = useRef({ pin, onChange, t, language });
  latest.current = { pin, onChange, t, language };
  const placedHere = useRef(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    const { pin: start, t: text } = latest.current;
    let created: MapLibreMap;
    try {
      created = new MapLibreMap({
        container: container.current,
        style: venueMapStyle(latest.current.language),
        center: start ? [start.lng, start.lat] : BANGKOK,
        zoom: start ? PIN_ZOOM : CITY_ZOOM,
        // One finger still scrolls the form
        cooperativeGestures: true,
        attributionControl: { compact: true },
        locale: {
          'Map.Title': text('wizard.meetingPoint.mapLabel'),
          'CooperativeGesturesHandler.MobileHelpText': text(
            'wizard.meetingPoint.mapTwoFingers',
          ),
          'CooperativeGesturesHandler.WindowsHelpText': text(
            'wizard.meetingPoint.mapScroll',
          ),
          'CooperativeGesturesHandler.MacHelpText': text(
            'wizard.meetingPoint.mapScroll',
          ),
        },
      });
    } catch {
      // No WebGL on this device
      setFailed(true);
      return;
    }
    // The map credits start closed behind their (i) button; MapLibre opens them by default
    const credits = container.current.querySelector('.maplibregl-ctrl-attrib');
    credits?.classList.add('maplibregl-compact');
    credits?.classList.remove('maplibregl-compact-show');
    credits?.removeAttribute('open');
    created.on('click', ({ lngLat }) => {
      placedHere.current = true;
      latest.current.onChange({ lat: lngLat.lat, lng: lngLat.lng });
    });
    map.current = created;
    return () => {
      created.remove();
      map.current = null;
      marker.current = null;
    };
  }, []);

  const lat = pin?.lat;
  const lng = pin?.lng;
  useEffect(() => {
    const current = map.current;
    if (!current) return;
    if (lat === undefined || lng === undefined) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (!marker.current) {
      const created = new Marker({ draggable: true, color: 'var(--brand)' });
      created.on('dragend', () => {
        const at = created.getLngLat();
        placedHere.current = true;
        latest.current.onChange({ lat: at.lat, lng: at.lng });
      });
      marker.current = created;
    }
    marker.current.setLngLat([lng, lat]).addTo(current);
    // A pin from a link or the search moves the map; the Host's own tap does not
    if (!placedHere.current) {
      current.jumpTo({ center: [lng, lat], zoom: PIN_ZOOM });
    }
    placedHere.current = false;
  }, [lat, lng]);

  if (failed) {
    return (
      <p role="alert" className="text-[12px] text-muted-foreground">
        {t('wizard.meetingPoint.mapFailed')}
      </p>
    );
  }
  return (
    <div
      ref={container}
      data-testid="venue-map"
      className="h-52 w-full overflow-hidden rounded-[16px] border border-border"
    />
  );
}
