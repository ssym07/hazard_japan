import { INTENSITY_COLOR, type EewEvent, type Intensity, type QuakeEvent } from '@hazard/shared';
import maplibregl, { type GeoJSONSource, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';

const STYLE: StyleSpecification = {
  version: 8,
  sources: {
    gsi: {
      type: 'raster',
      tiles: ['https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png'],
      tileSize: 256,
      minzoom: 2,
      maxzoom: 18,
      attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noreferrer">地理院タイル</a>',
    },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#0b0f14' } },
    {
      id: 'gsi',
      type: 'raster',
      source: 'gsi',
      // ダークテーマに馴染むよう淡色地図を暗く落とす
      paint: { 'raster-brightness-max': 0.45, 'raster-saturation': -0.6, 'raster-contrast': 0.15 },
    },
  ],
};

const INTENSITY_ORDER: Intensity[] = ['1', '2', '3', '4', '5-', '5-?', '5+', '6-', '6+', '7'];
const colorExpr = [
  'match',
  ['get', 'intensity'],
  ...INTENSITY_ORDER.flatMap((i) => [i, INTENSITY_COLOR[i].bg]),
  '#9ca3af',
] as unknown as maplibregl.ExpressionSpecification;

const JAPAN_BOUNDS: [[number, number], [number, number]] = [
  [122, 24],
  [149, 46],
];

interface Props {
  quakes: QuakeEvent[];
  eews: EewEvent[];
  selectedKey: string | null;
  onSelect: (eventKey: string) => void;
}

function quakeFeatures(quakes: QuakeEvent[], selectedKey: string | null): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: quakes.flatMap((q, idx) =>
      q.hypocenter
        ? [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [q.hypocenter.position.lng, q.hypocenter.position.lat] },
              properties: {
                eventKey: q.eventKey,
                intensity: q.maxIntensity ?? '',
                magnitude: q.hypocenter.magnitude ?? 3,
                latest: idx === 0,
                selected: q.eventKey === selectedKey,
                // 新しいものほど手前に描画
                order: -idx,
              },
            } satisfies GeoJSON.Feature,
          ]
        : [],
    ),
  };
}

export function MapView({ quakes, eews, selectedKey, onSelect }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const eewMarkers = useRef<maplibregl.Marker[]>([]);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const map = new maplibregl.Map({
      container: container.current!,
      style: STYLE,
      bounds: JAPAN_BOUNDS,
      fitBoundsOptions: { padding: 8 },
      maxBounds: [
        [105, 15],
        [165, 55],
      ],
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.on('load', () => {
      map.addSource('quakes', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({
        id: 'quake-halo',
        type: 'circle',
        source: 'quakes',
        filter: ['any', ['get', 'latest'], ['get', 'selected']],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['get', 'magnitude'], 2, 10, 7, 30],
          'circle-color': 'transparent',
          'circle-stroke-color': '#f87171',
          'circle-stroke-width': 2,
        },
      });
      map.addLayer({
        id: 'quake-circles',
        type: 'circle',
        source: 'quakes',
        layout: { 'circle-sort-key': ['get', 'order'] },
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['get', 'magnitude'], 2, 4, 7, 20],
          'circle-color': colorExpr,
          'circle-opacity': 0.85,
          'circle-stroke-color': '#0b0f14',
          'circle-stroke-width': 1,
        },
      });
      map.on('click', 'quake-circles', (e) => {
        const key = e.features?.[0]?.properties?.eventKey as string | undefined;
        if (key) onSelectRef.current(key);
      });
      map.on('mouseenter', 'quake-circles', () => (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', 'quake-circles', () => (map.getCanvas().style.cursor = ''));
      mapRef.current = map;
      setReady(true);
    });
    return () => {
      mapRef.current = null;
      setReady(false);
      map.remove();
    };
  }, []);

  // 震源の更新
  useEffect(() => {
    if (!ready) return;
    mapRef.current?.getSource<GeoJSONSource>('quakes')?.setData(quakeFeatures(quakes, selectedKey));
  }, [ready, quakes, selectedKey]);

  // 選択した地震へ移動
  useEffect(() => {
    const q = quakes.find((x) => x.eventKey === selectedKey);
    if (q?.hypocenter && mapRef.current) {
      mapRef.current.flyTo({ center: [q.hypocenter.position.lng, q.hypocenter.position.lat], zoom: 6.5, speed: 1.4 });
    }
    // quakes の更新では移動しない
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey]);

  // 緊急地震速報の震源（× マーカー）
  useEffect(() => {
    eewMarkers.current.forEach((m) => m.remove());
    eewMarkers.current = [];
    const map = mapRef.current;
    if (!ready || !map) return;
    for (const e of eews) {
      if (!e.hypocenter) continue;
      const el = document.createElement('div');
      el.className = 'eew-marker';
      el.textContent = '×';
      eewMarkers.current.push(
        new maplibregl.Marker({ element: el }).setLngLat([e.hypocenter.position.lng, e.hypocenter.position.lat]).addTo(map),
      );
    }
  }, [ready, eews]);

  return <div ref={container} className="h-full w-full" />;
}
