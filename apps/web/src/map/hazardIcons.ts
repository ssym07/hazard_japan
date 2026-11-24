// 気象災害のアイコン（地図・一覧・速報の帯で共用）。
// 地震（震度のベタ塗りと数字）と見分けがつくよう、気象の情報は「黄色系の枠＋絵柄のアイコン」で示す。
// アイコンはすべてこのファイルの SVG から作るオリジナル。右上の丸に警戒レベルの数字を入れる。

import type { WarningElem, WarningLevel } from '@hazard/shared';
import type maplibregl from 'maplibre-gl';

/**
 * 気象の警報・注意報の色（黄色系）。段階が上がるほど濃く・鮮やかにする。
 * 震度 4〜5 強の黄〜橙と色味が近いので、地図では色だけでなく斜線・破線・アイコンで区別する
 */
export const WEATHER_COLOR: Record<WarningLevel, string> = {
  2: '#fef3a0',
  3: '#fde047',
  4: '#facc15',
  5: '#eab308',
};

/**
 * 大雪の色（ローズ系）。雪の情報をほかの気象（黄色系）と見分けやすくする。
 * 震度 6 弱〜7 の赤・えんじ（#ff2800・#a50021・#b40068）とはピンク寄りにして色味をずらしている
 */
export const SNOW_COLOR: Record<WarningLevel, string> = {
  2: '#ffe4e6',
  3: '#fda4af',
  4: '#fb7185',
  5: '#f43f5e',
};

/** 色分けの系統。大雪だけローズ系、それ以外は黄色系 */
export type WarningPalette = 'weather' | 'snow';
export const paletteOf = (elem: WarningElem): WarningPalette => (elem === 'snow' ? 'snow' : 'weather');
export const PALETTES: Record<WarningPalette, Record<WarningLevel, string>> = { weather: WEATHER_COLOR, snow: SNOW_COLOR };

/** 種類と段階に応じた色 */
export const warningColor = (elem: WarningElem, level: WarningLevel) => PALETTES[paletteOf(elem)][level];

/** アイコンの縁取り・文字の色 */
const INK = '#0f2744';

/**
 * 河川の氾濫のアイコン。雨雲・あふれる堤防・橋・浸水した家。
 * 64×64 の座標で描き、外枠を警戒レベルの色にする。
 */
