"""Scan an audio library and write one CSV row per file.

usage: python -I inventory.py <library dir> <out csv>
Read-only on the library. Per file: format, duration, channels, rate, peak dBFS, integrated LUFS, signal features
(active fraction, onsets, attack time, spectral centroid, flatness) and a category guess from folder, name and signal.
Files libsndfile cannot open are listed as FAIL lines: convert them with ffmpeg/vgmstream first, never guess.
Needs numpy, soundfile, pyloudnorm. Tune FOLDER_RULES / NAME_RULES to the library before trusting the guess column.
"""
import csv, sys, os, re
import numpy as np, soundfile as sf, pyloudnorm as pyln

lib, out = sys.argv[1], sys.argv[2]

def features(x, sr):
    m = x.mean(axis=1) if x.ndim > 1 else x
    n = len(m)
    hop = max(1, int(sr * 0.02))
    frames = m[: n - n % hop].reshape(-1, hop) if n >= hop else m.reshape(1, -1)
    rms = np.sqrt((frames ** 2).mean(axis=1) + 1e-12)
    db = 20 * np.log10(rms + 1e-12)
    loud = db > db.max() - 30
    active = loud.mean()                      # fraction of time near the top level
    onsets = int(((db[1:] - db[:-1]) > 9).sum())
    attack = int(np.argmax(db)) * 0.02        # time to loudest frame
    # spectral centroid + flatness on up to 6 s from the loudest region
    c = int(np.argmax(rms)) * hop
    seg = m[max(0, c - 3 * sr): c + 3 * sr]
    if len(seg) < 2048:
        seg = np.pad(seg, (0, 2048 - len(seg)))
    win = 2048
    specs = []
    for i in range(0, len(seg) - win + 1, win):
        s = np.abs(np.fft.rfft(seg[i:i + win] * np.hanning(win))) + 1e-9
        specs.append(s)
    S = np.mean(specs, axis=0)
    f = np.fft.rfftfreq(win, 1 / sr)
    centroid = float((f * S).sum() / S.sum())
    flatness = float(np.exp(np.log(S).mean()) / S.mean())
    return active, onsets, attack, centroid, flatness

FOLDER_RULES = [  # (path segment, category); extend per library, first match wins
    (("music", "mus", "bgm", "soundtrack"), "music"),
    (("ambience", "ambient", "amb", "location", "locations", "environment"), "ambience"),
    (("voice", "voices", "vo", "dialog", "dialogue", "speech", "barks"), "speech"),
    (("ui", "hud", "menu", "interface"), "ui"),
]
NAME_RULES = [  # (substring of the file name, category)
    ("footstep", "footsteps"), ("hoof", "footsteps"), ("horse", "footsteps"), ("step", "footsteps"),
    ("sword", "weapons"), ("axe", "weapons"), ("arrow", "weapons"), ("bow", "weapons"), ("gun", "weapons"),
    ("laser", "weapons"), ("phaser", "weapons"), ("shot", "weapons"), ("attack", "weapons"),
    ("hit", "impact"), ("impact", "impact"), ("explo", "impact"), ("thunder", "impact"), ("crash", "impact"),
    ("whoosh", "sweep"), ("swoosh", "sweep"), ("swish", "sweep"), ("roll", "sweep"),
    ("scream", "creatures"), ("roar", "creatures"), ("growl", "creatures"), ("monster", "creatures"),
    ("heart", "tonal-sting"), ("win", "tonal-sting"), ("lose", "tonal-sting"), ("stinger", "tonal-sting"),
    ("horn", "tonal-sting"), ("magic", "tonal-sting"), ("loop", "ambience"),
]

def guess(path, dur, active, onsets, centroid, flatness):
    p = path.replace("\\", "/").lower()
    name = os.path.basename(p)
    segs = p.split("/")[:-1]
    for keys, cat in FOLDER_RULES:
        if any(s in keys for s in segs):
            if cat == "speech":
                if any(s in ("quest", "tutorial", "narration", "narrator", "cutscene", "story") for s in segs):
                    return "speech-narration"
                if re.search(r"[_-](death|die|dies|dying)", name):
                    return "speech-death"
                if re.search(r"[_-](attack|hit|fight)", name):
                    return "speech-attack"
            if cat != "ui":
                return cat
    keys = NAME_RULES
    for k, cat in keys:
        if k in name:
            return cat
    if dur > 8 and active > 0.6:
        return "ambience"
    if flatness > 0.25 and dur < 2.5:
        return "sweep" if active > 0.35 else "impact"
    if dur < 1.2 and onsets <= 2:
        return "impact" if centroid > 1500 else "ui-click"
    return "tonal-sting" if flatness < 0.08 else "impact"

rows, bad = [], []
for root, _, files in os.walk(lib):
    for fn in sorted(files):
        full = os.path.join(root, fn)
        rel = os.path.relpath(full, lib).replace("\\", "/")
        try:
            info = sf.info(full)
            x, sr = sf.read(full, always_2d=True, dtype="float32")
        except Exception as e:
            bad.append((rel, str(e)))
            continue
        dur = len(x) / sr
        peak = float(np.abs(x).max()) if len(x) else 0.0
        try:
            lufs = pyln.Meter(sr).integrated_loudness(x if dur >= 0.4 else np.pad(x, ((0, int(0.4 * sr)), (0, 0))))
        except Exception:
            lufs = float("nan")
        active, onsets, attack, centroid, flat = features(x, sr)
        rows.append({
            "path": rel, "folder": rel.split("/")[0], "format": info.format + "/" + info.subtype,
            "duration_s": round(dur, 3), "channels": info.channels, "sample_rate": sr,
            "peak_dbfs": round(20 * np.log10(peak + 1e-12), 2),
            "integrated_lufs": "" if not np.isfinite(lufs) else round(lufs, 2),
            "active_frac": round(active, 3), "onsets": onsets, "attack_s": round(attack, 2),
            "centroid_hz": int(centroid), "flatness": round(flat, 3),
            "category_guess": guess(rel, dur, active, onsets, centroid, flat),
            "transcript": "",
        })
with open(out, "w", newline="", encoding="utf-8") as fh:
    w = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
    w.writeheader(); w.writerows(rows)
print(len(rows), "decoded;", len(bad), "failed")
for b in bad:
    print("FAIL", *b)
