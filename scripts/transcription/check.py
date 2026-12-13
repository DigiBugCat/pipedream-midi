"""Compare soundtrack onsets with the film's modeled contact times.

Run `python scripts/transcription/check.py [local-audio-or-video]` with NumPy,
SciPy and ffmpeg installed. The default input is public/performance.m4a.
This measures timing coverage. A single onset can contain several instruments,
so these figures cannot establish pitch accuracy or the number of bearings.
"""

import argparse
import json
from pathlib import Path
import subprocess

import numpy as np
from scipy import ndimage, signal
from scipy.fft import rfft


ROOT = Path(__file__).resolve().parents[2]
RATE = 48_000
HOP = 96  # 2 ms


def read_audio(path):
    raw = subprocess.check_output([
        "ffmpeg", "-nostdin", "-v", "error", "-i", str(path.resolve(strict=True)),
        "-map", "0:a:0", "-ac", "2", "-ar", str(RATE), "-f", "f32le", "-",
    ])
    return np.frombuffer(raw, dtype="<f4").reshape(-1, 2)


def flux(audio, window):
    """Measure rises in both quiet partials and loud transients."""
    hop = np.arange(0, len(audio) - window, HOP)
    hann = np.hanning(window).astype("f")
    weights = np.minimum(2, ((50 + np.fft.rfftfreq(window, 1 / RATE)) / 1600) ** 0.66)
    spectra = []
    for start in range(0, len(hop), 1600):
        block = audio[hop[start:start + 1600, None] + np.arange(window)]
        stereo = np.stack([block.mean(2), block[:, :, 0] - block[:, :, 1]], axis=1)
        bins = np.sqrt(np.sum(abs(rfft(stereo * hann)) ** 2, axis=1))
        spectra.append(bins * (4 / window) * weights.astype("f"))
    magnitude = np.concatenate(spectra)
    delay = round(window * 0.225 / HOP)
    before, after = magnitude[:-delay], magnitude[delay:]
    # Suppress small frequency shifts of notes already ringing.
    local = ndimage.maximum_filter1d(np.log1p(before * 5500), 3, axis=1)
    log_rise = np.maximum(0, np.log1p(after * 5500) - local).mean(1)
    rise = np.maximum(0, after - 1.32 * before)
    transient = np.mean(rise**2, axis=1) ** 0.25
    curves = np.stack([log_rise, transient])
    curves /= np.maximum(np.percentile(curves, 99, axis=1, keepdims=True), 1e-9)
    times = (hop[delay:] + (window - delay * HOP) / 2) / RATE
    return times, curves


def attacks(audio):
    # A 20 ms window resolves pitches, an 8 ms window localizes percussion.
    t, (slow, strong) = flux(audio, 960)
    u, (fast, sharp) = flux(audio, 384)
    combined = 0.43 * slow + 0.27 * strong + np.interp(t, u, 0.18 * fast + 0.12 * sharp)
    envelope = ndimage.gaussian_filter1d(combined, 1)
    peaks = signal.find_peaks(envelope, prominence=0.085, distance=12)[0]
    return t[peaks], envelope[peaks]


def contacts():
    cues = json.loads((ROOT / "src/music/film.json").read_text())
    times = []
    for machine, rows in cues.items():
        # Use the two fixed rebound times from src/scene/triples.ts.
        offsets = (0, 399, 592) if machine in ("large", "small") else (0,)
        times.extend(ms + delay for ms, _, _ in rows for delay in offsets)
    return np.sort(times) / 1000


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, nargs="?", default=ROOT / "public/performance.m4a")
    args = parser.parse_args()
    onsets, strength = attacks(read_audio(args.source))
    hits = contacts()
    index = np.clip(np.searchsorted(hits, onsets), 1, len(hits) - 1)
    gap_ms = 1000 * np.minimum(abs(onsets - hits[index - 1]), abs(onsets - hits[index]))
    print(f"{len(hits)} modeled contacts")
    for threshold in (0.30, 0.40, 0.55):
        subset = gap_ms[strength > threshold]
        if not subset.size:
            print(f"No onsets above {threshold:.2f}")
            continue
        median, p95, maximum = np.percentile(subset, [50, 95, 100])
        print(
            f"Above {threshold:.2f} flux, {sum(subset <= 25)}/{len(subset)} attacks "
            f"fall within 25 ms. Median {median:.1f} ms, p95 {p95:.1f} ms, max {maximum:.1f} ms."
        )


if __name__ == "__main__":
    main()
