// 画面確認用の架空イベント。実在の発表ではない。

import { floodLevel, quakeEventKey, WARNING_CODES, warningName, type AreaWarning, type EewEvent, type QuakeEvent, type RiverFlood, type TsunamiEvent } from '@hazard/shared';
import { ingest, setWeather } from './stores/events';

function iso(offsetSec: number) {
  // JST 表記に揃える
  const d = new Date(Date.now() + offsetSec * 1000 + 9 * 3600 * 1000);
  return d.toISOString().replace(/\.\d+Z$/, '+09:00');
}

export function injectDemo() {
  const origin = iso(-40);
  const hypocenter = { name: '駿河湾', position: { lat: 34.8, lng: 138.5 }, depthKm: 20, magnitude: 6.8 };
  const base = { source: 'demo', status: 'training', receivedAt: iso(0) } as const;

  const eew: EewEvent = {
    ...base,
    kind: 'eew',
    id: 'demo:eew',
    eventKey: 'eew:demo',
    revision: 5,
    issuedAt: iso(-30),
    severity: 3,
    title: '緊急地震速報（警報） 駿河湾',
    eventId: 'demo',
    isWarning: true,
    isFinal: false,
    isAssumption: false,
    originTime: origin,
    hypocenter,
    maxIntensity: { from: '6-', to: '6+' },
    warnAreas: ['静岡県中部', '静岡県東部', '静岡県西部', '山梨県中・西部', '神奈川県西部'].map((name) => ({
      name,
      intensity: { from: '5+', to: '6-' },
      arrived: true,
    })),
  };

  const quake: QuakeEvent = {
    ...base,
    kind: 'quake',
    id: 'demo:quake',
    eventKey: quakeEventKey(origin),
    revision: 0,
    issuedAt: iso(-5),
    severity: 3,
    title: '駿河湾 M6.8 最大震度6弱',
    phase: 'scale-destination',
    originTime: origin,
    hypocenter,
    maxIntensity: '6-',
    tsunami: 'watch',
    points: [
      { pref: '静岡県', name: '静岡県中部', isArea: true, intensity: '6-' },
      { pref: '静岡県', name: '静岡県東部', isArea: true, intensity: '5+' },
      { pref: '山梨県', name: '山梨県中・西部', isArea: true, intensity: '5-' },
      { pref: '神奈川県', name: '神奈川県西部', isArea: true, intensity: '4' },
      { pref: '東京都', name: '東京都23区', isArea: true, intensity: '3' },
    ],
  };

  const tsunami: TsunamiEvent = {
    ...base,
    kind: 'tsunami',
    id: 'demo:tsunami',
    eventKey: 'tsunami:current',
    revision: 0,
    issuedAt: iso(0),
    severity: 3,
    title: '津波予報',
    cancelled: false,
    areas: [
      { name: '静岡県', grade: 'warning', immediate: true, firstArrival: 'soon', maxHeight: '３ｍ' },
      { name: '伊豆諸島', grade: 'advisory', immediate: false, firstArrival: iso(1200), maxHeight: '１ｍ' },
      { name: '愛知県外海', grade: 'advisory', immediate: false, firstArrival: iso(900), maxHeight: '１ｍ' },
    ],
  };

  ingest(eew);
  ingest(quake);
  ingest(tsunami);
}

// --- 大雨（河川の氾濫・土砂災害）のデモ ---
// 熊本県南部〜鹿児島県北部で線状降水帯による記録的な大雨が続いている、という架空の状況。

/** 区域コード（市町村等）。scripts/build-warning-areas.sh で生成した warning-areas.json の code */
const AREA = {
  人吉市: '4320300',
  球磨村: '4351300',
  芦北町: '4348200',
  津奈木町: '4348400',
  水俣市: '4320500',
  八代市東部: '4320212',
  八代市西部: '4320211',
  相良村: '4351000',
  山江村: '4351200',
  五木村: '4351100',
  錦町: '4350100',
  あさぎり町: '4351400',
  多良木町: '4350500',
  湯前町: '4350600',
  水上村: '4350700',
  宇城市: '4321300',
  美里町: '4334800',
  氷川町: '4346800',
  熊本市: '4310000',
  天草市: '4321500',
  上天草市: '4321200',
  伊佐市: '4622400',
  出水市: '4620800',
  湧水町: '4645200',
  さつま町: '4639200',
  薩摩川内市: '4621501',
  阿久根市: '4620600',
  長島町: '4640400',
  えびの市: '4520900',
  小林市: '4520500',
  都城市: '4520200',
} as const;
type AreaName = keyof typeof AREA;

