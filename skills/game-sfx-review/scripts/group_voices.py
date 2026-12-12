"""Group character voice lines ("barks") into voice sets: one set per character, its lines sorted into slots.

usage: python -I group_voices.py <inventory csv> <config json> <out voice-sets.json>

config json:
{
  "include": ["Voice/Player/", "Voice/Enemies/"],          # path prefixes that hold barks
  "side_by_prefix": {"Voice/Enemies/": "enemy"},          # optional; default side "player"
  "patterns": [                                            # tried in order on the file stem; named groups name + slot
    {"regex": "(?P<name>.+?)_(?P<slot>Play|Attack|Death)\\d*$", "slots": {"Play": "enter", "Attack": "act", "Death": "leave"}},
    {"regex": "(?P<name>.+?)_(?P<slot>Greetings|Guard)$", "slots": {"Greetings": "greet", "Guard": "defend"}}
  ],
  "slot_order": ["enter", "act", "leave", "greet", "defend"]
}
Writes {"slot_order": [...], "voice_sets": {key: {"name", "side", "slots": {slot: [{"src", "duration_s", "transcript"}]}}}}.
A name used on both sides gets the key "<name>@<side>". Mapping sets to the game's own characters is a separate,
game-specific step (see references/voices.md).
"""
import csv, json, os, re, sys

inv, cfg_path, out = sys.argv[1:4]
cfg = json.load(open(cfg_path, encoding="utf-8"))
pats = [(re.compile(p["regex"]), p["slots"]) for p in cfg["patterns"]]
sets = {}
for r in csv.DictReader(open(inv, encoding="utf-8")):
    p = r["path"]
    if not any(p.startswith(x) for x in cfg["include"]):
        continue
    side = next((s for pre, s in cfg.get("side_by_prefix", {}).items() if p.startswith(pre)), "player")
    stem = os.path.splitext(os.path.basename(p))[0]
    for rx, slots in pats:
        m = rx.match(stem)
        if m and m.group("slot") in slots:
            name, slot = m.group("name"), slots[m.group("slot")]
            break
    else:
        continue
    key = name
    if key in sets and sets[key]["side"] != side:
        key = f"{name}@{side}"
    v = sets.setdefault(key, {"name": name, "side": side, "slots": {}})
    v["slots"].setdefault(slot, []).append({"src": p, "duration_s": float(r["duration_s"]), "transcript": r.get("transcript", "")})
for v in sets.values():
    for lines in v["slots"].values():
        lines.sort(key=lambda f: f["src"])
order = cfg.get("slot_order") or sorted({s for v in sets.values() for s in v["slots"]})
json.dump({"slot_order": order, "voice_sets": sets}, open(out, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
print(len(sets), "voice sets,", sum(len(l) for v in sets.values() for l in v["slots"].values()), "lines")
