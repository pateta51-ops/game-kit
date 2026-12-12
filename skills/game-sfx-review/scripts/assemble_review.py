"""Assemble the review page: one index.html plus the clip, voice and effect files next to it, ready to serve locally
or publish in count- and size-bounded batches.

usage: python -I assemble_review.py --meta meta.json --cues cues.json --candidates <clips dir>/candidates.json
         [--voice-rows voice-rows.json --voices <sprites dir>/voices.json]
         [--fx-map fx-map.json --fx-assets <fx dir>/fx-assets.json] [--other-project other-project.json]
         --out <review dir>
Ensures every candidate carries a sha256[:16] content_hash, warns loudly on dropped cues/orphans/empty voice rows,
and splits publish-files.json by BOTH count (<=250) AND size (<=60 MiB per call, index.html in batch 1).
"""
import argparse, hashlib, json, os, shutil, sys

TEMPLATE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "review_template.html")
PRIO = {"must": 0, "should": 1, "nice": 2}
MAX_FILES_PER_BATCH = 250
MAX_BYTES_PER_BATCH = 60 * 1024 * 1024
MAX_SINGLE_FILE_BYTES = 32 * 1024 * 1024


def sha256_short(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()[:16]


def fx_hash(eff):
    key_obj = {
        "id": eff.get("id", ""),
        "moment": eff.get("moment", ""),
        "source_effects": eff.get("source_effects", []),
        "recipe": eff.get("recipe", ""),
        "textures": eff.get("textures", []),
    }
    return hashlib.sha256(json.dumps(key_obj, sort_keys=True).encode("utf-8")).hexdigest()[:16]


def batch_files_by_count_and_size(out_dir, rel_files):
    # Ensure index.html is always first in batch 1
    ordered = ["index.html"] + sorted(f for f in set(rel_files) if f != "index.html")
    batches, cur, cur_bytes = [], [], 0
    oversized = []
    for f in ordered:
        sz = os.path.getsize(os.path.join(out_dir, f))
        if sz > MAX_SINGLE_FILE_BYTES:
            oversized.append((f, sz))
        if cur and (len(cur) >= MAX_FILES_PER_BATCH or cur_bytes + sz > MAX_BYTES_PER_BATCH):
            batches.append(cur)
            cur, cur_bytes = [], 0
        cur.append(f)
        cur_bytes += sz
    if cur:
        batches.append(cur)
    return batches, oversized


def main(argv=None):
    ap = argparse.ArgumentParser()
    for k in ("meta", "cues", "candidates", "voice-rows", "voices", "fx-map", "fx-assets", "other-project", "out"):
        ap.add_argument("--" + k)
    a = ap.parse_args(argv)
    load = lambda p: json.load(open(p, encoding="utf-8"))
    out = a.out
    os.makedirs(out, exist_ok=True)
    warnings = []

    meta = load(a.meta)
    C = load(a.cues)
    cand = load(a.candidates)
    cand_dir = os.path.dirname(os.path.abspath(a.candidates))

    by_cue = {}
    for c in cand["clips"]:
        rec = {k: c[k] for k in ("file", "content_hash", "source", "why", "segment_s", "source_duration_s",
                                 "loop", "steps", "duration_s", "lufs", "peak_dbfs",
                                 "prompt", "backend", "model", "variation") if k in c}
        src_path = os.path.join(cand_dir, c["file"])
        if not rec.get("content_hash") and os.path.isfile(src_path):
            rec["content_hash"] = sha256_short(src_path)
        by_cue.setdefault(c["cue"], []).append(rec)

    phases = list(C.get("phases") or list(dict.fromkeys(c["phase"] for c in C["cues"])))
    cues = []
    valid_cue_ids = set()
    for c in C["cues"]:
        if c.get("priority") not in PRIO:
            warnings.append(f"DROPPED cue '{c.get('id', '?')}': unrecognized priority '{c.get('priority')}' (expected must/should/nice)")
            continue
        if c["phase"] not in phases:
            phases.append(c["phase"])
        valid_cue_ids.add(c["id"])
        cues.append(dict(c, candidates=by_cue.get(c["id"], [])))

    for cid, orphan_clips in sorted(by_cue.items()):
        if cid not in valid_cue_ids:
            warnings.append(f"DROPPED {len(orphan_clips)} orphan clip(s) for unknown cue '{cid}': {[x['file'] for x in orphan_clips[:3]]}")

    cues.sort(key=lambda c: (phases.index(c["phase"]), PRIO[c["priority"]], c["id"]))
    files = []

    def copy(src, rel):
        dst = os.path.join(out, rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        if os.path.abspath(src) != os.path.abspath(dst):
            shutil.copy2(src, dst)
        files.append(rel.replace("\\", "/"))

    for c in cues:
        for k in c["candidates"]:
            copy(os.path.join(cand_dir, k["file"]), f"clips/{k['file']}")

    voices = None
    if a.voice_rows and a.voices:
        vr, vx = load(a.voice_rows), load(a.voices)
        vdir = os.path.dirname(os.path.abspath(a.voices))
        sets = {k: {"file": v["file"], "name": v["name"], "side": v["side"],
                    "clips": [{"slot": c["slot"], "start": c["start"], "end": c["end"], "t": c["transcript"],
                               "src": c["source"].split("/")[-1], "src_path": c["source"]} for c in v["clips"]]}
                for k, v in vx["sets"].items()}
        digest = {k: sha256_short(os.path.join(vdir, v["file"])) for k, v in sets.items()}
        rows = []
        for r in vr["rows"]:
            seen, keep = set(), []
            for k in r["sets"]:
                if k in sets and digest[k] not in seen:
                    seen.add(digest[k])
                    keep.append(k)
            if keep:
                rows.append(dict(r, sets=keep))
            else:
                warnings.append(f"DROPPED voice row '{r.get('id', '?')}': none of its sets {r.get('sets')} exist in voices.json")
        used = {k for r in rows for k in r["sets"]}
        sets = {k: v for k, v in sets.items() if k in used}
        for v in sets.values():
            copy(os.path.join(vdir, v["file"]), f"voices/{v['file']}")
        voices = {"cues": C.get("voice_cues", []), "sets": sets, "rows": rows, "groups": vr["groups"], "sides": vr["sides"],
                  "slot_labels": vr.get("slot_labels"), "coverage_text": vr.get("coverage_text", ""),
                  "search_placeholder": vr.get("search_placeholder"), "processing": vx.get("processing", "")}

    fx = None
    if a.fx_map and a.fx_assets:
        fmap, fas = load(a.fx_map), load(a.fx_assets)
        for eff in fmap.get("effects", []):
            eff["content_hash"] = fx_hash(eff)
        fdir = os.path.dirname(os.path.abspath(a.fx_assets))
        for f in [f"atlas-{i}.png" for i in sorted({it["atlas"] for it in fas["items"]})] + \
                 [f"flip/{f['name']}.png" for f in fas["flips"]] + [v["file"] for v in fas["videos"]]:
            copy(os.path.join(fdir, f), f"fx/{f}")
        fx = {"map": fmap, "assets": fas, "texture_dir": fmap.get("texture_dir", ""),
              "other_project": load(a.other_project) if a.other_project else None}

    data = {
        "schemaVersion": 2,
        "meta": meta,
        "cues": cues,
        "chains": C.get("chains", []),
        "voices": voices,
        "fx": fx,
        "target_lufs": cand.get("target_lufs", -18),
        "mean_lufs": cand.get("mean_lufs"),
    }
    html = open(TEMPLATE, encoding="utf-8").read()
    html = html.replace("__TITLE__", meta["title"])
    html = html.replace("/*__DATA__*/null", json.dumps(data, ensure_ascii=False).replace("</", "<\\/"))
    open(os.path.join(out, "index.html"), "w", encoding="utf-8").write(html)

    batches, oversized = batch_files_by_count_and_size(out, files)
    for f, sz in oversized:
        warnings.append(f"OVERSIZED file '{f}' ({sz / (1024*1024):.1f} MiB > 32 MiB single-file host limit)")
    json.dump({"batches": batches, "warnings": warnings}, open(os.path.join(out, "publish-files.json"), "w", encoding="utf-8"), indent=1)
    size = sum(os.path.getsize(os.path.join(out, f)) for f in set(files) | {"index.html"})
    for w in warnings:
        print("WARNING:", w, file=sys.stderr)
    print(f"{len(cues)} cues, {sum(len(c['candidates']) for c in cues)} clips, "
          f"{len(voices['rows']) if voices else 0} voice rows / {len(voices['sets']) if voices else 0} sprites, "
          f"{len(fx['map']['effects']) if fx else 0} effects; {len(set(files)) + 1} files (incl. index.html), "
          f"{size / 1e6:.1f} MB, {len(batches)} publish batch(es), {len(warnings)} warning(s)")


if __name__ == "__main__":
    main()
