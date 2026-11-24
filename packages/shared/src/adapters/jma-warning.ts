// 気象庁 bosai の気象警報・注意報と、指定河川洪水予報（河川の氾濫の情報）の変換。
// 2026 年 5 月末からの新しい防災気象情報（レベル付きの警報）に対応した r8 系の JSON を読む。
//   警報・注意報:     https://www.jma.go.jp/bosai/warning/data/r8/map.json（全国。区域 = 市町村等）
//   更新時刻:         https://www.jma.go.jp/bosai/warning/data/r8/map_time.json
//   指定河川洪水予報: https://www.jma.go.jp/bosai/flood/data/r8/flood_xml.json（河川ごと）
// 非公式の内部 API のため、構造が変わる可能性がある。コードの対応は気象庁の表示用スクリプトに合わせている。
//
// 旧体系との対応: 土砂災害警戒情報 → レベル４土砂災害危険警報、
// 氾濫危険情報 → レベル４氾濫危険警報、氾濫発生情報 → レベル５氾濫特別警報 など。

/** 警報・注意報の種類 */
export type WarningElem =
  | 'rain'
  | 'landslide'
  | 'tide'
  | 'flood'
  | 'wind'
  | 'wind_snow'
  | 'snow'
  | 'wave'
  | 'thunder'
  | 'snow_melting'
  | 'fog'
  | 'dry'
  | 'avalanche'
  | 'cold'
  | 'frost'
  | 'ice_accretion'
  | 'snow_accretion';

/** 2: 注意報 3: 警報 4: 危険警報 5: 特別警報（レベルのない種類も、この段階に当てはめる） */
export type WarningLevel = 2 | 3 | 4 | 5;

/** 警戒レベル付きで発表される種類（それ以外は「暴風警報」のようにレベルなしの名前） */
const LEVELED: Partial<Record<WarningElem, string>> = { rain: '大雨', landslide: '土砂災害', tide: '高潮', flood: '氾濫' };

const PLAIN: Partial<Record<WarningElem, [advisory: string, warning?: string]>> = {
  wind: ['強風', '暴風'],
  wind_snow: ['風雪', '暴風雪'],
  snow: ['大雪', '大雪'],
  wave: ['波浪', '波浪'],
  thunder: ['雷'],
  snow_melting: ['融雪'],
  fog: ['濃霧'],
  dry: ['乾燥'],
  avalanche: ['なだれ'],
  cold: ['低温'],
  frost: ['霜'],
  ice_accretion: ['着氷'],
  snow_accretion: ['着雪'],
};

const LEVEL_SUFFIX: Record<WarningLevel, string> = { 2: '注意報', 3: '警報', 4: '危険警報', 5: '特別警報' };

/** 「レベル４土砂災害危険警報」「暴風警報」などの正式な名前 */
export function warningName(elem: WarningElem, level: WarningLevel): string {
  const leveled = LEVELED[elem];
  if (leveled) return `レベル${String.fromCharCode(0xff10 + level)}${leveled}${LEVEL_SUFFIX[level]}`;
  const [advisory, warning = advisory] = PLAIN[elem] ?? [elem];
  return `${level === 2 ? advisory : warning}${LEVEL_SUFFIX[level === 4 ? 3 : level]}`;
}

/** 警報・注意報のコード → 種類と段階（気象庁の表示用スクリプトの対応表） */
export const WARNING_CODES: Record<string, { elem: WarningElem; level: WarningLevel }> = {
  '33': { elem: 'rain', level: 5 },
  '43': { elem: 'rain', level: 4 },
  '03': { elem: 'rain', level: 3 },
  '10': { elem: 'rain', level: 2 },
  '39': { elem: 'landslide', level: 5 },
  '49': { elem: 'landslide', level: 4 },
  '09': { elem: 'landslide', level: 3 },
  '29': { elem: 'landslide', level: 2 },
  '38': { elem: 'tide', level: 5 },
  '48': { elem: 'tide', level: 4 },
  '08': { elem: 'tide', level: 3 },
  '19': { elem: 'tide', level: 2 },
  '35': { elem: 'wind', level: 5 },
  '05': { elem: 'wind', level: 3 },
  '15': { elem: 'wind', level: 2 },
  '32': { elem: 'wind_snow', level: 5 },
  '02': { elem: 'wind_snow', level: 3 },
  '13': { elem: 'wind_snow', level: 2 },
  '36': { elem: 'snow', level: 5 },
  '06': { elem: 'snow', level: 3 },
  '12': { elem: 'snow', level: 2 },
  '37': { elem: 'wave', level: 5 },
  '07': { elem: 'wave', level: 3 },
  '16': { elem: 'wave', level: 2 },
  '14': { elem: 'thunder', level: 2 },
  '17': { elem: 'snow_melting', level: 2 },
  '20': { elem: 'fog', level: 2 },
  '21': { elem: 'dry', level: 2 },
  '22': { elem: 'avalanche', level: 2 },
  '23': { elem: 'cold', level: 2 },
  '24': { elem: 'frost', level: 2 },
  '25': { elem: 'ice_accretion', level: 2 },
  '26': { elem: 'snow_accretion', level: 2 },
};

