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

/** チャンネルの /live ページから、現在配信中の動画 ID を取り出す（配信していなければ null） */
export async function resolveYoutubeLive(channelId: string): Promise<string | null> {
  const html = await fetch(`https://www.youtube.com/channel/${channelId}/live`, {
    headers: { 'Accept-Language': 'ja' },
  }).then((r) => r.text());
  // 配信中なら canonical が watch?v=<ID> になる
  return html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/)?.[1] ?? null;
}
