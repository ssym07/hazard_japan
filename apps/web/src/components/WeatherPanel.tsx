import { maxWarningLevel, type AreaWarning, type RiverFlood, type WarningElem, type WarningLevel } from '@hazard/shared';
import { useEffect, useState, type ReactNode } from 'react';
import { formatHM, formatTime } from '../format';
import { fitMapTo } from '../map/MapView';
import { hazardIconUrl, warningColor } from '../map/hazardIcons';
import { loadWarningAreas, riverFeature, shortAreaName, type Bounds } from '../map/warningLayers';
import type { WeatherWarnings } from '../stores/events';
import { Panel } from './Panel';

/** 段階のバッジ。色は地図と同じ（黄色系、大雪はローズ系）で、段階が上がるほど枠を強くする */
const LEVEL_RING: Record<WarningLevel, string> = {
  2: '',
  3: '',
  4: 'ring-1 ring-yellow-200/70',
  5: 'ring-2 ring-yellow-100',
};

const PREFS = [
  '北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県', '茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県',
  '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県', '静岡県', '愛知県', '三重県', '滋賀県', '京都府', '大阪府', '兵庫県',
  '奈良県', '和歌山県', '鳥取県', '島根県', '岡山県', '広島県', '山口県', '徳島県', '香川県', '愛媛県', '高知県', '福岡県', '佐賀県', '長崎県',
  '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県',
];
/** 区域コードの先頭 2 桁は都道府県コード */
const prefOf = (code: string) => PREFS[Number(code.slice(0, 2)) - 1] ?? '';

type GeomCoords = GeoJSON.Position[][][];
const polys = (g: GeoJSON.Polygon | GeoJSON.MultiPolygon): GeomCoords => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

/** 区域コード → 区域名・形（名前の表示と「地図で見る」に使う）。警報以上が出ているときだけ読み込む */
function useAreaIndex(need: boolean) {
  const [index, setIndex] = useState<Awaited<ReturnType<typeof loadWarningAreas>> | null>(null);
  useEffect(() => {
    if (!need || index) return;
    let cancelled = false;
    loadWarningAreas().then((i) => !cancelled && setIndex(i), () => {});
    return () => {
      cancelled = true;
    };
  }, [need, index]);
  return index;
}

function boundsOf(points: GeoJSON.Position[]): Bounds | null {
  if (points.length === 0) return null;
  const lngs = points.map((p) => p[0]!);
  const lats = points.map((p) => p[1]!);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}

interface Group {
  /** 「レベル４土砂災害危険警報」など */
  name: string;
  elem: WarningElem;
  level: WarningLevel;
  /** 災害アイコン（絵柄のある種類のみ） */
  icon: string | null;
  /** 都道府県ごとの区域コード */
  byPref: Map<string, string[]>;
}

/** 種類（名前）ごとに、発表中の区域を都道府県別にまとめる。高い段階から並べる */
function groupByKind(areas: AreaWarning[], filter: (k: AreaWarning['kinds'][number]) => boolean): Group[] {
  const groups = new Map<string, Group>();
  for (const a of areas) {
    for (const k of a.kinds) {
      if (!filter(k)) continue;
      let g = groups.get(k.name);
      if (!g) groups.set(k.name, (g = { name: k.name, elem: k.elem, level: k.level, icon: hazardIconUrl(k.elem, k.level), byPref: new Map() }));
      const pref = prefOf(a.code);
      g.byPref.set(pref, [...(g.byPref.get(pref) ?? []), a.code]);
    }
  }
  return [...groups.values()].sort((a, b) => b.level - a.level);
}