function floodSvg(level: WarningLevel): string {
  const c = WEATHER_COLOR[level];
  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="128" height="128">
  <defs><clipPath id="c"><rect x="5" y="5" width="54" height="54" rx="12"/></clipPath></defs>
  <rect x="2" y="2" width="60" height="60" rx="15" fill="${INK}"/>
  <g clip-path="url(#c)" stroke-linejoin="round">
    <rect width="64" height="64" fill="#6382b5"/>
    <path d="M0 5h64v13c-3 3-8 3-11 0-3 4-9 4-12 1-3 4-10 4-13 0-3 4-9 4-12 0-3 3-8 3-11 0-2 2-4 2-5 1z" fill="#334e7d"/>
    <path d="M0 33c7-5 13-5 19-2 6-5 14-6 20-2 7-4 15-4 25 1v12H0z" fill="#2f6f6d"/>
    <g stroke="#fff" stroke-width="2.4" stroke-linecap="round">
      <path d="M15 20l-3 7M25 21l-3 7M35 20l-4 9M45 21l-3 7M54 20l-3 7M30 29l-2 5M50 29l-2 5"/>
    </g>
    <path d="M5 33l9-7 9 7z" fill="#e8674f" stroke="${INK}" stroke-width="1.4"/>
    <rect x="7" y="32" width="14" height="9" fill="#fff" stroke="${INK}" stroke-width="1.4"/>
    <rect x="9.5" y="35" width="3" height="3" fill="#3f6fc0"/>
    <rect x="15" y="35" width="3" height="3" fill="#3f6fc0"/>
    <path d="M30 36h34v3H30z" fill="#c9d0db" stroke="${INK}" stroke-width="1"/>
    <path d="M36 39v6M50 39v6" stroke="#c9d0db" stroke-width="3"/>
    <path d="M0 45l24-5 3 7-27 6z" fill="#7b8698" stroke="${INK}" stroke-width="1.4"/>
    <path d="M0 46h64v18H0z" fill="#3f86c6"/>
    <path d="M20 41c3 2 4 6 3 10M24 41c3 2 4 6 3 9" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M37 51l9-7 13 7z" fill="#3f6fc0" stroke="${INK}" stroke-width="1.4"/>
    <rect x="40" y="50" width="16" height="6" fill="#fff" stroke="${INK}" stroke-width="1.4"/>
    <path d="M0 50c5-3 9-3 14 0s9 3 14 0 9-3 14 0 9 3 14 0 6-2 8-1" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <path d="M0 56c5-3 9-3 14 0s9 3 14 0 9-3 14 0 9 3 14 0 6-2 8-1v13H0z" fill="#4d93d0" stroke="#fff" stroke-width="2.4"/>
  </g>
  <rect x="3.5" y="3.5" width="57" height="57" rx="14" fill="none" stroke="${c}" stroke-width="3"/>
  <circle cx="53" cy="11" r="9.5" fill="${c}" stroke="${INK}" stroke-width="2.2"/>
  <text x="53" y="15.6" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="800" fill="${INK}">${level}</text>
</svg>`;
}

/**
 * 波浪のアイコン。嵐の雲・巻き上がる高波・しぶき・防波堤の灯台とテトラポッド。
 */
function waveSvg(level: WarningLevel): string {
  const c = WEATHER_COLOR[level];
  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="128" height="128">
  <defs><clipPath id="c"><rect x="5" y="5" width="54" height="54" rx="12"/></clipPath></defs>
  <rect x="2" y="2" width="60" height="60" rx="15" fill="${INK}"/>
  <g clip-path="url(#c)" stroke-linejoin="round" stroke-linecap="round">
    <rect width="64" height="64" fill="#5f789f"/>
    <path d="M0 5h64v12c-3 3-8 3-11 0-3 4-9 4-12 0-3 4-9 4-12 0-3 4-9 4-12 0-3 3-8 3-11 0-2 2-4 2-6 1z" fill="#22385e"/>
    <path d="M30 17c3 3 9 3 12 0 2 3 6 4 10 2 3 2 8 2 12-1v3c-4 3-9 3-12 1-4 2-8 1-10-2-3 3-9 3-12 0z" fill="#22385e"/>
    <path d="M42 46l3-8h19v10z" fill="#8a93a3" stroke="${INK}" stroke-width="1.4"/>
    <path d="M48.5 38l1.5-12h6l1.5 12z" fill="#fff" stroke="${INK}" stroke-width="1.4"/>
    <path d="M49.4 31h7.2v2.2h-7.2z" fill="#e8674f"/>
    <path d="M49 26h8v-2.5c0-2-1.8-3.5-4-3.5s-4 1.5-4 3.5z" fill="#e8674f" stroke="${INK}" stroke-width="1.4"/>
    <rect x="52" y="34" width="2" height="2.5" fill="${INK}"/>
    <path d="M38 50l3-5h4l2 3 2-4h5l2 4 2-3h4l2 5z" fill="#9aa2b1" stroke="${INK}" stroke-width="1.3"/>
    <path d="M0 25c7-10 21-13 30-5 4 4 3 10-2 10-4 0-5-4-2-5-5-1-9 5-7 13 1 4 6 7 12 8L0 52z" fill="#1d5c9e" stroke="${INK}" stroke-width="1.4"/>
    <path d="M4 48c-1-9 3-17 9-21M11 47c0-7 2-12 6-15" stroke="#5aa0d6" stroke-width="2.6" fill="none"/>
    <path d="M0 25c7-10 21-13 30-5 3 3 3 8-1 9 1-3-1-6-4-5 0-3-5-5-8-2-2-3-8-3-11 1-2-1-4 0-6 3z" fill="#fff" stroke="${INK}" stroke-width="1.2"/>
    <path d="M35 28c1-2 3-2 4-1M38 23c1-1.5 2.5-1.5 3.5-.5M33 35c1-1.5 2.5-1.5 3.5-.5" stroke="#fff" stroke-width="2.2" fill="none"/>
    <path d="M0 47c6-3 11-3 16 0 6-4 13-4 19 1 7-4 14-4 20 0 4-2 7-2 9-1v17H0z" fill="#1d5c9e"/>
    <path d="M0 47c6-3 11-3 16 0 6-4 13-4 19 1 7-4 14-4 20 0 4-2 7-2 9-1" stroke="#fff" stroke-width="2.6" fill="none"/>
    <path d="M0 56c6-3 12-3 18 0s12 3 18 0 12-3 18 0 7 2 10 1v8H0z" fill="#3a7fc0"/>
    <path d="M0 56c6-3 12-3 18 0s12 3 18 0 12-3 18 0 7 2 10 1" stroke="#fff" stroke-width="2.4" fill="none"/>
  </g>
  <rect x="3.5" y="3.5" width="57" height="57" rx="14" fill="none" stroke="${c}" stroke-width="3"/>
  <circle cx="53" cy="11" r="9.5" fill="${c}" stroke="${INK}" stroke-width="2.2"/>
  <text x="53" y="15.6" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="800" fill="${INK}">${level}</text>
</svg>`;
}

