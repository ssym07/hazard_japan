import { INTENSITY_LABEL, type EewEvent, type QuakeEvent, type TsunamiEvent } from '@hazard/shared';
import type { WarningElem } from '@hazard/shared';
import { hazardIconUrl } from '../map/hazardIcons';
import type { WeatherWarnings } from '../stores/events';

const PREF_BY_CODE = ['北海道', '青森', '岩手', '宮城', '秋田', '山形', '福島', '茨城', '栃木', '群馬', '埼玉', '千葉', '東京', '神奈川', '新潟', '富山', '石川', '福井', '山梨', '長野', '岐阜', '静岡', '愛知', '三重', '滋賀', '京都', '大阪', '兵庫', '奈良', '和歌山', '鳥取', '島根', '岡山', '広島', '山口', '徳島', '香川', '愛媛', '高知', '福岡', '佐賀', '長崎', '熊本', '大分', '宮崎', '鹿児島', '沖縄'];

/**
 * 気象警報・河川の速報。特別警報（レベル５）と、危険警報（レベル４）の河川・土砂災害を、黄色系の帯にする。
 * 注意報・警報（レベル２・３）は全国で頻繁に出るので帯にしない（右の列の一覧と地図で確認する）
 */
export function weatherAlerts(weather: WeatherWarnings | null): Alert[] {
  if (!weather) return [];
  const demo = weather.source === 'demo';
  const tag = demo ? '[デモ] ' : '';
  const alerts: Alert[] = [];
  // 種類ごとに、対象の河川名・都道府県名をまとめる
  const groups = new Map<string, { level: number; elem: WarningElem; targets: Set<string> }>();
  const add = (name: string, level: number, target: string, elem: WarningElem) => {
    const g = groups.get(name) ?? { level, elem, targets: new Set<string>() };
    g.targets.add(target);
    groups.set(name, g);
  };
  for (const r of weather.rivers) if (r.level >= 4) add(r.name, r.level, r.riverName, 'flood');
  for (const a of weather.areas) {
    const pref = PREF_BY_CODE[Number(a.code.slice(0, 2)) - 1] ?? '';
    for (const k of a.kinds) if (k.level === 5 || (k.elem === 'landslide' && k.level === 4)) add(k.name, k.level, pref, k.elem);
  }
  // 帯が増えすぎないよう、特別警報（赤）と危険警報（黄）でそれぞれ 1 本にまとめる
  const sorted = [...groups].sort((x, y) => y[1].level - x[1].level);
  for (const level of [5, 4]) {
    const list = sorted.filter(([, g]) => g.level === level);
    if (list.length === 0) continue;
    const part = ([name, g]: (typeof list)[number], max: number) => {
      const targets = [...g.targets];
      return `${name.normalize('NFKC')}: ${targets.slice(0, max).join('・')}${targets.length > max ? ` ほか${targets.length - max}` : ''}`;
    };
    alerts.push({
      key: `weather:${level}`,
      // 大雪だけの帯はローズ系、それ以外（混ざっている場合も）は黄色系
      level: list.every(([, g]) => g.elem === 'snow') ? (level === 5 ? 'snow-high' : 'snow') : level === 5 ? 'weather-high' : 'weather',
      icons: [...new Set(list.flatMap(([, g]) => hazardIconUrl(g.elem, level as 4 | 5) ?? []))],
      short: list.map(([name]) => name.normalize('NFKC').replace(/^レベル\d/, '')).join('・'),
      demo,
      text: `${tag}${list.map((e) => part(e, 6)).join(' ／ ')}`,
    });
  }
  return alerts;
}

/** 速報バナーを出す地震の有効時間 */
const QUAKE_ALERT_MS = 15 * 60 * 1000;

interface Alert {
  key: string;
  /** critical / warning: 地震・津波（赤・橙）。weather-high / weather: 気象（黄色系。地震と見分けがつくよう別の帯にする） */
  level: 'critical' | 'warning' | 'weather-high' | 'weather' | 'snow-high' | 'snow';
  /** 帯の先頭に並べる災害アイコン（data URL） */
  icons?: string[];
  text: string;
  /** スマホで 1 本の帯にまとめるときの短い表記 */
  short: string;
  demo: boolean;
}