function Badge({ elem, level, children }: { elem: WarningElem; level: WarningLevel; children: string }) {
  return (
    <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-bold text-stone-900 ${LEVEL_RING[level]}`} style={{ backgroundColor: warningColor(elem, level) }}>
      {children.normalize('NFKC')}
    </span>
  );
}

function RiverRow({ r }: { r: RiverFlood }) {
  const [missing, setMissing] = useState(false);
  const show = async () => {
    const f = await riverFeature(r.riverCode);
    const b = f && boundsOf(f.geometry.type === 'LineString' ? f.geometry.coordinates : f.geometry.coordinates.flat());
    if (b) fitMapTo(b);
    else setMissing(true);
  };
  return (
    <li>
      <button type="button" onClick={show} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-slate-800/70" title={r.headline || undefined}>
        <img src={hazardIconUrl('flood', r.level)!} alt="" className="h-7 w-7 shrink-0" />
        <Badge elem="flood" level={r.level}>{r.name}</Badge>
        <span className="min-w-0 flex-1 truncate font-medium">{r.riverName}</span>
        <span className="shrink-0 text-xs text-slate-400">{missing ? '地図に線なし' : formatHM(r.issuedAt)}</span>
      </button>
    </li>
  );
}

function GroupRows({ groups, index }: { groups: Group[]; index: Awaited<ReturnType<typeof loadWarningAreas>> | null }) {
  return (
    <ul className="divide-y divide-slate-800/70">
      {groups.map((g) => (
        <li key={g.name} className="px-3 py-1.5 text-sm">
          <div className="mb-1 flex items-center gap-2">
            {g.icon && <img src={g.icon} alt="" className="h-7 w-7 shrink-0" />}
            <Badge elem={g.elem} level={g.level}>{g.name}</Badge>
            <span className="text-xs text-slate-400">{[...g.byPref.values()].reduce((n, l) => n + l.length, 0)} 区域</span>
          </div>
          <ul className="space-y-0.5">
            {[...g.byPref].map(([pref, codes]) => {
              const features = index ? codes.flatMap((c) => index.get(c) ?? []) : [];
              const names = features.map((f) => shortAreaName(f.properties.name));
              const bounds = boundsOf(features.flatMap((f) => polys(f.geometry).flatMap((p) => p[0] ?? [])));
              return (
                <li key={pref}>
                  <button
                    type="button"
                    disabled={!bounds}
                    onClick={() => bounds && fitMapTo(bounds, 9)}
                    className="w-full text-left text-xs leading-snug text-slate-300 enabled:hover:text-white"
                  >
                    <span className="font-semibold text-slate-100">{pref}</span>
                    {names.length > 0 ? `：${names.slice(0, 12).join('・')}${names.length > 12 ? ` ほか${names.length - 12}` : ''}` : `：${codes.length} 区域`}
                  </button>
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="bg-slate-800/50 px-3 py-1 text-[11px] font-semibold tracking-wide text-slate-400">{title}</h3>
      {children}
    </div>
  );
}

/** 河川の氾濫・土砂災害・その他の警報の一覧。項目を押すと地図がその場所へ移動する */
export function WeatherPanel({ weather }: { weather: WeatherWarnings | null }) {
  const areas = weather?.areas ?? [];
  const rivers = weather?.rivers ?? [];
  const landslide = groupByKind(areas, (k) => k.elem === 'landslide' && k.level >= 3);
  const others = groupByKind(areas, (k) => k.elem !== 'landslide' && k.level >= 3);
  const advisories = areas.filter((a) => maxWarningLevel(a.kinds) === 2).length;
  const index = useAreaIndex(landslide.length + others.length > 0);
  const demo = weather?.source === 'demo';

  return (
    <Panel
      title={`${demo ? '[デモ] ' : ''}気象警報・河川`}
      right={weather ? formatTime(weather.updatedAt) : '取得中…'}
      className="max-h-96 shrink-0"
    >
      <Section title="河川の氾濫（指定河川洪水予報）">
        {rivers.length === 0 ? (
          <p className="px-3 py-1.5 text-sm text-slate-400">氾濫の情報が出ている河川はありません</p>
        ) : (
          <ul className="divide-y divide-slate-800/70">
            {rivers.map((r) => (
              <RiverRow key={r.riverCode} r={r} />
            ))}
          </ul>
        )}
      </Section>
      <Section title="土砂災害（レベル４危険警報 = 旧 土砂災害警戒情報）">
        {landslide.length === 0 ? (
          <p className="px-3 py-1.5 text-sm text-slate-400">土砂災害の警報は発表されていません</p>
        ) : (
          <GroupRows groups={landslide} index={index} />
        )}
      </Section>
      <Section title="その他の警報">
        {others.length === 0 ? <p className="px-3 py-1.5 text-sm text-slate-400">警報は発表されていません</p> : <GroupRows groups={others} index={index} />}
      </Section>
      {advisories > 0 && <p className="border-t border-slate-800 px-3 py-1.5 text-xs text-slate-500">注意報のみの区域: {advisories}（地図には塗りません）</p>}
    </Panel>
  );
}
