import type { LatLng } from '@hazard/shared';
import { useEffect, useMemo, useState } from 'react';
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
}

const cameras = camerasJson as Camera[];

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

/** focus（重大イベントの震源）が変わると最寄りのカメラへ自動で切り替える */
export function CameraPanel({ focus }: { focus: LatLng | null }) {
  const sorted = useMemo(() => (focus ? [...cameras].sort((a, b) => dist(focus, a) - dist(focus, b)) : cameras), [focus]);
  const [activeId, setActiveId] = useState<string | undefined>(sorted[0]?.id);

  useEffect(() => {
    if (focus && sorted[0]) setActiveId(sorted[0].id);
  }, [focus, sorted]);

  const active = cameras.find((c) => c.id === activeId) ?? sorted[0];

  return (
    <Panel title="ライブカメラ" right={focus ? '震源に近い順' : undefined} className="shrink-0">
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
          <ul className="flex flex-wrap gap-1 p-2">
            {sorted.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setActiveId(c.id)}
                  className={`rounded px-2 py-1 text-xs ${c.id === active.id ? 'bg-sky-700 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
                >
                  {c.pref} {c.name}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}
