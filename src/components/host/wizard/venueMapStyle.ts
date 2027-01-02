import type {
  ExpressionSpecification,
  FilterSpecification,
  LayerSpecification,
  StyleSpecification,
} from 'maplibre-gl';
import type { Language } from '../../../../shared/i18n/language';

const TILES = 'https://tiles.openfreemap.org';

export interface MapPalette {
  land: string;
  block: string;
  building: string;
  buildingEdge: string;
  grass: string;
  park: string;
  water: string;
  canal: string;
  road: string;
  roadEdge: string;
  motorway: string;
  motorwayEdge: string;
  rail: string;
  roadText: string;
  placeText: string;
  waterText: string;
  halo: string;
}

// The map draws on a canvas, which cannot read the CSS design tokens
export const SOFT_SLATE: MapPalette = {
  land: '#e9edf4',
  block: '#e3e8f0',
  building: '#d9dfe9',
  buildingEdge: '#cbd3e0',
  grass: '#e6ece2',
  park: '#d8e7dd',
  water: '#b7cfe9',
  canal: '#90b4d8',
  road: '#ffffff',
  roadEdge: '#cfd6e1',
  motorway: '#f9e1b8',
  motorwayEdge: '#ecc88c',
  rail: '#a9b4c5',
  roadText: '#3d4a60',
  placeText: '#5f6f89',
  waterText: '#47749f',
  halo: '#ffffff',
};

function byZoom(...stops: number[]): ExpressionSpecification {
  return [
    'interpolate',
    ['exponential', 1.5],
    ['zoom'],
    ...stops,
  ] as unknown as ExpressionSpecification;
}

const ROADS = [
  {
    id: 'path',
    classes: ['path', 'pedestrian'],
    minzoom: 15,
    width: [15, 0.5, 18, 4],
  },
  {
    id: 'service',
    classes: ['service', 'track'],
    minzoom: 14,
    width: [14, 0.8, 16, 3, 18, 11],
  },
  {
    id: 'minor',
    classes: ['minor'],
    minzoom: 12,
    width: [12, 0.5, 16, 7, 18, 20],
  },
  {
    id: 'secondary',
    classes: ['secondary', 'tertiary'],
    minzoom: 9,
    width: [9, 0.5, 13, 2.5, 16, 12, 18, 30],
  },
  {
    id: 'primary',
    classes: ['primary', 'trunk'],
    minzoom: 7,
    width: [7, 0.5, 13, 3.5, 16, 16, 18, 38],
  },
  {
    id: 'motorway',
    classes: ['motorway'],
    minzoom: 5,
    width: [5, 0.5, 13, 4, 16, 18, 18, 42],
  },
];

function roadFilter(classes: string[]): FilterSpecification {
  return [
    'all',
    [
      'match',
      ['geometry-type'],
      ['LineString', 'MultiLineString'],
      true,
      false,
    ],
    ['match', ['get', 'class'], classes, true, false],
  ];
}

function roadLayers(palette: MapPalette): LayerSpecification[] {
  const line = (
    road: (typeof ROADS)[number],
    edge: boolean,
  ): LayerSpecification => {
    const motorway = road.id === 'motorway';
    const color = motorway
      ? [palette.motorway, palette.motorwayEdge]
      : [palette.road, palette.roadEdge];
    return {
      id: `road-${road.id}${edge ? '-edge' : ''}`,
      type: 'line',
      source: 'map',
      'source-layer': 'transportation',
      minzoom: edge ? Math.max(road.minzoom, 12) : road.minzoom,
      filter: roadFilter(road.classes),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': color[edge ? 1 : 0],
        'line-width': byZoom(
          ...road.width.map((value, i) =>
            edge && i % 2 ? value + 1.5 : value,
          ),
        ),
      },
    };
  };
  // All edges go under all roads, so crossings look joined
  return [
    ...ROADS.filter(({ id }) => id !== 'path').map((road) => line(road, true)),
    ...ROADS.map((road) => line(road, false)),
  ];
}

