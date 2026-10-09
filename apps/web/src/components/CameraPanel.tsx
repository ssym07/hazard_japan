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

function embedUrl(c: Camera) {
  const q = 'autoplay=1&mute=1&playsinline=1';
  if (c.youtube.videoId) return `https://www.youtube.com/embed/${c.youtube.videoId}?${q}`;
  return `https://www.youtube.com/embed/live_stream?channel=${c.youtube.channelId}&${q}`;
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
}

export function CameraPanel({ sorted, active, onChoose, nearest }: Props) {
  return (
    <Panel title="ライブカメラ" right={nearest ? '震源に近い順' : '地図のカメラをタップで切替'} className="shrink-0">
      {!active ? (
        <div className="p-3 text-sm text-slate-400">
          カメラが未設定です。<code className="rounded bg-slate-800 px-1">data/cameras.json</code> に YouTube ライブを追加してください。
        </div>
      ) : (
        <>
          <div className="aspect-video w-full bg-black">
            <iframe
              key={active.id}
              src={embedUrl(active)}
              title={active.name}
              className="h-full w-full"
              allow="autoplay; encrypted-media; picture-in-picture"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          </div>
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
    </Panel>
  );
}
