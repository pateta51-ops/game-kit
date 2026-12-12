import collections
import csv
import glob
import hashlib
import json
import os
import re
import sys


def norm_rel(path, root):
    return os.path.relpath(path, root).replace("\\", "/")


def read_text(path, errors, label=None, encoding="utf-8"):
    try:
        with open(path, encoding=encoding, newline="") as fh:
            return fh.read()
    except FileNotFoundError:
        return None
    except Exception as e:
        errors.append(f"{label or path}: could not read ({e})")
        return None


def parse_declared_skips(readme_text):
    skips = set()
    if not readme_text:
        return skips
    if re.search(r"^\s*(?:[-*]\s*)?Scope\s*:\s*rules[\s-]*only\b", readme_text, re.I | re.M):
        skips.update({"cards", "art", "vectors", "scanning", "fonts"})
    for m in re.finditer(r"Skipped\s+by\s+the\s+owner[^:\n]*:\s*([^\n]+)", readme_text, re.I):
        raw = m.group(1).lower()
        for token in re.split(r"[,;/+]|\band\b", raw):
            t = token.strip().strip(".")
            if not t:
                continue
            if "vector" in t or "svg" in t:
                skips.add("vectors")
            if "scan" in t:
                skips.add("scanning")
            if "art" in t or "face" in t or "manifest" in t or "image" in t:
                skips.add("art")
            if "card" in t or "csv" in t:
                skips.add("cards")
            if "font" in t:
                skips.add("fonts")
            if "rule" in t:
                skips.add("rules")
    return skips


def extract_manifest_faces(data):
    if isinstance(data, list):
        return data, "list"
    if isinstance(data, dict):
        for key in ("faces", "exports"):
            if key in data:
                val = data[key]
                if isinstance(val, list):
                    return val, key
                if isinstance(val, dict):
                    return list(val.values()), key
        dict_vals = [v for v in data.values() if isinstance(v, dict) and any(k in v for k in ("id", "componentId", "component_id", "path", "file"))]
        if dict_vals:
            return dict_vals, "dict-values"
    return None, "unrecognized"


