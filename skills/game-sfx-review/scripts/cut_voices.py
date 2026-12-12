"""Cut every voice set into one MP3 per set (an audio sprite), so a review page needs one file per character.

usage: python -I cut_voices.py <library dir> <voice-sets.json> <out dir>
voice-sets.json is group_voices.py's output (keys "slot_order" and "voice_sets").
Writes <out dir>/<set>.mp3 and <out dir>/voices.json (per line: slot, source, start/end inside the sprite, transcript,
loudness). Each line: mono, 44.1 kHz, silence below -45 dBFS trimmed, 5 ms / 30 ms fades, -18 LUFS (peak capped at
-1 dBFS), then 0.3 s of silence before the next line; a 50 ms lead-in absorbs MP3 decoder delay.
Play a line with Web Audio: decode the sprite once, then source.start(0, start, end - start).
Never writes to the library.
"""
import json, os, re, subprocess, sys, tempfile
import numpy as np, soundfile as sf, pyloudnorm as pyln
from scipy.signal import resample_poly

RATE, TARGET, CEIL, SIL, GAP = 44100, -18.0, -1.0, -45.0, 0.3
lib, cv_path, out_dir = sys.argv[1:4]
os.makedirs(out_dir, exist_ok=True)
meter = pyln.Meter(RATE)
_vs = json.load(open(cv_path, encoding="utf-8"))
sets = _vs["voice_sets"]
ORDER = _vs.get("slot_order") or sorted({s for v in sets.values() for s in v["slots"]})

def safe(key):
    return re.sub(r"[^A-Za-z0-9_-]", "-", key)

index, seen_names = {}, {}
for key, v in sets.items():
    parts, clips, t = [], [], 0.0
    for slot in sorted(v["slots"], key=lambda k: ORDER.index(k) if k in ORDER else len(ORDER)):
        for f in v["slots"][slot]:
            x, sr = sf.read(os.path.join(lib, f["src"]), always_2d=True, dtype="float32")
            x = x.mean(axis=1)
            if sr != RATE:
                x = resample_poly(x, RATE, sr).astype("float32")
            lvl = 20 * np.log10(np.abs(x) + 1e-12)
            loud = np.nonzero(lvl > SIL)[0]
            if not len(loud):
                continue
            y = x[max(0, loud[0] - int(.01 * RATE)): loud[-1] + int(.03 * RATE)].copy()
            n_in, n_out = int(.005 * RATE), min(int(.03 * RATE), len(y) // 4)
            y[:n_in] *= np.linspace(0, 1, n_in)
            y[-n_out:] *= np.linspace(1, 0, n_out)
            pad = np.pad(y, (0, max(0, int(.5 * RATE) - len(y))))[:, None]
            gain = 10 ** ((TARGET - meter.integrated_loudness(pad)) / 20)
            peak = np.abs(y).max() * gain
            if peak > 10 ** (CEIL / 20):
                gain *= 10 ** (CEIL / 20) / peak
            y = (y * gain).astype("float32")
            clips.append({"slot": slot, "source": f["src"], "start": round(t, 3), "end": round(t + len(y) / RATE, 3),
                          "transcript": f["transcript"],
                          "lufs": round(float(meter.integrated_loudness(np.pad(y, (0, max(0, int(.5 * RATE) - len(y))))[:, None])), 1)})
            parts += [y, np.zeros(int(GAP * RATE), "float32")]
            t += len(y) / RATE + GAP
    if not clips:
        continue
    name = safe(key) + ".mp3"
    if name in seen_names:
        sys.exit(f"ERROR: voice sprite filename collision '{name}' between sets '{seen_names[name]}' and '{key}'")
    seen_names[name] = key
    with tempfile.TemporaryDirectory() as d:
        wav = os.path.join(d, "v.wav")
        sf.write(wav, np.concatenate([np.zeros(int(.05 * RATE), "float32")] + parts), RATE, subtype="FLOAT")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", wav, "-c:a", "libmp3lame", "-b:a", "96k", "-ac", "1",
                        os.path.join(out_dir, name)], check=True)
    for c in clips:  # the 50 ms lead-in absorbs MP3 decoder delay
        c["start"] = round(c["start"] + .05, 3); c["end"] = round(c["end"] + .05, 3)
    index[key] = {"file": name, "name": v["name"], "side": v["side"], "clips": clips}
    print(name, len(clips))
json.dump({"processing": "mono 44.1 kHz; silence < -45 dBFS trimmed; fades 5 ms in, 30 ms out; -18 LUFS, peak <= -1 dBFS; "
                         "0.3 s gaps; MP3 96 kb/s mono", "sets": index},
          open(os.path.join(out_dir, "voices.json"), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
