import type { LatLng } from '@hazard/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import camerasJson from '../../../../data/cameras.json';
import { Panel } from './Panel';

export interface Camera {
  id: string;
  name: string;
  pref: string;
  lat: number;
  lng: number;
  /** videoId（特定の配信）か channelId（チャンネルの現在のライブ）のどちらか */
  youtube: { videoId?: string; channelId?: string };
  /** 配信元（出典表示用） */
  author?: string;
  tags?: string[];
}

export const cameras = camerasJson as Camera[];
const STORAGE_KEY = 'hazard:camera';

function loadSaved(): string | undefined {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

const EMBED_QUERY = 'autoplay=1&mute=1&playsinline=1';

/**
 * 埋め込み URL を決める。videoId があればそれを使う。
 * channelId だけのカメラ（配信をやり直すたびに動画 ID が変わるもの）は、
 * 開発サーバーの /api/yt-live で現在の動画 ID を解決する。解決できなければチャンネル埋め込みに戻す。
 */
function useEmbedUrl(c: Camera | undefined): string | null {
  const [resolved, setResolved] = useState<{ channel: string; url: string } | null>(null);
  const channel = c && !c.youtube.videoId ? c.youtube.channelId : undefined;

  useEffect(() => {
    if (!channel) return;
    let cancelled = false;
    const fallback = `https://www.youtube.com/embed/live_stream?channel=${channel}&${EMBED_QUERY}`;
    fetch(`/api/yt-live?channel=${channel}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ videoId: string | null }>) : { videoId: null }))
      .catch(() => ({ videoId: null }))
      .then(({ videoId }) => {
        if (!cancelled) setResolved({ channel, url: videoId ? `https://www.youtube.com/embed/${videoId}?${EMBED_QUERY}` : fallback });
      });
    return () => {
      cancelled = true;
    };
  }, [channel]);

  if (!c) return null;
  if (c.youtube.videoId) return `https://www.youtube.com/embed/${c.youtube.videoId}?${EMBED_QUERY}`;
  return resolved && resolved.channel === channel ? resolved.url : null;
}

/** 簡易距離（度）。並べ替え用途なので球面距離でなくてよい */
function dist(a: LatLng, c: Camera) {
  const dx = (a.lng - c.lng) * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dx, a.lat - c.lat);
}

/**
 * 表示中のカメラ。平常時は最後に手動で選んだもの、
 * focus（重大イベントの震源）が変わると最寄りのカメラへ自動で切り替える。
 */
export function useCameraSelection(focus: LatLng | null) {
  const sorted = useMemo(() => (focus ? [...cameras].sort((a, b) => dist(focus, a) - dist(focus, b)) : cameras), [focus]);
  const [activeId, setActiveId] = useState<string | undefined>(() => loadSaved() ?? sorted[0]?.id);

  useEffect(() => {
    if (focus && sorted[0]) setActiveId(sorted[0].id);
  }, [focus, sorted]);

  const choose = useCallback((id: string) => {
    setActiveId(id);
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // 保存できなくても表示は続ける
    }
  }, []);

  const active = cameras.find((c) => c.id === activeId) ?? sorted[0];
  return { sorted, active, choose };
}

interface Props {
  sorted: Camera[];
  active: Camera | undefined;
  onChoose: (id: string) => void;
  nearest: boolean;
  /** true なら映像だけを表示する（カメラ名と切替ボタンを隠す） */
  videoOnly?: boolean;
}

export function CameraPanel({ sorted, active, onChoose, nearest, videoOnly = false }: Props) {
  const src = useEmbedUrl(active);
  return (
    <Panel
      title={videoOnly && active ? `ライブカメラ ・ ${active.name}` : 'ライブカメラ'}
      right={videoOnly ? undefined : nearest ? '震源に近い順' : '地図のカメラをタップで切替'}
      className="shrink-0"
    >
      {!active ? (
        <div className="p-3 text-sm text-slate-400">
          カメラが未設定です。<code className="rounded bg-slate-800 px-1">data/cameras.json</code> に YouTube ライブを追加してください。
        </div>
      ) : (
        <>
          {/* PC では右の列を zoom で縮小している（COLUMN_ZOOM）が、iframe の中身は zoom に追従せず枠とずれるため、
              映像の枠だけ 1/0.8 倍に戻す（幅は列いっぱいのまま、iframe は等倍で描かれる） */}
          <div className="aspect-video w-full bg-black lg:[zoom:1.25]">
            {src ? (
              <iframe
                key={src}
                src={src}
                title={active.name}
                className="h-full w-full"
                allow="autoplay; encrypted-media; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            ) : (
              <div className="grid h-full place-items-center text-xs text-slate-500">配信を探しています…</div>
            )}
          </div>
          {!videoOnly && (
            <>
              <p className="truncate px-3 pt-1.5 text-xs text-slate-400">
                {active.pref} {active.name}
                {active.author && <span className="ml-2 text-slate-500">配信: {active.author}</span>}
              </p>
              <ul className="flex max-h-28 flex-wrap gap-1 overflow-y-auto p-2">
                {sorted.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => onChoose(c.id)}
                      className={`rounded px-2 py-1 text-xs ${c.id === active.id ? 'bg-sky-700 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
                    >
                      {c.name}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </Panel>
  );
}
