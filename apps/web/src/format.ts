const timeFmt = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const clockDateFmt = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'short',
});

const clockTimeFmt = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const quakeTimeFmt = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo',
  month: 'long',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

const hmFmt = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit' });

/** "10/9 11:12" */
export const formatTime = (iso: string) => timeFmt.format(new Date(iso));
/** { date: "2026.10.09", weekday: "木", time: "17:09:26" } */
export function clockParts(ms: number) {
  const d = new Date(ms);
  const parts = Object.fromEntries(clockDateFmt.formatToParts(d).map((p) => [p.type, p.value]));
  return { date: `${parts.year}.${parts.month}.${parts.day}`, weekday: parts.weekday ?? '', time: clockTimeFmt.format(d) };
}
export const formatHM = (iso: string) => hmFmt.format(new Date(iso));

export function formatAgo(iso: string, now: number) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}秒前`;
  if (s < 3600) return `${Math.floor(s / 60)}分前`;
  if (s < 86400) return `${Math.floor(s / 3600)}時間前`;
  return `${Math.floor(s / 86400)}日前`;
}

/** "10月9日 11:12ごろ" */
export const formatQuakeTime = (iso: string) => `${quakeTimeFmt.format(new Date(iso))}ごろ`;

/** 深さ（km）。0 は「ごく浅い」 */
export function formatDepth(km: number | null | undefined) {
  if (km == null) return '-';
  return km === 0 ? 'ごく浅い' : `${km}km`;
}
