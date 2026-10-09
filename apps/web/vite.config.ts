import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin, type ProxyOptions } from 'vite';
import { resolveYoutubeLive, RSS_FEEDS, YOUTUBE_CHANNEL_ID } from '../../packages/shared/src/feeds';

// 開発サーバー用の中継。本番では apps/worker が同じ役割を担う。

/** CORS 非対応のニュース RSS を /rss/<key> で中継する（src/news.ts と対応） */
const proxy = Object.fromEntries(
  Object.entries(RSS_FEEDS).map(([key, url]): [string, ProxyOptions] => {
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
        if (!YOUTUBE_CHANNEL_ID.test(channel)) {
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
          const videoId = await resolveYoutubeLive(channel);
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
  build: {
    // 更新頻度の低いライブラリを分けて、アプリ更新時もブラウザのキャッシュを使えるようにする
    rollupOptions: {
      output: {
        manualChunks: { maplibre: ['maplibre-gl'], react: ['react', 'react-dom'] },
      },
    },
    // MapLibre 単体で約 1MB（gzip 後 約 280kB）あるため
    chunkSizeWarningLimit: 1100,
  },
});