/** 指定河川洪水予報のコード → 段階（10 は解除・発表なし） */
export function floodLevel(code: string): WarningLevel | null {
  const n = Number(code);
  if (n >= 50 && n <= 53) return 5;
  if (n === 40 || n === 41) return 4;
  if (n === 30 || n === 31) return 3;
  if (n >= 20 && n <= 22) return 2;
  return null;
}

export interface WarningKind {
  code: string;
  elem: WarningElem;
  level: WarningLevel;
  name: string;
}

/** 区域（市町村等）ごとの、発表中の警報・注意報 */
export interface AreaWarning {
  /** 市町村等の区域コード（7 桁。GIS データの code と一致） */
  code: string;
  kinds: WarningKind[];
}

/** 河川ごとの、発表中の氾濫の情報 */
export interface RiverFlood {
  /** 気象庁の河川コード（12 桁）。先頭 10 桁が国土数値情報の河川コード */
  riverCode: string;
  riverName: string;
  level: WarningLevel;
  /** 「レベル４氾濫危険警報」など */
  name: string;
  /** 見出し（「〇〇川では、氾濫危険水位に到達…」など）。なければ空 */
  headline: string;
  issuedAt: string;
  /** 対象の市町村等の区域コード */
  areaCodes: string[];
}

/** 発表中でないことを表す状態 */
const INACTIVE_STATUS = new Set(['解除', '発表警報・注意報はなし']);

interface RawMapEntry {
  reportDatetime?: string;
  infoType?: string;
  warning?: { class20Items?: { areaCode: string; kinds?: { code?: string; status?: string }[] }[] };
}

/**
 * 全国の警報・注意報（r8/map.json）から、区域ごとに発表中のものを取り出す。
 * 気象台ごと・種類のまとまりごと（電文の種類）に別々の報になっているので、区域ごとに合わせる。
 */
export function parseJmaWarningMap(raw: unknown): AreaWarning[] {
  const byArea = new Map<string, Map<string, WarningKind>>();
  for (const entry of (Array.isArray(raw) ? raw : []) as RawMapEntry[]) {
    if (entry.infoType === '取消') continue;
    for (const item of entry.warning?.class20Items ?? []) {
      for (const k of item.kinds ?? []) {
        const def = k.code ? WARNING_CODES[k.code] : undefined;
        if (!def || !k.code || (k.status && INACTIVE_STATUS.has(k.status))) continue;
        let kinds = byArea.get(item.areaCode);
        if (!kinds) byArea.set(item.areaCode, (kinds = new Map()));
        kinds.set(k.code, { code: k.code, ...def, name: warningName(def.elem, def.level) });
      }
    }
  }
  return [...byArea].map(([code, kinds]) => ({ code, kinds: [...kinds.values()].sort((a, b) => b.level - a.level) }));
}

interface RawFlood {
  riverCode?: string;
  riverName?: string;
  reportDatetime?: string;
  infoType?: string;
  headlineText?: string;
  item?: { code?: string; name?: string };
  class20Codes?: string[];
}

/**
 * 指定河川洪水予報（r8/flood_xml.json）から、河川ごとに最新の報を選び、発表中のものを返す。
 * 訓練・取消の報と、解除（コード 10）は除く。
 */
export function parseJmaFloods(raw: unknown): RiverFlood[] {
  const latest = new Map<string, RawFlood>();
  for (const f of (Array.isArray(raw) ? raw : []) as RawFlood[]) {
    if (!f.riverCode || !f.reportDatetime || f.infoType === '訓練') continue;
    const cur = latest.get(f.riverCode);
    if (!cur || Date.parse(f.reportDatetime) >= Date.parse(cur.reportDatetime!)) latest.set(f.riverCode, f);
  }
  const floods: RiverFlood[] = [];
  for (const f of latest.values()) {
    const level = f.infoType === '取消' ? null : floodLevel(f.item?.code ?? '');
    if (!level) continue;
    floods.push({
      riverCode: f.riverCode!,
      riverName: f.riverName ?? '',
      level,
      name: warningName('flood', level),
      headline: f.headlineText ?? '',
      issuedAt: f.reportDatetime!,
      areaCodes: f.class20Codes ?? [],
    });
  }
  return floods.sort((a, b) => b.level - a.level || b.issuedAt.localeCompare(a.issuedAt));
}

/** 区域で発表中の最も高い段階（kinds が空なら 0） */
export const maxWarningLevel = (kinds: WarningKind[]): WarningLevel | 0 => kinds.reduce<WarningLevel | 0>((m, k) => (k.level > m ? k.level : m), 0);
