// 地震情報／細分区域のポリゴン（scripts/build-eew-areas.sh で生成）。
// 緊急地震速報の予想震度と、地震情報の地域別震度の塗り分けで共用する。初回の利用時に読み込む。

export type AreaFeature = GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon, { code: string; name: string }>;

export interface AreaIndex {
  byCode: Map<string, AreaFeature>;
  byName: Map<string, AreaFeature>;
}

/** 地域名の表記ゆれ（全角数字など）を吸収する */
export const normalizeAreaName = (name: string) => name.normalize('NFKC').replace(/\s/g, '');

const polygons = (g: AreaFeature['geometry']): GeoJSON.Position[][][] => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

let promise: Promise<AreaIndex> | null = null;

export function loadAreaIndex(): Promise<AreaIndex> {
  promise ??= fetch('/geo/eew-areas.json')
    .then((r) => r.json() as Promise<GeoJSON.FeatureCollection<AreaFeature['geometry'], AreaFeature['properties']>>)
    .then((fc) => {
      // 島などで同じ地域が複数のフィーチャーに分かれている場合は MultiPolygon にまとめる
      const byCode = new Map<string, AreaFeature>();
      for (const f of fc.features as AreaFeature[]) {
        // 簡略化で形が消えた（geometry が null の）地域は塗れないので除く
        if (!f.geometry) continue;
        const cur = byCode.get(f.properties.code);
        byCode.set(f.properties.code, cur ? { ...cur, geometry: { type: 'MultiPolygon', coordinates: [...polygons(cur.geometry), ...polygons(f.geometry)] } } : f);
      }
      const byName = new Map([...byCode.values()].map((f) => [normalizeAreaName(f.properties.name), f]));
      return { byCode, byName };
    });
  promise.catch(() => (promise = null));
  return promise;
}

/** ポリゴンのおおよその中心（最も大きい外周の頂点の平均）。震度ラベルの位置に使う */
export function labelPoint(geom: AreaFeature['geometry']): [number, number] {
  const rings = geom.type === 'Polygon' ? [geom.coordinates[0]!] : geom.coordinates.map((p) => p[0]!);
  const ring = rings.reduce((a, b) => (b.length > a.length ? b : a));
  let sx = 0;
  let sy = 0;
  for (const [lng, lat] of ring) {
    sx += lng!;
    sy += lat!;
  }
  return [sx / ring.length, sy / ring.length];
}