/** 警報・注意報のコードごとの対象区域 */
const DEMO_WARNINGS: [code: string, areas: AreaName[]][] = [
  // レベル５大雨特別警報
  ['33', ['人吉市', '球磨村', '芦北町', '津奈木町', '水俣市', '八代市東部', '伊佐市', '出水市']],
  // レベル４大雨危険警報
  ['43', ['相良村', '山江村', '五木村', '錦町', '湧水町', 'えびの市']],
  // レベル３大雨警報
  ['03', ['あさぎり町', '多良木町', '湯前町', '水上村', '宇城市', '美里町', '氷川町', '八代市西部', '熊本市', '天草市', '上天草市', 'さつま町', '薩摩川内市', '阿久根市', '長島町', '小林市', '都城市']],
  // レベル５土砂災害特別警報
  ['39', ['球磨村', '芦北町']],
  // レベル４土砂災害危険警報（旧 土砂災害警戒情報）
  ['49', ['人吉市', '津奈木町', '水俣市', '八代市東部', '相良村', '山江村', '五木村', '伊佐市', '出水市', '湧水町', 'えびの市']],
  // レベル３土砂災害警報
  ['09', ['錦町', 'あさぎり町', '多良木町', '宇城市', '美里町', 'さつま町', '小林市']],
  // 波浪警報（八代海・東シナ海側の沿岸）
  ['07', ['天草市', '上天草市', '長島町', '阿久根市', '薩摩川内市']],
  // 波浪注意報
  ['16', ['水俣市', '出水市', '津奈木町', '芦北町', '八代市西部', '宇城市']],
  // 雷注意報
  ['14', Object.keys(AREA) as AreaName[]],
];

/** 指定河川洪水予報（河川コードは気象庁の 12 桁。先頭 10 桁が国土数値情報の河川コード） */
const DEMO_RIVERS: { riverCode: string; riverName: string; code: string; headline: string; areas: AreaName[] }[] = [
  {
    riverCode: '890911000100',
    riverName: '球磨川',
    code: '51',
    headline: '【警戒レベル５相当】球磨川では、人吉市付近で氾濫が発生しました。',
    areas: ['人吉市', '球磨村', '八代市東部', '芦北町'],
  },
  {
    riverCode: '890912000101',
    riverName: '川内川',
    code: '40',
    headline: '【警戒レベル４相当】川内川では、氾濫危険水位に到達しました。',
    areas: ['えびの市', '湧水町', '伊佐市', 'さつま町'],
  },
  {
    riverCode: '890910000100',
    riverName: '緑川',
    code: '30',
    headline: '【警戒レベル３相当】緑川では、避難判断水位に到達しました。',
    areas: ['宇城市', '美里町', '熊本市'],
  },
  {
    riverCode: '890908000100',
    riverName: '菊池川',
    code: '20',
    headline: '【警戒レベル２相当】菊池川では、氾濫注意水位に到達しました。',
    areas: ['熊本市'],
  },
];

/** 「警報・注意報のコード → 区域名の一覧」から、区域ごとの発表中の警報を組み立てる */
function buildAreas<N extends string>(codes: Record<N, string>, table: [code: string, areas: N[]][]): AreaWarning[] {
  const byArea = new Map<string, AreaWarning>();
  for (const [code, names] of table) {
    const def = WARNING_CODES[code]!;
    for (const name of names) {
      const areaCode = codes[name];
      const area = byArea.get(areaCode) ?? { code: areaCode, kinds: [] };
      area.kinds.push({ code, ...def, name: warningName(def.elem, def.level) });
      byArea.set(areaCode, area);
    }
  }
  for (const a of byArea.values()) a.kinds.sort((x, y) => y.level - x.level);
  return [...byArea.values()];
}

