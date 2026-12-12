# File formats

Each stage writes files that the next stage reads. Paths are suggestions; keep the copyrighted ones (clips, sprites,
fx assets, review folder) git-ignored.

## Contents
- [cues.json](#cuesjson): the cue list (Stage 1)
- [picks.json](#picksjson): candidates to cut (Stage 3)
- [candidates.json](#candidatesjson): what `cut_candidates.py` produced
- [voice-sets.json / voices.json / voice-rows.json](#voices): character voices (Stage 3b)
- [fx-map.json / fx-assets.json / other-project.json](#effects): visual effects (Stage 3c)
- [meta.json](#metajson): the review page's texts
- [The exported selection](#the-exported-selection): what the owner sends back

## cues.json
```json
{
  "game": "My Game",
  "notes_md": "Markdown preamble: where cues fire, the audio system today, how tests stay silent.",
  "phases": ["Setup and round", "Planning", "Combat", "End of game", "General and UI"],
  "cues": [
    {"id": "CUE-01", "phase": "Planning", "situation": "A card is drawn into a hand",
     "fires": "`drawn` {seat, cards}, contract.ts:420", "freq": "round",
     "wanted": "one-shot, very short, soft: card slide", "priority": "must"},
    {"id": "CUE-02", "phase": "General and UI", "situation": "Each card exhausting",
     "fires": "`exhausted`", "freq": "constant", "wanted": "a sound on each would be noise", "priority": "skip"}
  ],
  "voice_cues": [
    {"id": "VOICE-01", "situation": "A character enters play", "fires": "`enteredPlay`", "line": "enter", "priority": "must"}
  ],
  "voice_rules_md": "Voice rules: one line per burst, 3 s cooldown, ...",
  "chains": [
    {"name": "Enemy attack to a fallen hero", "cues": ["CUE-12", "CUE-30", "CUE-33", "CUE-34"],
     "voices": {"CUE-30": ["N:Hill Troll", "act"], "CUE-34": ["N:Aragorn", "leave"]}}
  ]
}
```
`priority` is `must`, `nice` or `skip`. Skips stay in the markdown with their reason but are left off the page.
`chains[].voices` maps a cue to `[voice row id, slot]`, played 150 ms after the cue's sound.

## picks.json
```json
{"picks": [
  {"cue": "CUE-01", "src": "UI/card_slide.ogg", "why": "named card slide, 0.7 s", "max": 1},
  {"cue": "CUE-48", "src": "Ambience/forest01.ogg", "why": "60 s forest bed", "loop": 45, "start": 5}
]}
```
Use `max` for a one-shot: the clip is cut from its first sound onward to at most that length. Use `loop` for a
seamless loop of that length. `start` is optional and overrides the auto start.

## candidates.json
Written by `cut_candidates.py` next to the clips: `{"target_lufs", "format", "clips": [{"file", "cue", "source",
"why", "segment_s": [start, end], "source_duration_s", "loop", "steps": [...], "duration_s", "lufs", "peak_dbfs",
"bytes"}]}`. Clip files are named `<cue>-<n>.mp3`.

## Voices
- **group config** (input of `group_voices.py`): see that script's docstring. You give it the include prefixes, the
  side by prefix, regex patterns with named groups `name` and `slot` plus a slot map, and the slot order.
- **voice-sets.json** (output of `group_voices.py`, input of `cut_voices.py`):
  `{"slot_order": [...], "voice_sets": {key: {"name", "side", "slots": {slot: [{"src", "duration_s", "transcript"}]}}}}`.
- **voices.json** (output of `cut_voices.py`, next to the sprites):
  `{"processing", "sets": {key: {"file", "name", "side", "clips": [{"slot", "source", "start", "end", "transcript", "lufs"}]}}}`.
- **voice-rows.json** (written by Claude for the game, input of `assemble_review.py`):
```json
{
  "groups": [{"id": "Hero", "label": "Heroes with their own voice"}, {"id": "Shared: enemies", "label": "Shared voices for other enemies, by trait"}],
  "sides": [{"id": "player", "label": "Heroes and allies"}, {"id": "enemy", "label": "Enemies"}],
  "slot_labels": {"enter": "Enters", "act": "Attacks", "leave": "Dies", "greet": "Greeting", "defend": "Guard"},
  "coverage_text": "Heroes 35 own voice + 44 shared, 4 silent; ...",
  "search_placeholder": "Find a hero, ally, enemy or trait",
  "rows": [
    {"id": "N:Aragorn", "group": "Hero", "title": "Aragorn", "sub": "Leadership / Lore · unique · 12 printings",
     "check": false, "sets": ["Aragorn"]},
    {"id": "T-orc", "group": "Shared: enemies", "title": "Orcs", "sub": "Used for 89 titles with the trait Orc. For example: ...",
     "check": false, "sets": ["OrcGrunt", "OrcCaptain"]}
  ]
}
```
`check: true` marks a row matched by hand (an alias), so the owner confirms it by ear. The assembler drops sets whose
sprite is byte-identical to one already in the row.

## Effects
- **effects.json** (written by `extract_unity_vfx.py`): `{"effects": [{"name", "particles": [{"node", "duration",
  "loop", "lifetime", "speed", "size", "colour", "max", "rate", "bursts", "shape", "sheet", "texture"}],
  "animations", "sprites", "textures"}], "textures": {name: path}}`.
- **fx-map.json** (written by Claude):
```json
{"texture_dir": "C:\\...\\vfx\\textures",
 "effects": [{"id": "FX-01", "moment": "Phase banner", "cue": "CUE-03", "events": ["phaseBegan"],
              "source_effects": ["Effect_OverlayPlanningPhase"], "textures": ["singleplay_rune", "light_green"],
              "recipe": "One paragraph: layers, motion, timing, technique (CSS / steps() / canvas).", "priority": "must"}]}
```
  A texture name may omit a `.sprite` suffix.
- **fx-assets.json** (written by `fx_review_assets.py`): `{cell, cols, items[name, bundle, w, h, atlas, x, y],
  flips[name, cols, rows, w, h, label], videos[name, file, caption]}`.
- **other-project.json** (optional): `{"name": "Other Game", "note": "Picked by eye ...", "uses": [{"use", "why",
  "textures": [...], "effects": [...], "videos": [...]}], "avoid": "what is too themed to carry over"}`.

## meta.json
```json
{"title": "Sound Cue Review", "game": "My Game", "storage_key": "mygame-sfx-review-v1",
 "export_file": "sound-selection.json",
 "intro_cues": "Each cue is a moment in a game of <i>My Game</i>. Candidates were picked by analysis of <i>Library</i>, not by ear. Every clip is levelled to {target_lufs} LUFS, so quiet clicks play as loud as horns: set the level you want with the volume slider. Your choices are saved as you go.",
 "intro_voices": "...", "intro_effects": "..."}
```
The intros are HTML. `{target_lufs}` is filled in. Use a new `storage_key` per game, so two review pages never share
saved progress.

## The exported selection
```json
{"file": "sound-selection.json", "game": "...", "exported": "ISO time", "target_lufs": -18,
 "decisions": [{"cue", "candidate", "source", "decision": "keep|maybe|reject|undecided", "note", "volume": 0.6}],
 "cues": [{"cue", "find_more": true, "note"}],
 "voices": {"frequency": {"player": "always|half|named|never", "enemy": "..."}, "voice_volume": 1,
            "characters": [{"id", "kind", "title", "voice_sets", "decision", "note", "volume", "dropped_lines": [{"set", "slot", "source"}]}]},
 "effects": [{"id", "moment", "source_effects", "decision", "note"}],
 "other_project": {"project", "wanted": [{"use", "textures", "effects", "videos"}]}}
```
The page also saves its state to the artifact's `db` collection `review`, document `selection` (field `state`, a JSON
string), so Claude can read progress with ArtifactData even before an export.

## Generated candidates
`generated_candidates.py` turns an audiogen `manifest.json` into the same `candidates.json`, with `"generated": true`
and four more fields per clip: `prompt` (the exact text sent), `backend`, `model` and `variation` (the take number).
`source` is `generated/<backend>/<cue>-<take>`. The page prints the prompt under each such clip. `cues.json` may use the
priority `should` between `must` and `nice` (the director's beat sheet does).