export function venueMapStyle(
  language: Language,
  palette: MapPalette = SOFT_SLATE,
): StyleSpecification {
  const name: ExpressionSpecification =
    language === 'th'
      ? ['coalesce', ['get', 'name:th'], ['get', 'name']]
      : [
          'coalesce',
          ['get', 'name:en'],
          ['get', 'name:latin'],
          ['get', 'name'],
        ];
  const halo = { 'text-halo-color': palette.halo, 'text-halo-width': 1.6 };
  const fill = (
    id: string,
    sourceLayer: string,
    color: string,
    classes?: string[],
  ): LayerSpecification => ({
    id,
    type: 'fill',
    source: 'map',
    'source-layer': sourceLayer,
    ...(classes && {
      filter: ['match', ['get', 'class'], classes, true, false],
    }),
    paint: { 'fill-color': color },
  });

  return {
    version: 8,
    glyphs: `${TILES}/fonts/{fontstack}/{range}.pbf`,
    sources: { map: { type: 'vector', url: `${TILES}/planet` } },
    layers: [
      {
        id: 'land',
        type: 'background',
        paint: { 'background-color': palette.land },
      },
      fill('block', 'landuse', palette.block, [
        'residential',
        'commercial',
        'retail',
        'industrial',
      ]),
      fill('grass', 'landcover', palette.grass, [
        'grass',
        'farmland',
        'wetland',
      ]),
      fill('park', 'park', palette.park),
      fill('wood', 'landcover', palette.park, ['wood']),
      fill('pitch', 'landuse', palette.grass, ['pitch', 'cemetery', 'track']),
      {
        id: 'canal',
        type: 'line',
        source: 'map',
        'source-layer': 'waterway',
        filter: ['!=', ['get', 'brunnel'], 'tunnel'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': palette.canal,
          'line-width': byZoom(11, 0.6, 14, 2, 18, 12),
        },
      },
      // Over the canals, so a river shows no centre line
      fill('water', 'water', palette.water),
      {
        id: 'building',
        type: 'fill',
        source: 'map',
        'source-layer': 'building',
        minzoom: 13,
        paint: {
          'fill-color': palette.building,
          'fill-outline-color': palette.buildingEdge,
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, 1],
        },
      },
      ...roadLayers(palette),
      {
        id: 'rail',
        type: 'line',
        source: 'map',
        'source-layer': 'transportation',
        minzoom: 12,
        filter: roadFilter(['rail', 'transit']),
        paint: {
          'line-color': palette.rail,
          'line-width': byZoom(12, 0.8, 16, 1.6, 18, 2.5),
          'line-dasharray': [3, 2],
        },
      },
      {
        id: 'water-name',
        type: 'symbol',
        source: 'map',
        'source-layer': 'water_name',
        layout: {
          'text-field': name,
          'text-font': ['Noto Sans Regular'],
          'text-size': 12,
          'text-max-width': 7,
        },
        paint: { 'text-color': palette.waterText, ...halo },
      },
      {
        id: 'road-name',
        type: 'symbol',
        source: 'map',
        'source-layer': 'transportation_name',
        minzoom: 13,
        filter: [
          'step',
          ['zoom'],
          [
            'match',
            ['get', 'class'],
            ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'],
            true,
            false,
          ],
          15.5,
          ['match', ['get', 'class'], ['path', 'ferry'], false, true],
        ],
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 260,
          'text-field': name,
          'text-font': ['Noto Sans Regular'],
          'text-size': byZoom(13, 11, 18, 14),
        },
        paint: { 'text-color': palette.roadText, ...halo },
      },
      // A few landmarks, so the Host can check the pin
      {
        id: 'landmark-name',
        type: 'symbol',
        source: 'map',
        'source-layer': 'poi',
        minzoom: 15.5,
        filter: ['<=', ['get', 'rank'], 12],
        layout: {
          'text-field': name,
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
          'text-max-width': 8,
          'text-padding': 12,
          'symbol-sort-key': ['get', 'rank'],
        },
        paint: { 'text-color': palette.placeText, ...halo },
      },
      {
        id: 'place-name',
        type: 'symbol',
        source: 'map',
        'source-layer': 'place',
        minzoom: 9,
        maxzoom: 17,
        filter: [
          'match',
          ['get', 'class'],
          ['city', 'town', 'village', 'suburb', 'quarter', 'neighbourhood'],
          true,
          false,
        ],
        layout: {
          'text-field': name,
          'text-font': ['Noto Sans Regular'],
          'text-size': byZoom(9, 11, 16, 14),
          'text-max-width': 8,
          'text-padding': 8,
        },
        paint: { 'text-color': palette.placeText, ...halo },
      },
    ],
  };
}
