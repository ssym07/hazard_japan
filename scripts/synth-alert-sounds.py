"""震度別のアラート音を合成する（オリジナル音源。外部素材は使わない）。

緊急地震速報のチャイムやサイレンを思わせる切迫感を出しつつ、実際の放送のチャイムとは異なる音にしている
（本物の速報と混同されないように）。震度が上がるほどテンポ・音程・持続時間を上げて緊急度を表す（震度7は6強をさらに強めたもの）。

使い方:
  pip install numpy soundfile
  python3 scripts/synth-alert-sounds.py <WAV の出力先>
  for f in <WAV の出力先>/*.wav; do afconvert -f m4af -d aac -b 128000 "$f" apps/web/public/sounds/$(basename "$f" .wav).m4a; done
"""
import os
import sys

import numpy as np
import soundfile as sf

RATE = 44100


def t_axis(sec: float) -> np.ndarray:
    return np.arange(int(sec * RATE)) / RATE


def bell(freq: float, sec: float, bright: float = 1.0) -> np.ndarray:
    """鐘のような音: 倍音を重ね、指数的に減衰させる"""
    t = t_axis(sec)
    partials = [(1.0, 1.0), (2.0, 0.5 * bright), (3.0, 0.25 * bright), (4.2, 0.12 * bright)]
    wave = sum(a * np.sin(2 * np.pi * freq * m * t) for m, a in partials)
    env = np.minimum(t / 0.004, 1.0) * np.exp(-t * 5.0)
    return wave * env


def square(freq: float, sec: float) -> np.ndarray:
    """角の取れた矩形波（奇数倍音の和）"""
    t = t_axis(sec)
    wave = sum(np.sin(2 * np.pi * freq * k * t) / k for k in (1, 3, 5, 7, 9))
    env = np.minimum(t / 0.005, 1.0) * np.minimum((sec - t) / 0.01, 1.0)
    return wave * env


def whoop(low: float, high: float, sec: float) -> np.ndarray:
    """一気に駆け上がるサイレン音"""
    t = t_axis(sec)
    sweep = low * (high / low) ** (t / sec)
    phase = 2 * np.pi * np.cumsum(sweep) / RATE
    wave = np.sign(np.sin(phase)) * 0.6 + np.sin(phase) * 0.4
    env = np.minimum(t / 0.01, 1.0) * np.minimum((sec - t) / 0.03, 1.0)
    return wave * env


def chime(base: float, step: float, repeats: int, bright: float = 1.0) -> np.ndarray:
    """上昇アルペジオのチャイム（根音・長3度・5度・オクターブ）を repeats 回"""
    ratios = [1.0, 1.26, 1.5, 2.0]
    note_len = 0.9
    total = step * len(ratios) * repeats + note_len
    out = np.zeros(int(total * RATE))
    for r in range(repeats):
        for i, ratio in enumerate(ratios):
            start = int((r * len(ratios) + i) * step * RATE)
            tone = bell(base * ratio, note_len, bright)
            out[start : start + len(tone)] += tone
    return out


def two_tone(high: float, low: float, beat: float, sec: float) -> np.ndarray:
    """高・低を交互に鳴らす警報音"""
    out = []
    n = int(sec / beat)
    for i in range(n):
        out.append(square(high if i % 2 == 0 else low, beat))
    return np.concatenate(out)


def silence(sec: float) -> np.ndarray:
    return np.zeros(int(sec * RATE))


def finish(x: np.ndarray) -> np.ndarray:
    """ピークを揃え、軽く飽和させて音圧を上げる"""
    x = x / (np.abs(x).max() or 1)
    x = np.tanh(x * 1.6) / np.tanh(1.6)
    return x * 0.9


SOUNDS = {
    # 震度5弱: チャイム ×2 を、間をあけて 2 セット
    'quake-5-lower': lambda: np.concatenate([chime(880, 0.11, 2), silence(0.25), chime(880, 0.11, 2)]),
    # 震度5強: 速く鋭いチャイム ×3 を 2 セット
    'quake-5-upper': lambda: np.concatenate([chime(988, 0.085, 3, bright=1.6), silence(0.15), chime(988, 0.085, 3, bright=1.6)]),
    # 震度6弱: 高低の警報音 → チャイム
    'quake-6-lower': lambda: np.concatenate([two_tone(960, 770, 0.22, 2.2), silence(0.15), chime(988, 0.085, 2, bright=1.6)]),
    # 震度6強: チャイム → 駆け上がるサイレンの連打
    'quake-6-upper': lambda: np.concatenate(
        [chime(1047, 0.075, 2, bright=1.8), silence(0.1)] + [np.concatenate([whoop(450, 1500, 0.55), silence(0.05)]) for _ in range(6)]
    ),
    # 震度7: 6強をさらに強めたもの。より高く速いチャイム ×3 → より高く短い間隔のサイレン ×10
    'quake-7': lambda: np.concatenate(
        [chime(1175, 0.065, 3, bright=2.0), silence(0.08)] + [np.concatenate([whoop(520, 1900, 0.42), silence(0.03)]) for _ in range(10)]
    ),
}

if __name__ == '__main__':
    dst = sys.argv[1]
    os.makedirs(dst, exist_ok=True)
    for name, make in SOUNDS.items():
        x = finish(make())
        sf.write(os.path.join(dst, name + '.wav'), x, RATE, subtype='PCM_16')
        print(f'{name}: {len(x) / RATE:.2f}s')