export function collectAlerts(eews: EewEvent[], quakes: QuakeEvent[], tsunami: TsunamiEvent | null, now: number): Alert[] {
  const alerts: Alert[] = [];
  for (const e of eews) {
    if (e.severity < 1) continue;
    alerts.push({
      key: e.eventKey,
      level: e.isWarning ? 'critical' : 'warning',
      short: `緊急地震速報（${e.isWarning ? '警報' : '予報'}）${e.hypocenter?.name ?? ''}`,
      demo: e.source === 'demo',
      text: `${e.source === 'demo' ? '[デモ] ' : ''}緊急地震速報（${e.isWarning ? '警報' : '予報'}） ${e.hypocenter?.name ?? ''}${
        e.warnAreas.length ? ` ／ 強い揺れに警戒: ${e.warnAreas.slice(0, 6).map((a) => a.name).join('・')}` : ''
      }`,
    });
  }
  if (tsunami && !tsunami.cancelled && tsunami.severity >= 1) {
    const top = tsunami.areas.some((a) => a.grade === 'major-warning')
      ? '大津波警報'
      : tsunami.areas.some((a) => a.grade === 'warning')
        ? '津波警報'
        : '津波注意報';
    alerts.push({
      key: 'tsunami',
      level: tsunami.severity >= 3 ? 'critical' : 'warning',
      short: `${top} 発表中`,
      demo: tsunami.source === 'demo',
      text: `${tsunami.source === 'demo' ? '[デモ] ' : ''}${top} 発表中 ／ ${tsunami.areas.slice(0, 6).map((a) => a.name).join('・')}`,
    });
  }
  const q = quakes[0];
  if (q && q.severity >= 2 && now - Date.parse(q.originTime) < QUAKE_ALERT_MS) {
    alerts.push({
      key: q.eventKey,
      level: q.severity >= 3 ? 'critical' : 'warning',
      short: `最大震度${q.maxIntensity ? INTENSITY_LABEL[q.maxIntensity] : ''} ${q.hypocenter?.name ?? ''}`,
      demo: q.source === 'demo',
      text: `${q.source === 'demo' ? '[デモ] ' : ''}最大震度${q.maxIntensity ? INTENSITY_LABEL[q.maxIntensity] : ''}を観測 ${q.hypocenter?.name ?? ''}`,
    });
  }
  return alerts;
}

const LEVEL_CLASS: Record<Alert['level'], string> = {
  critical: 'alert-critical bg-red-700/85 text-white backdrop-blur-2xl',
  warning: 'bg-amber-500/85 text-black backdrop-blur-2xl',
  'weather-high': 'weather-stripe bg-yellow-400/90 text-stone-900 backdrop-blur-2xl',
  weather: 'weather-stripe bg-yellow-200/85 text-stone-900 backdrop-blur-2xl',
  'snow-high': 'weather-stripe bg-rose-500/90 text-white backdrop-blur-2xl',
  snow: 'weather-stripe bg-rose-300/85 text-stone-900 backdrop-blur-2xl',
};

/** スマホで 1 本にまとめるときの色の優先順（重いものから） */
const LEVEL_ORDER: Alert['level'][] = ['critical', 'warning', 'weather-high', 'snow-high', 'weather', 'snow'];

function Icons({ urls }: { urls?: string[] }) {
  return urls?.map((u) => <img key={u} src={u} alt="" className="mr-1.5 inline-block h-6 w-6 align-[-0.4em]" />);
}

/**
 * PC: 警報ごとに 1 本ずつ帯を出す。
 * スマホ: 地図を隠しすぎないよう、短い表記を「／」でつないだ 1 本の帯にまとめる（色は最も重い警報に合わせる）。
 * 詳しい内容は、地図に重ねた緊急地震速報・最新の地震の窓と津波情報に出ている。
 */
export function AlertBanner({ alerts }: { alerts: Alert[] }) {
  if (alerts.length === 0) return null;
  const level = LEVEL_ORDER.find((l) => alerts.some((a) => a.level === l))!;
  return (
    <div role="alert">
      <div className="space-y-px max-lg:hidden">
        {alerts.map((a) => (
          <div key={a.key} className={`px-4 py-2 text-base font-bold ${LEVEL_CLASS[a.level]}`}>
            {a.icons?.length ? <Icons urls={a.icons} /> : '⚠ '}
            {a.text}
          </div>
        ))}
      </div>
      <div className={`line-clamp-2 px-3 py-1.5 text-sm font-bold lg:hidden ${LEVEL_CLASS[level]}`}>
        ⚠ {alerts.some((a) => a.demo) && '[デモ] '}
        {alerts.map((a) => a.short).join(' ／ ')}
      </div>
    </div>
  );
}
