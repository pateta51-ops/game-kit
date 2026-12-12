---
name: "game-vfx-review"
description: "Plan and review a game's visual effects and animations in two stages: first as storyboard clips made by script from motion specs (labelled boxes moving over the accepted wireframe, with a timeline and the spec in plain words: what moves, from where, to where, when), then, only for the storyboards the owner accepted, as the finished effect on the real table. Puts each round on the review page and hands the accepted specs to the build as data. Use for 'plan the VFX', 'animation mocks', 'storyboard the effects', 'motion pass', 'review the animations', or when the experience director starts the 1.1 release. Game-agnostic. Not for sound (game-sfx-review) or for layouts (mock-review with the director's wireframes)."
---

# Game VFX review

An effect is judged twice. First as a **storyboard**: a schematic clip that shows only intent, made by a script from a written spec, so a round costs almost nothing and nobody draws anything. Then, for accepted storyboards only, as the **finished effect** in the game. The owner (9 Nov 2026): animation mocks may be simple, motion on a plain stage is enough to judge. And (14 Nov 2026): a mock must say "what the origin and destination are, when things happen".

Scripts are in `scripts/`. "This skill's folder" is the base directory printed when the skill loaded.

## Ground rules

- **Nothing moves before 1.1.** The owner's releases: 1.0 has no animation and no sound; 1.1 adds visual effects; 1.2 sound and music; 1.3 voice. Do not add motion to a 1.0 build.
- **The spec is the source.** A storyboard that looks wrong is fixed by changing the spec, never the clip. The finished effect is built from the same file, and the game plays that file as data.
- **Effects listen, they never decide.** They are triggered by the engine's events through the UI layer and never touch the engine, the rules or the order of play. With every effect removed, the game plays the same.
- **Frequent means small.** A beat that fires constantly gets 400 ms at most; one that fires often or each round, 900 ms; a rare one, 2.5 s. A frequent beat never blocks the next tap.
- **Everything can be skipped** by a tap, and scales with the speed setting (Normal, Fast, Instant). Tests, simulations and undo replays run on Instant.
- **Reuse first.** A game with `kit/` plays these specs with the kit's `motion-frame` and draws them with `effect-library` verbs; write for those (their READMEs list the verbs; follow each README's "Rules for agents" section). A game without `kit/` uses the motion layer its plan's reuse map names. No 3D (owner, 8 Nov 2026).
- **Nothing of the game's own is built into the game until the owner has accepted its storyboard.** A beat whose every step plays a motion or effect the kit already holds is already vetted (owner, 18 Nov 2026): no storyboard for him, no review-page item, no acceptance; its spec goes straight to the build. Stages 2 to 4 are for the other beats, the new ones.

## Stage 0: what you need

1. **The beats.** With an experience director (`<slug>-director`), take the kept beats whose Motion cell is must or should from `docs/experience/BRIEF.md` section 7, and its motion specs in `docs/experience/motion/`. Without one, read the code: the engine's event types and where the UI consumes them; list the beats yourself (what happens, trigger, how often), rank them must, should or nice, and write the specs.
2. **The stage.** Each accepted wireframe has a layout file, `docs/experience/wireframes/<screen>.layout.json`: `{"w": 3840, "h": 2160, "zones": {"market.3": [x, y, w, h], "discard": {"r": [x, y, w, h], "title": "Discard pile"}}}`. The kit's `layout-editor` writes `{"screens": {"desktop": {...that shape...}, "phone": {...}}}`; a spec picks its screen with `"screen"` (default `desktop`), and a zone's `label` is its title. With no wireframes, measure the built screen once with a script (the bounding boxes of the zones) and write the same file.
3. **A project folder with the `playwright` package** (any of the owner's game repositories) and `ffmpeg` on the path.

## Stage 1: write the specs

One JSON file per beat, in the format of `references/spec-format.md`. A good spec reads like a sentence: who is on stage, where each starts, what each does and when, where each ends, which sounds will land on which moment, and what the player now knows. Every step has a `note` in plain words; the notes become the captions.

Order the work by how often a beat fires: the ten most frequent beats are what the game feels like.

## Stage 2: storyboards, by script

From a project folder:

```bash
node "{{SKILLS_ROOT}}/game-vfx-review/scripts/record.mjs" docs/experience/motion docs/experience/wireframes docs/experience/motion/storyboards 12 --kit-dir kit
```

Per spec it writes `<id>.mp4` (about 60 KB), `<id>-strip.png` (five frames side by side), and `<id>.md` (plain-words spec + derived `kit`/`own` status). Missing or duplicate spec `id`s fail fast before rendering; per-spec render errors report the failing spec id and continue the rest of the batch. Valid verbs are loaded from the game's **locked** `kit/` copy (`--kit-dir kit`) plus the 12 basic storyboard verbs. Exit 3 means some spec has warnings or failed.

Check your own work once: one look at each film strip, or a `game-reviewer` for a large set. Does it show where things start, where they end and in what order? In a game with `kit/`, validate against the game's **locked** `kit/` (`node kit/kit.mjs effects` + `motion-frame` `validateSpecs`): an unknown verb, actor, or zone is fixed in the spec or logged in `kit-steward-requests` before the owner sees the clip. See `{{SKILLS_MASTERS}}/OWNER_RULES.md` for standing rules.

## Stage 3: the review page

Use the mock-review skill (through a subagent). One item per new beat: the clip, the strip and the words from `<id>.md`; verdict keep, change or drop, and a note. Musts first, then by how often the beat fires. The intro says these are sketches of intent: boxes, not art.

Apply his changes to the specs, record again, and republish only the changed beats. Iterate here: a round is free.

## Stage 4: the finished effects

For accepted storyboards only.

1. The build binds the specs to the kit's `motion-frame` and `effect-library` (a game without `kit/`: ports or extends the motion layer the reuse map names), so that it plays the spec files: actors bound to real elements, zones to real positions. This is a build batch (the planner writes it; the architect runs it), never done in the review session.
2. A preview flag (for example `?fx=preview`) lists the beats and plays each on the real table without playing a game. The run-game skill records each as a short clip.
3. Second round on the review page: the finished clip beside its storyboard. He judges feel now: weight, speed, how the kit's materials move. Changes go back into the spec (timing, easing) or to the build (dressing).
4. Images for dressing (glows, dust, sparks) may come from an effects library the owner has (Stage 3c of the game-sfx-review skill extracts them). The spec still comes first.

## Stage 5: hand over

- The accepted specs are committed as data (for example `content/motion/`), each with its beat id.
- A `docs/experience/motion/inventory.md` lists every beat: kit or new, and accepted storyboard (new beats only), finished, in the game, or dropped.
- The sound pass (1.2) reads the `sound` marks of the specs as its timeline.

## Report

In chat, one line per round: how many beats are on the page, how many were accepted, changed or dropped, and that nothing is in the game yet (or what now is).

## Never prettify code
The owner does not read the code. Never spend tokens making code look nice. (Owner, 13 Nov 2026.)
