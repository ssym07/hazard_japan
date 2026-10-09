import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin, type ProxyOptions } from 'vite';

/** CORS 非対応のニュース RSS を開発サーバー経由で取得する（src/news.ts と対応） */
const RSS_PROXY: Record<string, string> = {
  yahoo: 'https://news.yahoo.co.jp/rss/topics/domestic.xml',
  asahi: 'https://www.asahi.com/rss/asahi/newsheadlines.rdf',
  mainichi: 'https://mainichi.jp/rss/etc/mainichi-flash.rss',
  'google-disaster':
    'https://news.google.com/rss/search?q=' +
    encodeURIComponent('地震 OR 津波 OR 土砂災害 OR 大雨 when:1d') +
    '&hl=ja&gl=JP&ceid=JP:ja',
};

const proxy = Object.fromEntries(
  Object.entries(RSS_PROXY).map(([key, url]): [string, ProxyOptions] => {
    const u = new URL(url);
    return [`/rss/${key}`, { target: u.origin, changeOrigin: true, rewrite: () => u.pathname + u.search }];
  }),
);

/**
 * /api/yt-live?channel=UC... → { videoId } を返す。
 * 半日ごとに配信をやり直して動画 ID が変わるライブカメラ用に、チャンネルで現在配信中の動画 ID を解決する。
 */
function youtubeLiveResolver(): Plugin {
  const cache = new Map<string, { videoId: string | null; at: number }>();
  const TTL_MS = 5 * 60 * 1000;
  return {
    name: 'youtube-live-resolver',
    configureServer(server) {
      server.middlewares.use('/api/yt-live', async (req, res) => {
        const channel = new URL(req.url ?? '', 'http://localhost').searchParams.get('channel') ?? '';
        res.setHeader('Content-Type', 'application/json');
        if (!/^UC[\w-]{22}$/.test(channel)) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'invalid channel' }));
          return;
        }
        const hit = cache.get(channel);
        if (hit && Date.now() - hit.at < TTL_MS) {
          res.end(JSON.stringify({ videoId: hit.videoId }));
          return;
        }
        try {
          const html = await fetch(`https://www.youtube.com/channel/${channel}/live`, {
            headers: { 'Accept-Language': 'ja' },
          }).then((r) => r.text());
          // 配信中なら canonical が watch?v=<ID> になる
          const videoId = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/)?.[1] ?? null;
          cache.set(channel, { videoId, at: Date.now() });
          res.end(JSON.stringify({ videoId }));
        } catch {
          res.statusCode = 502;
          res.end(JSON.stringify({ error: 'fetch failed' }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), youtubeLiveResolver()],
  // スマホから同一 LAN で確認できるよう外部公開
  server: { host: true, proxy },
});