/**
 * 土砂災害のアイコン。雨雲・崩れる斜面・転がる岩・家に迫る土砂。
 */
function landslideSvg(level: WarningLevel): string {
  const c = WEATHER_COLOR[level];
  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="128" height="128">
  <defs><clipPath id="c"><rect x="5" y="5" width="54" height="54" rx="12"/></clipPath></defs>
  <rect x="2" y="2" width="60" height="60" rx="15" fill="${INK}"/>
  <g clip-path="url(#c)" stroke-linejoin="round" stroke-linecap="round">
    <rect width="64" height="64" fill="#6382b5"/>
    <path d="M0 5h64v8c-3 3-8 3-11 0-3 4-9 4-12 0-3 4-9 4-12 0-3 4-9 4-12 0-3 3-8 3-11 0-2 2-4 2-6 1z" fill="#334e7d"/>
    <path d="M0 38l10-10 8 6 6-4 8 8v20H0z" fill="#2f6f6d"/>
    <g stroke="#fff" stroke-width="2.4">
      <path d="M12 16l-4 9M20 18l-4 9M29 16l-5 11M37 16l-4 9M27 29l-2 5"/>
    </g>
    <path d="M64 9c-5 0-8 3-8 6-3 0-6 3-5 6-3 1-4 4-3 6l4-3 12-8z" fill="#5f9a4e" stroke="${INK}" stroke-width="1.4"/>
    <path d="M64 16l-12 8-8 10-9 15h29z" fill="#c69462" stroke="${INK}" stroke-width="1.4"/>
    <path d="M58 22l-9 12-5 9M61 28l-7 11-3 7M53 40l-3 6" stroke="#8a5a34" stroke-width="2.2" fill="none"/>
    <path d="M36 29l3-3 4 1 1 4-3 3-4-1z" fill="#a86f42" stroke="${INK}" stroke-width="1.3"/>
    <path d="M33 37l2-2 3 1v3l-3 1-2-1z" fill="#a86f42" stroke="${INK}" stroke-width="1.2"/>
    <path d="M26 41l3-4 5 0 2 4-3 4-5 0z" fill="#a86f42" stroke="${INK}" stroke-width="1.3"/>
    <path d="M4 44l9-7 9 7z" fill="#e8674f" stroke="${INK}" stroke-width="1.4"/>
    <rect x="6" y="43" width="14" height="9" fill="#fff" stroke="${INK}" stroke-width="1.4"/>
    <rect x="8.5" y="46" width="3" height="3" fill="#3f6fc0"/>
    <rect x="14" y="46" width="3" height="3" fill="#3f6fc0"/>
    <path d="M0 64V54c8-3 14-4 20-6 6-4 12-6 18-5 8-1 16 0 26 3v18z" fill="#8a5a34" stroke="${INK}" stroke-width="1.4"/>
    <path d="M10 58c3-1 6-1 8 0M26 53c3-1 6-1 8 0M40 57c3-1 7-1 10 0M30 60c2-.8 5-.8 7 0" stroke="#e0b07c" stroke-width="2.2" fill="none"/>
    <path d="M44 48l3-3 4 0 2 3-2 3-4 0z" fill="#a86f42" stroke="${INK}" stroke-width="1.2"/>
    <path d="M56 50c2-3 6-3 8-2v8h-10c-1-3 0-5 2-6z" fill="#5f9a4e" stroke="${INK}" stroke-width="1.3"/>
  </g>
  <rect x="3.5" y="3.5" width="57" height="57" rx="14" fill="none" stroke="${c}" stroke-width="3"/>
  <circle cx="53" cy="11" r="9.5" fill="${c}" stroke="${INK}" stroke-width="2.2"/>
  <text x="53" y="15.6" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="800" fill="${INK}">${level}</text>
</svg>`;
}

/** 雪の結晶（中心 x, y、半径 r） */
function snowflake(x: number, y: number, r: number, w: number): string {
  const arms = [0, 60, 120].map((deg) => {
    const a = (deg * Math.PI) / 180;
    const dx = Math.cos(a) * r;
    const dy = Math.sin(a) * r;
    return `M${x - dx} ${y - dy}L${x + dx} ${y + dy}`;
  });
  return `<path d="${arms.join('')}" stroke="#fff" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;
}

