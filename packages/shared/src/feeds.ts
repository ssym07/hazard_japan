// ブラウザから直接取得できない外部リソースの中継設定。
// 開発時は apps/web/vite.config.ts、本番は apps/worker が同じ定義を使う。

/** /rss/<key> で中継するニュース RSS（CORS 非対応のもの） */
export const RSS_FEEDS: Record<string, string> = {
  yahoo: 'https://news.yahoo.co.jp/rss/topics/domestic.xml',
  tbs: 'https://newsdig.tbs.co.jp/list/feed/rss',
  ntv: 'https://news.ntv.co.jp/rss/index.rdf',
  livedoor: 'https://news.livedoor.com/topics/rss/dom.xml',
  'google-disaster':
    'https://news.google.com/rss/search?q=' + encodeURIComponent('地震 OR 津波 OR 土砂災害 OR 大雨 when:2d') + '&hl=ja&gl=JP&ceid=JP:ja',
};

/** YouTube のチャンネル ID（UC + 22 文字） */
export const YOUTUBE_CHANNEL_ID = /^UC[\w-]{22}$/;

/** 短時間に問い合わせすぎて、YouTube にボット扱いされたとき */
export class YoutubeBlockedError extends Error {
  constructor() {
    super('YouTube にアクセスを制限されました（google.com/sorry）。しばらく時間をおいてください');
  }
}

/**
 * YouTube のページの HTML を取得する。
 * アクセスを制限されると google.com/sorry に飛ばされ、本来のページが返らない。
 * それを「配信なし」と取り違えないよう、例外にする。
 */
export async function fetchYoutubePage(url: string): Promise<string> {
  const res = await fetch(url, { headers: { 'Accept-Language': 'ja' } });
  if (res.status === 429 || res.url.includes('google.com/sorry')) throw new YoutubeBlockedError();
  const html = await res.text();
  if (html.includes('google.com/sorry/index')) throw new YoutubeBlockedError();
  return html;
}

/** チャンネルの /live ページから、現在配信中の動画 ID を取り出す（配信していなければ null） */
export async function resolveYoutubeLive(channelId: string): Promise<string | null> {
  const html = await fetchYoutubePage(`https://www.youtube.com/channel/${channelId}/live`);
  // 配信中なら canonical が watch?v=<ID> になる
  return html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/)?.[1] ?? null;
}
