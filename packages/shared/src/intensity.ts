import type { Intensity, IntensityRange } from './types';

const RANK: Record<Intensity, number> = {
  '1': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5-': 5,
  '5-?': 5,
  '5+': 6,
  '6-': 7,
  '6+': 8,
  '7': 9,
};

export function intensityRank(i: Intensity | null | undefined): number {
  return i ? RANK[i] : 0;
}

/** a が b 以上なら true */
export function intensityAtLeast(a: Intensity | null | undefined, b: Intensity): boolean {
  return intensityRank(a) >= RANK[b];
}

export const INTENSITY_LABEL: Record<Intensity, string> = {
  '1': '1',
  '2': '2',
  '3': '3',
  '4': '4',
  '5-': '5弱',
  '5+': '5強',
  '6-': '6弱',
  '6+': '6強',
  '7': '7',
  '5-?': '5弱以上',
};

/** 気象庁の震度配色に準拠 */
export const INTENSITY_COLOR: Record<Intensity, { bg: string; fg: string }> = {
  '1': { bg: '#f2f2ff', fg: '#111' },
  '2': { bg: '#00aaff', fg: '#111' },
  '3': { bg: '#0041ff', fg: '#fff' },
  '4': { bg: '#fae696', fg: '#111' },
  '5-': { bg: '#ffe600', fg: '#111' },
  '5-?': { bg: '#ffe600', fg: '#111' },
  '5+': { bg: '#ff9900', fg: '#111' },
  '6-': { bg: '#ff2800', fg: '#fff' },
  '6+': { bg: '#a50021', fg: '#fff' },
  '7': { bg: '#b40068', fg: '#fff' },
};

export function formatIntensityRange(r: IntensityRange | null): string {
  if (!r) return '不明';
  if (r.to === 'over') return `${INTENSITY_LABEL[r.from]}程度以上`;
  if (r.from === r.to) return INTENSITY_LABEL[r.from];
  return `${INTENSITY_LABEL[r.from]}〜${INTENSITY_LABEL[r.to]}`;
}

/** "5弱" "5-" "5強" など表記ゆれのある文字列を Intensity に変換する */
export function parseIntensity(s: string | null | undefined): Intensity | null {
  if (!s) return null;
  const t = s.trim().replace('震度', '');
  switch (t) {
    case '1':
    case '2':
    case '3':
    case '4':
    case '7':
      return t;
    case '5弱':
    case '5-':
      return '5-';
    case '5強':
    case '5+':
      return '5+';
    case '6弱':
    case '6-':
      return '6-';
    case '6強':
    case '6+':
      return '6+';
    case '5弱以上':
      return '5-?';
    default:
      return null;
  }
}