/**
 * 大雪のアイコン。雪雲・雪の結晶・雪をかぶった木と家（つらら）・積もった雪。
 */
function snowSvg(level: WarningLevel): string {
  const c = SNOW_COLOR[level];
  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="128" height="128">
  <defs><clipPath id="c"><rect x="5" y="5" width="54" height="54" rx="12"/></clipPath></defs>
  <rect x="2" y="2" width="60" height="60" rx="15" fill="${INK}"/>
  <g clip-path="url(#c)" stroke-linejoin="round" stroke-linecap="round">
    <rect width="64" height="64" fill="#566e9c"/>
    <path d="M0 5h64v9c-3 3-8 3-11 0-3 4-9 4-12 0-3 4-9 4-12 0-3 4-9 4-12 0-3 3-8 3-11 0-2 2-4 2-6 1z" fill="#2f4573"/>
    <path d="M0 38l12-8 6 3 8-6 10 7 10-4 18 8v8H0z" fill="#8ea3cc"/>
    ${snowflake(16, 23, 5.2, 1.8)}
    ${snowflake(40, 20, 4.4, 1.6)}
    <g fill="#fff">
      <circle cx="9" cy="17" r="1.5"/><circle cx="28" cy="19" r="1.4"/><circle cx="33" cy="27" r="1.6"/>
      <circle cx="24" cy="30" r="1.2"/><circle cx="50" cy="26" r="1.4"/><circle cx="8" cy="29" r="1.2"/>
      <circle cx="38" cy="33" r="1.3"/><circle cx="56" cy="34" r="1.2"/>
    </g>
    <path d="M14 30l-8 16h16z" fill="#2c5a46" stroke="${INK}" stroke-width="1.4"/>
    <path d="M14 30l-4.5 9c2 1.5 6 1.5 9 0z" fill="#fff" stroke="${INK}" stroke-width="1.2"/>
    <path d="M7.5 44c3 1.5 10 1.5 13 0" stroke="#fff" stroke-width="2.4" fill="none"/>
    <path d="M26 50v-7l6-5 6 5v7z" fill="#dbe4f4" stroke="${INK}" stroke-width="1.3"/>
    <path d="M33 42l13-10 14 10z" fill="#3f6fc0" stroke="${INK}" stroke-width="1.4"/>
    <rect x="36" y="41" width="21" height="11" fill="#fff" stroke="${INK}" stroke-width="1.4"/>
    <rect x="43.5" y="44" width="6" height="4.5" fill="#3f6fc0"/>
    <path d="M32 41c-1-5 5-10 14-12 8-1 15 3 16 8 0 3-2 5-4 4l-12-9-13 9c0 1-1 1-1 0z" fill="#fff" stroke="${INK}" stroke-width="1.4"/>
    <path d="M35 43v3M58 43v4M55 42v3" stroke="#dbe4f4" stroke-width="1.6"/>
    <path d="M0 64V50c6-3 12-3 18 0 6-3 12-4 18-1 6-3 14-3 20 0 3-1 6-1 8 0v15z" fill="#fff" stroke="${INK}" stroke-width="1.4"/>
    <path d="M8 57c5-2 10-2 15 0M34 58c5-2 11-2 16 0" stroke="#c7d4ee" stroke-width="2.2" fill="none"/>
  </g>
  <rect x="3.5" y="3.5" width="57" height="57" rx="14" fill="none" stroke="${c}" stroke-width="3"/>
  <circle cx="53" cy="11" r="9.5" fill="${c}" stroke="${INK}" stroke-width="2.2"/>
  <text x="53" y="15.6" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="800" fill="${INK}">${level}</text>
</svg>`;
}

/**
 * 大雨のアイコン。厚い雨雲・強い雨・街並み・傘・水たまりとはね。
 */
function rainSvg(level: WarningLevel): string {
  const c = WEATHER_COLOR[level];
  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="128" height="128">
  <defs><clipPath id="c"><rect x="5" y="5" width="54" height="54" rx="12"/></clipPath></defs>
  <rect x="2" y="2" width="60" height="60" rx="15" fill="${INK}"/>
  <g clip-path="url(#c)" stroke-linejoin="round" stroke-linecap="round">
    <rect width="64" height="64" fill="#4f6894"/>
    <path d="M0 5h64v12c-3 3-8 3-11 0-3 4-9 4-12 0-3 4-9 4-12 0-3 4-9 4-12 0-3 3-8 3-11 0-2 2-4 2-6 1z" fill="#253a63"/>
    <path d="M30 17c3 3 9 3 12 0 2 3 6 4 10 2 3 2 8 2 12-1v4c-4 3-9 3-12 1-4 2-8 1-10-2-3 3-9 3-12 0z" fill="#253a63"/>
    <g stroke="#fff" stroke-width="2.2">
      <path d="M9 22l-3 7M16 20l-4 9M23 22l-4 9M30 19l-5 11M37 22l-4 9M44 20l-4 9M51 22l-4 9M58 20l-3 7M12 32l-3 6M27 33l-3 6M55 31l-3 6"/>
    </g>
    <path d="M6 48v-9h4v-4h10v13z" fill="#2a3f66"/>
    <g fill="#9db2d6"><rect x="12" y="38" width="2" height="2"/><rect x="16" y="38" width="2" height="2"/><rect x="12" y="42" width="2" height="2"/><rect x="16" y="42" width="2" height="2"/></g>
    <path d="M0 50c2-4 6-5 9-3 2-3 6-3 8 0 2-2 5-2 7 1v4H0z" fill="#5f9a4e"/>
    <path d="M0 50h64v14H0z" fill="#3b5585"/>
    <path d="M44 34l-6 19" stroke="#9cc3ef" stroke-width="2.2"/>
    <path d="M38 53c-.5 2-3 2.5-4 .5" stroke="#9cc3ef" stroke-width="2.2" fill="none"/>
    <path d="M28 40c3-9 13-14 22-10 6 2 9 8 9 13-2-2-5-2-7 0-2-3-6-3-8-1-2-3-6-3-8 0-2-2-6-3-8-2z" fill="#6aa8e8" stroke="${INK}" stroke-width="1.5"/>
    <path d="M44 31c-2 4-3 7-3 11M50 30c1 4 1 8 0 12" stroke="#3f6fc0" stroke-width="2.4" fill="none"/>
    <path d="M47 29l1-3" stroke="${INK}" stroke-width="1.8"/>
    <g fill="#fff"><path d="M34 47l1 2a1 1 0 0 1-2 0z"/><path d="M57 46l1 2a1 1 0 0 1-2 0z"/><circle cx="38" cy="35" r="1"/><circle cx="53" cy="36" r="1"/></g>
    <ellipse cx="20" cy="57" rx="9" ry="2.6" fill="none" stroke="#8fb4e3" stroke-width="1.6"/>
    <ellipse cx="50" cy="58" rx="7" ry="2.2" fill="none" stroke="#8fb4e3" stroke-width="1.6"/>
    <path d="M18 54l-1.5-3M22 54l1.5-3M48 55l-1.5-3M52 55l1.5-3" stroke="#fff" stroke-width="1.8"/>
  </g>
  <rect x="3.5" y="3.5" width="57" height="57" rx="14" fill="none" stroke="${c}" stroke-width="3"/>
  <circle cx="53" cy="11" r="9.5" fill="${c}" stroke="${INK}" stroke-width="2.2"/>
  <text x="53" y="15.6" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="800" fill="${INK}">${level}</text>
</svg>`;
}

