// ライブカメラの目印の「よける範囲」。
// カメラの目印は HTML のマーカーで、地図（canvas）より常に上に重なるため、地図に描く文字（気温の数字など）がその下に隠れる。
// 目印と同じ位置・大きさに透明なアイコンを地図側にも置き、文字の配置がそれをよけるようにする（見た目は変わらない）。
// 目印の大きさは index.css の .camera-marker__icon に合わせている（通常 22px、広域表示 10px、選択中 約 29px）。

import type maplibregl from 'maplibre-gl';

const IMAGE = 'camera-hitbox';
/** 透明なアイコンの大きさ（px）。icon-size で目印の大きさに合わせる */
const SIZE = 32;
/** これより縮小すると目印が小さくなる（MapView の cams-compact と同じ） */
const COMPACT_ZOOM = 5.8;

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** 文字をよけさせたいレイヤー（気温など）より後に追加する（上のレイヤーから順に配置が決まるため） */
export function addCameraHitboxLayer(map: maplibregl.Map) {
  if (!map.hasImage(IMAGE)) map.addImage(IMAGE, { width: SIZE, height: SIZE, data: new Uint8Array(SIZE * SIZE * 4) });
  map.addSource('camera-hitboxes', { type: 'geojson', data: EMPTY });
  // 目印の大きさ + 少しの余白
  const size = (px: number) => (px + 4) / SIZE;
  map.addLayer({
    id: 'camera-hitbox',
    type: 'symbol',
    source: 'camera-hitboxes',
    layout: {
      'icon-image': IMAGE,
      'icon-size': [
        'step',
        ['zoom'],
        ['case', ['get', 'active'], size(29), size(10)],
        COMPACT_ZOOM,
        ['case', ['get', 'active'], size(29), size(22)],
      ] as unknown as maplibregl.ExpressionSpecification,
      // 目印は必ずある（間引かれない）が、ほかの文字はここをよける
      'icon-allow-overlap': true,
      'icon-ignore-placement': false,
    },
    paint: { 'icon-opacity': 0 },
  });
}

export function updateCameraHitboxes(map: maplibregl.Map, cameras: { id: string; lat: number; lng: number }[], activeId: string | undefined) {
  map.getSource<maplibregl.GeoJSONSource>('camera-hitboxes')?.setData({
    type: 'FeatureCollection',
    features: cameras.map((c) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [c.lng, c.lat] },
      properties: { active: c.id === activeId },
    })),
  });
}
