"""Transcribe the voice files of an inventory CSV (category_guess speech*, narration skipped) with faster-whisper.

usage: python -I transcribe.py <library dir> <inventory csv> <out csv> [model]
model defaults to base.en (CPU, int8; about 1,400 short barks in ~20 min). Resumable: rows already in <out csv> are
skipped. Decodes with soundfile (not PyAV), so it works where faster-whisper's own decoder breaks. Whisper invents
words for grunts and screams: treat a short transcript on an attack or death line as a guess.
"""
import csv, sys, os
from faster_whisper import WhisperModel
import numpy as np, soundfile as sf
from scipy.signal import resample_poly

def load16k(path):
    x, sr = sf.read(path, always_2d=True, dtype='float32')
    return resample_poly(x.mean(axis=1), 16000, sr).astype('float32')


lib, inv, out = sys.argv[1:4]
MODEL = sys.argv[4] if len(sys.argv) > 4 else "base.en"
rows = [r for r in csv.DictReader(open(inv, encoding="utf-8")) if r["category_guess"].startswith("speech") and r["category_guess"] != "speech-narration"]
model = WhisperModel(MODEL, device="cpu", compute_type="int8", cpu_threads=os.cpu_count() or 4)
done = set()
if os.path.exists(out):
    done = {r["path"] for r in csv.DictReader(open(out, encoding="utf-8"))}
new = not os.path.exists(out)
with open(out, "a", newline="", encoding="utf-8") as fh:
    w = csv.writer(fh)
    if new:
        w.writerow(["path", "transcript"])
    for i, r in enumerate(rows):
        if r["path"] in done:
            continue
        segs, _ = model.transcribe(load16k(os.path.join(lib, r["path"])), language="en", beam_size=1, vad_filter=False)
        text = " ".join(s.text.strip() for s in segs).strip()
        w.writerow([r["path"], text]); fh.flush()
        if i % 100 == 0:
            print(i, len(rows), flush=True)
print("done", len(rows))