/** 絵柄を用意した種類。まだ絵柄のない種類はアイコンなしで表示する */
const ICONS: Partial<Record<WarningElem, (level: WarningLevel) => string>> = {
  flood: floodSvg,
  wave: waveSvg,
  landslide: landslideSvg,
  snow: snowSvg,
  rain: rainSvg,
};

const LEVELS: WarningLevel[] = [2, 3, 4, 5];

export const hasHazardIcon = (elem: WarningElem) => !!ICONS[elem];

/** 1 つの区域に複数の種類が出ているとき、同じ段階ならどのアイコンを優先するか（具体的な危険を示すものを先に） */
const ICON_PRIORITY: WarningElem[] = ['landslide', 'flood', 'tide', 'wave', 'snow', 'rain'];

const priorityRank = (e: WarningElem) => {
  const i = ICON_PRIORITY.indexOf(e);
  return i < 0 ? ICON_PRIORITY.length : i;
};

/** 区域の色を決める種類: 段階の高いもの、同じ段階なら ICON_PRIORITY の順 */
export function dominantKind<K extends { elem: WarningElem; level: WarningLevel }>(kinds: K[]): K | undefined {
  return [...kinds].sort((a, b) => b.level - a.level || priorityRank(a.elem) - priorityRank(b.elem))[0];
}