export function injectWeatherDemo() {
  const rivers: RiverFlood[] = DEMO_RIVERS.map((r, i) => {
    const level = floodLevel(r.code)!;
    return {
      riverCode: r.riverCode,
      riverName: r.riverName,
      level,
      name: warningName('flood', level),
      headline: r.headline,
      issuedAt: iso(-60 * (i + 1) * 7),
      areaCodes: r.areas.map((n) => AREA[n]),
    };
  });

  setWeather({ source: 'demo', updatedAt: iso(0), areas: buildAreas(AREA, DEMO_WARNINGS), rivers });
}

// --- 大雪のデモ ---
// 2018 年 2 月の北陸の大雪（福井市で積雪 147cm と 37 年ぶりの記録、国道 8 号で約 1500 台が立ち往生）を参考にした状況。
// 当時は大雪特別警報は出ておらず、福井県嶺北を中心に大雪警報（新しい体系の段階では警報＝レベル３相当）が続いた。
// 区域の割り当ては当時の発表を厳密に再現したものではない。

const SNOW_AREA = {
  福井市: '1820100',
  あわら市: '1820800',
  坂井市: '1821000',
  永平寺町: '1832200',
  大野市: '1820500',
  勝山市: '1820600',
  鯖江市: '1820700',
  越前市: '1820900',
  池田町: '1838200',
  越前町: '1842300',
  南越前町: '1840400',
  敦賀市: '1820200',
  美浜町: '1844200',
  若狭町: '1850100',
  小浜市: '1820400',
  おおい町: '1848300',
  高浜町: '1848100',
  加賀市: '1720600',
  小松市: '1720300',
  能美市: '1721100',
  白山市: '1721000',
  川北町: '1732400',
  野々市市: '1721200',
  金沢市: '1720100',
  かほく市: '1720900',
  津幡町: '1736100',
  内灘町: '1736500',
  南砺市: '1621000',
  砺波市: '1620800',
  小矢部市: '1620900',
  高岡市: '1620200',
  富山市平地: '1620111',
  射水市: '1621100',
} as const;
type SnowAreaName = keyof typeof SNOW_AREA;

const SNOW_WARNINGS: [code: string, areas: SnowAreaName[]][] = [
  // 大雪警報（福井県嶺北・石川県加賀・富山県南砺）
  ['06', ['福井市', 'あわら市', '坂井市', '永平寺町', '大野市', '勝山市', '鯖江市', '越前市', '池田町', '越前町', '南越前町', '加賀市', '小松市', '能美市', '白山市', '川北町', '野々市市', '金沢市', '南砺市']],
  // 大雪注意報
  ['12', ['敦賀市', '美浜町', '若狭町', '小浜市', 'おおい町', '高浜町', 'かほく市', '津幡町', '内灘町', '砺波市', '小矢部市', '高岡市', '富山市平地', '射水市']],
  // なだれ注意報（山間部）
  ['22', ['大野市', '勝山市', '池田町', '南越前町', '白山市', '南砺市']],
  // 着雪注意報
  ['26', ['福井市', 'あわら市', '坂井市', '鯖江市', '越前市', '加賀市', '小松市']],
  // 低温注意報
  ['23', ['福井市', '坂井市', '大野市', '勝山市']],
  // 波浪注意報（沿岸）
  ['16', ['あわら市', '坂井市', '福井市', '越前町', '加賀市', '小松市', '能美市', '白山市', '金沢市', 'かほく市', '内灘町']],
];

export function injectSnowDemo() {
  setWeather({ source: 'demo', updatedAt: iso(0), areas: buildAreas(SNOW_AREA, SNOW_WARNINGS), rivers: [] });
}

// --- 大雪特別警報のデモ ---
// 2014 年 2 月 14〜15 日の関東甲信の大雪（甲府で積雪 114cm、秩父 98cm、前橋 73cm。山梨県は道路が寸断され孤立が相次いだ）を参考にした状況。
// 実際にはこのとき大雪特別警報は発表されていない（発表基準を満たさなかった）。
// このデモは「同じ状況で山梨県に大雪特別警報（レベル５）が出ていたら」という架空の設定で、特別警報の表示を確かめるためのもの。

