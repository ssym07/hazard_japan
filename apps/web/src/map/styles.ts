import type { StyleSpecification } from 'maplibre-gl';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';

export const MAP_ATTRIBUTION = '© OpenFreeMap © OpenMapTiles © OpenStreetMap contributors';

const JA_NAME = ['coalesce', ['get', 'name:ja'], ['get', 'name:nonlatin'], ['get', 'name']];

/**
 * OpenFreeMap Dark を調整する。
 * - 「英語＋現地語」併記のラベルを日本語表記にする
 * - 元はほぼ黒一色なので、陸・海・ラベルを明るめにする
 */
function adjust(style: StyleSpecification): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map((l) => {
      if (l.type === 'background') return { ...l, paint: { ...l.paint, 'background-color': '#2b3748' } };
      if (l.type === 'fill' && l.id === 'water') return { ...l, paint: { ...l.paint, 'fill-color': '#111a2b' } };
      if (l.type === 'line' && l.id.includes('boundary')) return { ...l, paint: { ...l.paint, 'line-color': '#7c8ba1' } };
      if (l.type === 'line' && l.id === 'waterway') return { ...l, paint: { ...l.paint, 'line-color': '#111a2b' } };
      if (l.type === 'symbol' && l.layout?.['text-field']) {
        const named = JSON.stringify(l.layout['text-field']).includes('"name');
        return {
          ...l,
          layout: named ? { ...l.layout, 'text-field': JA_NAME as never } : l.layout,
          paint: { ...l.paint, 'text-color': '#d5dde8', 'text-halo-color': '#111a2b', 'text-halo-width': 1.2 },
        };
      }
      return l;
    }),
  };
}

let cache: Promise<StyleSpecification> | null = null;

export function loadDarkStyle(): Promise<StyleSpecification> {
  cache ??= fetch(STYLE_URL)
    .then((r) => r.json() as Promise<StyleSpecification>)
    .then(adjust);
  return cache;
}
