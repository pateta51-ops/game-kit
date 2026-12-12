"""Cut, trim, fade, loop and loudness-normalise the candidate clips listed in a picks.json.

usage: python -I cut_candidates.py <library dir> <picks.json> <out dir>
picks.json: {"picks": [{"cue", "src" (relative to the library), "why", and "max" (seconds, one-shot) or "loop"
(seconds, seamless loop); optional "start"}]}.
Writes <out dir>/<cue>-<n>.mp3 and <out dir>/candidates.json. Never writes to the library.
Needs numpy, scipy, soundfile, pyloudnorm and ffmpeg on PATH.
"""
import hashlib, json, os, subprocess, sys, tempfile
import numpy as np, soundfile as sf, pyloudnorm as pyln
from scipy.signal import resample_poly

TARGET_LUFS = -18.0       # one level for every clip; the game's volume settings scale from here
CEILING_DBFS = -1.0       # sample-peak ceiling after normalising (a limiter catches the rest)
RATE = 44100
SILENCE_DBFS = -50.0

lib, picks_path, out_dir = sys.argv[1:4]
os.makedirs(out_dir, exist_ok=True)
picks = json.load(open(picks_path, encoding="utf-8"))["picks"]
meter = pyln.Meter(RATE)

def lufs(x):
    pad = max(0, int(0.5 * RATE) - len(x))
    return meter.integrated_loudness(np.pad(x, ((0, pad), (0, 0))))

def fade(x, fin, fout):
    n_in = min(int(fin * RATE), len(x) // 2)
    n_out = min(int(fout * RATE), len(x) - n_in)
    if n_in > 0:
        x[:n_in] *= np.linspace(0, 1, n_in)[:, None]
    if n_out > 0:
        x[-n_out:] *= np.linspace(1, 0, n_out)[:, None] ** 2
    return x


def sha256_short(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()[:16]

def decode(path):
    with tempfile.TemporaryDirectory() as d:
        wav = os.path.join(d, "x.wav")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", path, wav], check=True)
        return sf.read(wav, always_2d=True, dtype="float32")[0]

counters, records, seen_names = {}, [], set()
for p in picks:
    cue = p["cue"]
    counters[cue] = counters.get(cue, 0) + 1
    name = f"{cue}-{counters[cue]}.mp3"
    if name in seen_names:
        sys.exit(f"ERROR: duplicate output filename '{name}'")
    seen_names.add(name)
    steps = []
    x, sr = sf.read(os.path.join(lib, p["src"]), always_2d=True, dtype="float32")
    if x.shape[1] == 1:
        x = np.repeat(x, 2, axis=1); steps.append("mono to stereo")
    if sr != RATE:
        x = resample_poly(x, RATE, sr, axis=0).astype("float32"); steps.append(f"resampled {sr} to {RATE} Hz")
    src_len = len(x) / RATE
    level = 20 * np.log10(np.abs(x).max(axis=1) + 1e-12)
    loud = np.nonzero(level > SILENCE_DBFS)[0]
    first, last = (loud[0], loud[-1]) if len(loud) else (0, len(x) - 1)

    if "loop" in p:
        L = p["loop"]
        xf = min(3.0, L / 6)
        start = p.get("start", 5.0 if src_len >= L + xf + 10 else first / RATE)
        a, n, nx = int(start * RATE), int(L * RATE), int(xf * RATE)
        if a + n + nx > len(x):
            a = max(0, len(x) - n - nx)
        body = x[a:a + n].copy()
        tail = x[a + n:a + n + nx]
        t = np.linspace(0, np.pi / 2, len(tail))[:, None]
        body[:len(tail)] = body[:len(tail)] * np.sin(t) + tail * np.cos(t)
        seg = (a / RATE, (a + n + nx) / RATE)
        steps.append(f"took {seg[0]:.2f}-{seg[1]:.2f} s; seamless loop of {L} s: "
                     f"the last {xf:.1f} s crossfaded (equal power) into the start")
        y = body
    else:
        start = p.get("start", max(0, first - int(0.005 * RATE)) / RATE)
        a = int(start * RATE)
        b = min(last + int(0.02 * RATE), len(x))
        trimmed = (a > 0) or (b < len(x))
        if trimmed:
            steps.append(f"trimmed silence below {SILENCE_DBFS:.0f} dBFS")
        mx = p.get("max")
        cut = mx is not None and (b - a) / RATE > mx
        if cut:
            b = a + int(mx * RATE)
        seg = (a / RATE, b / RATE)
        y = x[a:b].copy()
        fout = (1.5 if mx >= 4 else 0.25 * mx) if cut else min(0.02, len(y) / RATE / 10)
        y = fade(y, 0.005, fout)
        steps.append(f"took {seg[0]:.2f}-{seg[1]:.2f} s" + (f" (cut to {mx} s)" if cut else ""))
        steps.append(f"fade in 5 ms, fade out {fout * 1000:.0f} ms")

    before = lufs(y)
    gain = TARGET_LUFS - before
    peak_after = 20 * np.log10(np.abs(y).max() + 1e-12) + gain
    af = [f"volume={gain:.2f}dB"]
    steps.append(f"normalised {before:.1f} to {TARGET_LUFS:.0f} LUFS ({gain:+.1f} dB)")
    if peak_after > CEILING_DBFS:
        af.append(f"alimiter=limit={10 ** (CEILING_DBFS / 20):.4f}:attack=2:release=60:level=false")
        steps.append(f"peak limiter at {CEILING_DBFS:.0f} dBFS (peak would have been {peak_after:+.1f} dBFS)")
    bitrate = "160k" if "loop" in p else "192k"
    out = os.path.join(out_dir, name)
    with tempfile.TemporaryDirectory() as d:
        wav = os.path.join(d, "y.wav")
        sf.write(wav, y, RATE, subtype="FLOAT")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", wav, "-af", ",".join(af),
                        "-c:a", "libmp3lame", "-b:a", bitrate, out], check=True)
    steps.append(f"encoded MP3 {bitrate} stereo {RATE} Hz")
    z = decode(out)
    records.append({
        "file": name, "content_hash": sha256_short(out), "cue": cue, "source": p["src"], "why": p["why"],
        "segment_s": [round(seg[0], 3), round(seg[1], 3)], "source_duration_s": round(src_len, 3),
        "loop": "loop" in p, "steps": steps,
        "duration_s": round(len(z) / RATE, 3),
        "lufs": round(float(lufs(z)), 1), "peak_dbfs": round(float(20 * np.log10(np.abs(z).max() + 1e-12)), 1),
        "bytes": os.path.getsize(out),
    })
    print(name, records[-1]["duration_s"], records[-1]["lufs"], records[-1]["peak_dbfs"])

json.dump({"target_lufs": TARGET_LUFS, "format": "MP3 (libmp3lame), 44.1 kHz stereo; 192 kb/s one-shots, 160 kb/s loops",
           "clips": records}, open(os.path.join(out_dir, "candidates.json"), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
