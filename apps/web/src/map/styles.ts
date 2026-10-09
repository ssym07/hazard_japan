import type { StyleSpecification } from 'maplibre-gl';

export type MapStyleId = 'light' | 'dark' | 'gsi';

export const MAP_STYLES: Record<MapStyleId, { label: string; url: string; attribution: string }> = {
  light: {
    label: 'ライト',
    url: 'https://tiles.openfreemap.org/styles/positron',
    attribution: '© OpenFreeMap © OpenMapTiles © OpenStreetMap contributors',
  },
  dark: {
    label: 'ダーク',
    url: 'https://tiles.openfreemap.org/styles/dark',
    attribution: '© OpenFreeMap © OpenMapTiles © OpenStreetMap contributors',
  },
  gsi: {
    label: '地理院',
    url: 'https://gsi-cyberjapan.github.io/optimal_bvmap/style/std.json',
    attribution: '国土地理院ベクトルタイル',
  },
};

const JA_NAME = ['coalesce', ['get', 'name:ja'], ['get', 'name:nonlatin'], ['get', 'name']];

/** OpenFreeMap の「英語＋現地語」併記ラベルを日本語表記に置き換える */
function localizeLabels(style: StyleSpecification): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map((l) => {
      if (l.type !== 'symbol' || !l.layout?.['text-field']) return l;
      if (!JSON.stringify(l.layout['text-field']).includes('"name')) return l;
      return { ...l, layout: { ...l.layout, 'text-field': JA_NAME as never } };
    }),
  };
}

/** OpenFreeMap Dark はほぼ黒一色なので、陸・海・ラベルを明るめに調整する */
function brightenDark(style: StyleSpecification): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map((l) => {
      if (l.type === 'background') return { ...l, paint: { ...l.paint, 'background-color': '#2b3748' } };
      if (l.type === 'fill' && l.id === 'water') return { ...l, paint: { ...l.paint, 'fill-color': '#111a2b' } };
      if (l.type === 'line' && l.id.includes('boundary')) return { ...l, paint: { ...l.paint, 'line-color': '#7c8ba1' } };
      if (l.type === 'line' && l.id === 'waterway') return { ...l, paint: { ...l.paint, 'line-color': '#111a2b' } };
      if (l.type === 'symbol' && l.layout?.['text-field']) {
        return { ...l, paint: { ...l.paint, 'text-color': '#d5dde8', 'text-halo-color': '#111a2b', 'text-halo-width': 1.2 } };
      }
      return l;
    }),
  };
}

const cache = new Map<MapStyleId, Promise<StyleSpecification>>();

export function loadStyle(id: MapStyleId): Promise<StyleSpecification> {
  let p = cache.get(id);
  if (!p) {
    p = fetch(MAP_STYLES[id].url)
      .then((r) => r.json() as Promise<StyleSpecification>)
      .then((s) => (id === 'gsi' ? s : id === 'dark' ? brightenDark(localizeLabels(s)) : localizeLabels(s)));
    cache.set(id, p);
  }
  return p;
}