/** 区域に置くアイコンの種類を選ぶ: 段階の高いもの、同じ段階なら ICON_PRIORITY の順 */
export function pickIconKind<K extends { elem: WarningElem; level: WarningLevel }>(kinds: K[]): K | undefined {
  return dominantKind(kinds.filter((k) => hasHazardIcon(k.elem)));
}

/** 地図のスタイル内でのアイコン名（例: hazard-flood-4） */
export const hazardIconId = (elem: WarningElem, level: WarningLevel) => `hazard-${elem}-${level}`;

/** HTML（<img src>）で使うための data URL。絵柄がなければ null */
export function hazardIconUrl(elem: WarningElem, level: WarningLevel): string | null {
  const svg = ICONS[elem]?.(level);
  return svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null;
}

const images = new Map<string, Promise<HTMLImageElement>>();

function loadImage(url: string): Promise<HTMLImageElement> {
  let p = images.get(url);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image(128, 128);
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
    images.set(url, p);
  }
  return p;
}

/**
 * 地図にアイコンを登録する（スタイルを読み込むたびに呼ぶ）。
 * 画像の読み込みは非同期なので、その間に地図が空の画像で埋めていたら差し替える
 */
export function registerHazardIcons(map: maplibregl.Map) {
  for (const elem of Object.keys(ICONS) as WarningElem[]) {
    for (const level of LEVELS) {
      const id = hazardIconId(elem, level);
      loadImage(hazardIconUrl(elem, level)!).then((img) => {
        if (map.hasImage(id)) map.removeImage(id);
        // 128px の画像を 2 倍密度として扱い、画面上では 64px にする（大きさは icon-size で調整）
        map.addImage(id, img, { pixelRatio: 2 });
      });
    }
  }
}
