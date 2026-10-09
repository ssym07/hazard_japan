import type { ISODateTime } from './types';

/** "2026/10/09 11:12:00(.123)" 形式の JST 文字列を "+09:00" 付き ISO 8601 に変換する */
export function jstToISO(s: string): ISODateTime {
  const m = s.trim().match(/^(\d{4})[/-](\d{2})[/-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?(\.\d+)?/);
  if (!m) return s;
  const [, y, mo, d, h, mi, sec = '00', ms = ''] = m;
  return `${y}-${mo}-${d}T${h}:${mi}:${sec}${ms}+09:00`;
}

export function nowISO(): ISODateTime {
  return new Date().toISOString();
}
