"""Render cues.json (the single source of the cue list) to a readable cue-inventory.md.

usage: python -I render_cues_md.py <cues.json> <out .md>
cues.json format: references/formats.md.
"""
import json, sys
from collections import Counter

src, out = sys.argv[1:3]
d = json.load(open(src, encoding="utf-8"))
L = [f"# Sound cue inventory: {d.get('game', '')}".rstrip(": "), ""]
if d.get("notes_md"):
    L += [d["notes_md"].strip(), ""]
L += ["| Cue | Situation | Fires at | Frequency | Sound wanted | Priority |", "|---|---|---|---|---|---|"]
phases = d.get("phases") or list(dict.fromkeys(c["phase"] for c in d["cues"]))
for ph in phases:
    L.append(f"| **{ph}** ||||||")
    for c in [c for c in d["cues"] if c["phase"] == ph]:
        L.append(f"| {c['id']} | {c['situation']} | {c['fires']} | {c['freq']} | {c['wanted']} | {c['priority']} |")
if d.get("voice_cues"):
    L += ["", "## Character voices", "", "| Cue | Situation | Fires at | Line used | Priority |", "|---|---|---|---|---|"]
    for c in d["voice_cues"]:
        L.append(f"| {c['id']} | {c['situation']} | {c['fires']} | {c['line']} | {c['priority']} |")
if d.get("voice_rules_md"):
    L += ["", d["voice_rules_md"].strip()]
n = Counter(c["priority"] for c in d["cues"])
v = Counter(c["priority"] for c in d.get("voice_cues", []))
L += ["", "## Counts",
      f"- Must have: {n['must']} sound cues" + (f" and {v['must']} voice cues" if v else ""),
      *([f"- Should: {n['should']} sound cues"] if n['should'] else []),
      f"- Nice: {n['nice']} sound cues" + (f" and {v['nice']} voice cues" if v else ""),
      f"- Skip: {n['skip']} (kept in the table with the reason)"]
if d.get("chains"):
    L += ["", "## Sequences for the review page", ""] + [f"- {c['name']}: {' → '.join(c['cues'])}" for c in d["chains"]]
open(out, "w", encoding="utf-8").write("\n".join(L) + "\n")
print(f"{len(d['cues'])} cues ({n['must']} must, {n['should']} should, {n['nice']} nice, {n['skip']} skip) -> {out}")