const KANTO_SNOW_AREA = {
  甲府市: '1920100',
  富士吉田市: '1920200',
  都留市: '1920400',
  山梨市: '1920500',
  大月市: '1920600',
  韮崎市: '1920700',
  南アルプス市: '1920800',
  北杜市: '1920900',
  甲斐市: '1921000',
  笛吹市: '1921100',
  上野原市: '1921200',
  甲州市: '1921300',
  中央市: '1921400',
  市川三郷町: '1934600',
  早川町: '1936400',
  身延町: '1936500',
  南部町: '1936600',
  富士川町: '1936800',
  昭和町: '1938400',
  道志村: '1942200',
  西桂町: '1942300',
  忍野村: '1942400',
  山中湖村: '1942500',
  鳴沢村: '1942900',
  富士河口湖町: '1943000',
  小菅村: '1944200',
  丹波山村: '1944300',
  秩父市: '1120700',
  横瀬町: '1136100',
  皆野町: '1136200',
  長瀞町: '1136300',
  小鹿野町: '1136500',
  東秩父村: '1136900',
  飯能市: '1120900',
  熊谷市: '1120200',
  前橋市: '1020100',
  高崎市: '1020200',
  桐生市: '1020300',
  藤岡市: '1020900',
  富岡市: '1021000',
  安中市: '1021100',
  みどり市: '1021200',
  上野村: '1036600',
  神流町: '1036700',
  下仁田町: '1038200',
  南牧村群馬: '1038300',
  軽井沢町: '2032100',
  御代田町: '2032300',
  小諸市: '2020800',
  佐久市: '2021700',
  佐久穂町: '2030900',
  立科町: '2032400',
  川上村: '2030400',
  南牧村長野: '2030500',
  奥多摩町: '1330800',
  檜原村: '1330700',
  青梅市: '1320500',
  あきる野市: '1322800',
  日の出町: '1330500',
  八王子市: '1320100',
  相模原市西部: '1415011',
  山北町: '1436400',
  御殿場市: '2221500',
  小山町: '2234400',
  千代田区: '1310100',
  新宿区: '1310400',
  世田谷区: '1311200',
  練馬区: '1312000',
  横浜市北部: '1410011',
  横浜市南部: '1410012',
  相模原東部: '1415012',
} as const;
type KantoSnowAreaName = keyof typeof KANTO_SNOW_AREA;

const YAMANASHI = Object.keys(KANTO_SNOW_AREA).slice(0, 27) as KantoSnowAreaName[];

const KANTO_SNOW_WARNINGS: [code: string, areas: KantoSnowAreaName[]][] = [
  // 大雪特別警報（架空: 山梨県全域）
  ['36', YAMANASHI],
  // 大雪警報（秩父・群馬南西部・長野県東信・東京多摩西部・神奈川西部・静岡県東部）
  [
    '06',
    [
      '秩父市', '横瀬町', '皆野町', '長瀞町', '小鹿野町', '東秩父村', '飯能市', '熊谷市',
      '前橋市', '高崎市', '桐生市', '藤岡市', '富岡市', '安中市', 'みどり市', '上野村', '神流町', '下仁田町', '南牧村群馬',
      '軽井沢町', '御代田町', '小諸市', '佐久市', '佐久穂町', '立科町', '川上村', '南牧村長野',
      '奥多摩町', '檜原村', '青梅市', 'あきる野市', '日の出町', '八王子市', '相模原市西部', '山北町', '御殿場市', '小山町',
    ],
  ],
  // 大雪注意報（東京 23 区・横浜など平野部）
  ['12', ['千代田区', '新宿区', '世田谷区', '練馬区', '横浜市北部', '横浜市南部', '相模原東部']],
  // なだれ注意報（山間部）
  ['22', ['早川町', '身延町', '北杜市', '丹波山村', '小菅村', '奥多摩町', '上野村', '神流町', '川上村']],
  // 着雪注意報
  ['26', [...YAMANASHI, '秩父市', '前橋市', '高崎市', '佐久市', '軽井沢町']],
  // 風雪注意報
  ['13', ['千代田区', '新宿区', '世田谷区', '練馬区', '横浜市北部', '横浜市南部']],
];

export function injectHeavySnowDemo() {
  setWeather({ source: 'demo', updatedAt: iso(0), areas: buildAreas(KANTO_SNOW_AREA, KANTO_SNOW_WARNINGS), rivers: [] });
}