def validate_dossier(root_arg):
    root = os.path.abspath(root_arg)
    if not os.path.isdir(root):
        print(f"ERROR dossier root does not exist: {root_arg}")
        print("RESULT: FAIL (1 ERROR, 0 WARNING)")
        return 1

    E = []
    W = []

    def rd(rel_path):
        full = os.path.join(root, rel_path)
        if not os.path.isfile(full):
            return ""
        txt = read_text(full, E, label=rel_path)
        return "" if txt is None else txt

    readme = rd("README.md")
    skips = parse_declared_skips(readme)
    if skips:
        print("SKIPPED (declared):", ", ".join(sorted(skips)))

    ids = set()
    for f in sorted(glob.glob(os.path.join(root, "**", "*.csv"), recursive=True)):
        rel = norm_rel(f, root)
        parts = rel.split("/")
        if any(p == "_work" or p.startswith("_work") for p in parts) or "raw" in parts[:-1]:
            continue
        try:
            with open(f, encoding="utf-8-sig", newline="") as fh:
                rows = list(csv.reader(fh))
        except Exception as e:
            E.append(f"{rel}: csv does not parse ({e})")
            continue
        counts = {len(r) for r in rows if r}
        if len(counts) > 1:
            E.append(f"{rel}: rows have {sorted(counts)} fields")
        if "cards" in parts[:-1] and rows:
            h = rows[0]
            k = next((i for i, c in enumerate(h) if c in ("component_id", "id")), None)
            if k is not None:
                ids |= {r[k].strip() for r in rows[1:] if len(r) > k and r[k].strip()}

    m_path = os.path.join(root, "art", "game", "manifest.json")
    if os.path.isfile(m_path):
        m = read_text(m_path, E, label="art/game/manifest.json")
        if m is not None:
            try:
                j = json.loads(m)
                faces, wrapper = extract_manifest_faces(j)
                if faces is None:
                    W.append("manifest: unrecognized wrapper shape; no faces or file paths could be compared")
                    print("manifest faces: 0 card ids:", len(ids))
                else:
                    face_objs = [x for x in faces if isinstance(x, dict)]
                    file_paths = []
                    manifest_entries = []
                    base_ids = set()
                    sided_ids = set()
                    for x in face_objs:
                        fp = x.get("path") or x.get("file")
                        if isinstance(fp, str) and fp.strip():
                            file_paths.append(fp.strip())
                        cid = str(x.get("id") or x.get("componentId") or x.get("component_id") or "").strip()
                        side = str(x.get("side") or "").strip()
                        if cid:
                            base_ids.add(cid)
                            sid = f"{cid}-{side}" if side else ""
                            if sid:
                                sided_ids.add(sid)
                            manifest_entries.append((cid, side, sid))

                    if not file_paths:
                        W.append("manifest: no file/path entries found; missing-file check compared nothing")
                    else:
                        miss = [
                            fp for fp in file_paths
                            if not os.path.isfile(os.path.join(root, "art", "game", fp))
                            and not os.path.isfile(os.path.join(root, fp))
                        ]
                        if miss:
                            E.append(f"manifest: {len(miss)} files missing, e.g. {miss[:3]}")

                    if not base_ids:
                        W.append("manifest: no face ids found; card-to-manifest id comparison checked nothing")
                    elif ids:
                        unmatched_cards = sorted(c for c in ids if c not in base_ids and c not in sided_ids)
                        unmatched_manifest = sorted({
                            cid for (cid, _side, sid) in manifest_entries
                            if cid not in ids and (not sid or sid not in ids)
                        })
                        if unmatched_cards:
                            W.append(f"{len(unmatched_cards)} card ids not in manifest, e.g. {unmatched_cards[:3]}")
                        if unmatched_manifest:
                            W.append(f"{len(unmatched_manifest)} manifest ids not in cards, e.g. {unmatched_manifest[:3]}")
                    print(f"manifest faces: {len(face_objs)} ({wrapper}) files checked: {len(file_paths)} card ids: {len(ids)}")
            except Exception as e:
                E.append(f"manifest.json: {e}")

    g = rd("gaps.md")
    if g:
        hs = re.findall(r"^#{2,3} +(G-?\d+[^\n]*)", g, re.M)
        cl = sum(1 for h in hs if re.search(r"CLOSED", h, re.I))
        print(f"gaps: {len(hs)} entries, {cl} with CLOSED in the heading, {len(hs) - cl} others")

    for name, rel_p in (("conflicts", "conflicts.md"), ("arbiter questions", "arbiter-questions.md")):
        t = rd(rel_p)
        if t:
            entries = len(set(re.findall(r"^#{2,3} +((?:C|CN|AQ)-?\d+)", t, re.M)))
            print(f"{name}: {entries} entries, DECISION NEEDED x{t.count('DECISION NEEDED')}")

    svg_hashes = collections.defaultdict(list)
    for f in sorted(glob.glob(os.path.join(root, "vector", "**", "*.svg"), recursive=True)):
        try:
            with open(f, "rb") as fh:
                svg_hashes[hashlib.md5(fh.read()).hexdigest()].append(norm_rel(f, root))
        except Exception as e:
            E.append(f"{norm_rel(f, root)}: could not read svg ({e})")
    dups = [v for v in svg_hashes.values() if len(v) > 1]
    if dups:
        W.append(f"{sum(len(v) - 1 for v in dups)} duplicate SVG files (same bytes), e.g. {dups[0][:2]}")

    if "scanning" not in skips:
        s = "".join(rd(p) for p in ("scanning/plugin-draft.md", "scanning/rescan.md", "scanning/calibration.md"))
        if s:
            if "--plugin generic" in s:
                W.append("scanning: mentions --plugin generic, which is not a registered plug-in")
            if "out_dpi" not in s:
                E.append("scanning: draft class sets no out_dpi (default 300 dpi downscales)")
            if re.search(r"face up", s, re.I):
                W.append("scanning: says 'face up'; scanpipe scans face down on the glass")

    md_files = (
        sorted(glob.glob(os.path.join(root, "*.md")))
        + sorted(glob.glob(os.path.join(root, "expansions", "*", "*.md")))
        + ([os.path.join(root, "art", "index.md")] if os.path.isfile(os.path.join(root, "art", "index.md")) else [])
    )
    for p in md_files:
        rel = norm_rel(p, root)
        t = read_text(p, E, label=rel)
        if t is None:
            continue
        for ph in ("not written", "no export exists", "not yet transcribed", "not yet judged", "TODO", "TBD"):
            if ph in t:
                W.append(f"{rel}: contains '{ph}' (stale?)")
        for x in sorted(set(re.findall(r"`((?:expansions|rules|cards|art|vector|scanning|audits|images)/[^`*<> ]+\.(?:md|csv|json|svg|png|jpg))`", t))):
            if not os.path.exists(os.path.join(root, x)):
                W.append(f"{rel}: points to missing {x}")

    req_by_category = [
        ("core", "README.md"),
        ("core", "components.md"),
        ("core", "glossary.md"),
        ("core", "rules-structure.md"),
        ("core", "implementation-notes.md"),
        ("core", "product-tree.md"),
        ("core", "gaps.md"),
        ("core", "conflicts.md"),
        ("core", "rulings.md"),
        ("core", "sources.csv"),
        ("core", "audits/quality-check.md"),
        ("art", "art/index.md"),
        ("art", "art/game/manifest.json"),
        ("scanning", "scanning/plugin-draft.md"),
        ("scanning", "scanning/rescan.md"),
        ("scanning", "scanning/calibration.md"),
        ("vectors", "vector/README.md"),
    ]
    for cat, p in req_by_category:
        if cat in skips:
            continue
        if not os.path.isfile(os.path.join(root, p)):
            E.append(f"pipeline: required file missing: {p}")

    if "fonts" not in skips and not (
        os.path.isfile(os.path.join(root, "fonts.md"))
        or glob.glob(os.path.join(root, "vector", "fonts", "fonts.md"))
    ):
        E.append("pipeline: fonts.md missing")
    if "cards" not in skips and not glob.glob(os.path.join(root, "cards", "*.csv")):
        E.append("pipeline: no cards/*.csv")
    if "rules" not in skips and not glob.glob(os.path.join(root, "rules", "*.md")):
        E.append("pipeline: no clean rules markdown in rules/")
    for d in sorted(glob.glob(os.path.join(root, "expansions", "*", ""))):
        if not os.path.isfile(os.path.join(d, "summary.md")):
            E.append(f"pipeline: {norm_rel(d, root)} has no summary.md")

    gl = rd("glossary.md")
    svg = {os.path.splitext(os.path.basename(f))[0] for f in glob.glob(os.path.join(root, "vector", "**", "*.svg"), recursive=True)}
    used = set()
    for f in sorted(glob.glob(os.path.join(root, "cards", "*.csv"))) + sorted(glob.glob(os.path.join(root, "rules", "*.md"))):
        txt = read_text(f, E, label=norm_rel(f, root), encoding="utf-8-sig")
        if txt is not None:
            used |= set(re.findall(r"\{([a-z0-9][a-z0-9-]*)(?::[^}]*)?\}", txt))
    used -= {"icon", "icon-name", "icon-code", "icon-codes", "code"}

    if used:
        ng = sorted(
            c for c in used
            if not re.search(rf"(?<![a-z0-9-])\{{?{re.escape(c)}\}}?(?![a-z0-9-])", gl, re.I)
        )
        nv = sorted(c for c in used if c not in svg)
        if ng:
            E.append(f"pipeline: {len(ng)} icon codes used but not in glossary.md, e.g. {ng[:5]}")
        if nv and "vectors" not in skips:
            W.append(f"pipeline: {len(nv)} icon codes with no vector file named after them, e.g. {nv[:5]}")
    print("icon codes used:", len(used))

    for x in E:
        print("ERROR", x)
    for x in W:
        print("WARNING", x)
    print("RESULT:", "FAIL" if E else "PASS", f"({len(E)} ERROR, {len(W)} WARNING)")
    return 1 if E else 0


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("usage: validate-dossier.py <dossier-dir>", file=sys.stderr)
        sys.exit(2)
    sys.exit(validate_dossier(sys.argv[1]))
