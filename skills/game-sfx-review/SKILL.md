---
name: game-sfx-review
description: "Sound effects, music and character voices for a digital game, chosen by ear on a private local/Tailscale listening page. Two sources: an existing asset library (audio extracted from another game, a sound pack, a Unity or Unreal dump), from which it finds, cuts and shortlists candidates; or generation from written prompts (a cue sheet, usually the experience director's) via the game's locked kit/audio-gen pipeline, each clip shown with its exact prompt. Decisions key on content_hash (sha256) with local autosave and JSON export, then wires in only hash-verified kept clips. Also shortlists visual effects from a library. Use it for SFX, sounds, audio cues, ambience, background music, voice barks or voice-over, or when sound-selection.json comes back. Game-agnostic."
---

# Game SFX review

Claude cannot hear. So the job splits cleanly:
- **Claude:** analysis, cutting and shortlisting.
- **The owner:** listening and choosing, on a review page Claude builds.
- **Claude again:** wiring in only what the owner kept.

The same loop works for character voices and visual effects. Each stage below produces files that the next stage
reads, and every format is in `references/formats.md`.

Scripts are in `scripts/` and the page template in `assets/review_template.html`. Run the Python scripts with `python -I`.
The exceptions are the UnityPy ones, because UnityPy is usually a per-user install that `-I` hides.

## Ground rules (why they matter)
- **The library is someone else's copyrighted material, for the owner's personal use.**
  - Never commit it, publish it or copy it anywhere except the processed clips the owner asked for.
  - Add the clip, review and asset folders to `.gitignore` before the first file lands there, and check
    `git status -uall` afterwards.
  - The review artifact is private and is deleted once the owner confirms the integration (ask first).
- **Never modify source files.** Every step reads the library and writes elsewhere.
- **In library mode, no invented, synthesised or downloaded sounds or images.** Use only the library. A cue with no plausible
  candidate is reported as such, not forced.
- **Say plainly that matches are by analysis and generated clips by prompt, not by ear,** in the docs, on the page and in the report. That honesty
  is why the page exists.
- **Nothing gets wired into the game until the owner has chosen.**
- **Follow the repository's own rules:** CLAUDE.md or AGENTS.md, branch naming, PR flow, the check command, and
  rules about binaries.

## Two sources

- **A library** the owner has (Stages 2 and 3): you find, cut and shortlist. Nothing is invented.
- **Generation from prompts** (Stage G): every sound, music loop, or voice line is made from a written prompt on the owner's own GPU with free local models through the game's locked `kit/audio-gen` (a game without it pulls `game-kit` first). Paid services (such as ElevenLabs) are NEVER used unless explicitly named and approved by the owner (`{{SKILLS_MASTERS}}/OWNER_RULES.md`).

Both end on the same listening page and the same integration. A game may mix them: the page says, per clip, where it came from.

**Releases (owner, 14 Nov 2026):** a game's 1.0 has no sound and its 1.1 adds only visual effects. Sound effects and music are the 1.2 release; AI voice-over is 1.3 and optional. Prepare and review whenever asked, but wire nothing into a build before its release.

## Stage 0: find the game and the library
1. Locate the game's repository and the library folder. If the game's code does not exist yet, or is not where you
   expected (for example the repo holds only a rules dossier), stop and ask before inventing trigger points. It may
   live on another branch, in another repo or in another session.
2. Read the repo's working rules, propose a branch, and note the stack: framework, target browsers and devices,
   whether an audio system already exists, how tests and simulations run, and how undo works.

## Stage 1: cue inventory (what deserves a sound)
With an experience director, its beat sheet and cue sheet (`docs/experience/BRIEF.md` section 7, `docs/experience/audio/cue-sheet.md`) are the inventory: turn them into `cues.json` and do not derive another list. Otherwise:

Read the **code**, not the docs: the engine's event types, the store or dispatcher where events surface, rejected
actions, UI controls, phases and loops. Write `cues.json` (format: `references/formats.md`) in the game's own turn
order, then render it with `scripts/render_cues_md.py` to `docs/audio/cue-inventory.md`. Each cue has:
- an id;
- the situation in one line;
- where it fires (event name plus file and line);
- how often it fires (rare / round / often / constant; from a director's beat sheet, `each round` becomes `round` and `once` becomes `rare`);
- the sound character wanted;
- a priority (must / should / nice / skip; `should` only when the list comes from a director's beat sheet).

`references/cue-design.md` has the checklist of moments to cover, the taste rules, the merges, and how to pick
sequences that the owner will hear back to back. Also record the audio system that exists, or that none does.

## Stage 2: library inventory
1. Check the formats first. Game containers (FSB, Wwise .wem/.bnk, .pck, Unity bundles) need ffmpeg, vgmstream,
   UnityPy or the game's own exporter. List anything that still won't decode; never guess its content.
2. Run `scripts/inventory.py <library> <out.csv>`. It records duration, channels, rate, peak, LUFS, signal features
   and a category guess. Tune `FOLDER_RULES` / `NAME_RULES` to the library first.
3. Run `scripts/transcribe.py` (faster-whisper) on the voice lines if the library has any.
4. Merge in any existing catalog, such as names matched to the game's cards or characters. Write the CSV to
   `docs/audio/library-inventory.csv`, plus a summary of counts by category and duration band.
5. Install the missing tools you can, and report the ones you can't.

## Stage 3: match and cut candidates
Pick 2–4 candidates per must-have and nice cue into `picks.json`, each with a one-line reason. Read the names, the
folders and the signal features, and look for byte-identical duplicates (compare hashes; equal duration is not
enough). Then run `scripts/cut_candidates.py`. It:
- trims silence and cuts to a maximum length, with fades;
- turns loops into seamless crossfades;
- normalises to one loudness (−18 LUFS, with a −1 dBFS limiter);
- encodes MP3 and writes `candidates.json` with every step recorded.

Pick one format that plays everywhere the game runs. MP3 is the safe default for browser games that include iOS
Safari. Play loops through Web Audio, so encoder padding can't add a gap.

## Stage 3b (optional): character voices
Do this when the library has per-character lines and the game has characters, units or cards that act. Group the
lines with `scripts/group_voices.py` (a regex config). Then map each set to the game's own characters: a named match
first, then a shared voice by trait or faction, otherwise none. Write `voice-rows.json` and cut one sprite per set with
`scripts/cut_voices.py`. See `references/voices.md` for mapping, aliases, coverage and the speaking rules (one line
per burst, a cooldown, frequency settings).

## Stage 3c (optional): visual effects
Do this when the source game ships effects. Extract the images and recipes: for Unity, use
`scripts/extract_unity_vfx.py`; `references/vfx.md` covers other engines. **Look at contact sheets yourself** before
mapping anything. Then write `fx-map.json`: game moment → source effect → images → browser recipe → priority. Build the
page assets with `scripts/fx_review_assets.py`. Particle systems and shaders don't port, but images, timing and the
list of moments do.

If the owner has another game in mind, note which effects fit its theme in `other-project.json`, and also as a
markdown note next to the extracted files. Never edit that other repo uninvited.

## Stage G: generate from a cue sheet

Generation runs only through the game's `kit/audio-gen` (game-kit). Read `kit/audio-gen/README.md`, its "Rules for agents" section first, and follow every must (YuE2 music only works with the recipe written there). A game without `kit/` pulls game-kit first; there is no other copy (owner, 20 Nov 2026). Run its commands from that folder (`tools.py specs` turns the cue sheet into the specs, `audiogen.py check` and `generate`, `tools.py voice` for step 7, `tools.py listen` for the page data). A missing feature is a kit gap: tell the kit steward.

1. **The cue sheet is the input.** With a director it is `docs/experience/audio/cue-sheet.md` and `music.md`: one row per cue with the beats it serves, object/material, attack/body/tail, length, loudness tier, variations, what to leave out, and the exact prompt. Without a director, write that sheet from Stage 1 first. Never generate from a one-word prompt; layered prompts yield far better results on local GPU models.
2. **Write the two JSON files** audiogen needs: the config (categories with their loudness: frequent sounds quiet, rare ones louder, music under both; the backends that are set up on this PC) and the cue specs (`name` = the cue id, `prompt`, `category`, `length`, `variations`, and for music `mode: "loop"`, `tempo`, `bars`, `key`, and `group` for layers of one piece).
3. **Sketch round first.** One take per cue, and for each music state a 20-second sketch (`length: 20`, not a loop). Run audiogen in WSL, where ffmpeg and the GPU backends are set up: `python3 kit/audio-gen/audiogen.py check ...` then `generate ...` (the skill's own scripts run with `python -I` as before). A backend that is not set up is skipped with a message: report it, never fake it. Announce a run on the owner's GPU before it starts.
4. **To the page:** `python -I scripts/generated_candidates.py --manifest <manifest.json> --out <clips dir>`, then Stage 4. Every clip shows its exact prompt, backend and take number, so the owner can steer the next prompt.
5. **Finished round,** only for the cues he kept or redirected: three takes per cue, the full music loops (whole bars, one key and tempo family across states, layers as `group` stems), then a second page. Listen-by-owner again.
6. **Music follows the game's state.** The director's state map says which state plays when; the game gets one small state machine that reads it, crossfades on the bar or adds layers, holds a state at least 20 seconds and ducks under loud sounds and voice.
7. **Voice lines (1.3)** follow the same two rounds: the script first, read by a free local voice at its place on the timeline; the final voice only for accepted lines. Use the kit's voice pipeline (`audio-gen` `tools.py voice`, and the `voice` component in the game); a game without `kit/` ports the one its plan's reuse map names. Never write a new one.
8. **Keys** are read from the environment or the repository's git-ignored `.env.local`; never print one, never commit one.

Say plainly on the page and in the report that generated clips were made from the prompts shown and that nobody has heard them yet.

## Stage 4: the review page
1. Write `meta.json`: `title`, `game`, `round` (integer >= 1, scopes browser storage per round), `storage_key`, and intros stating that matches are by analysis/prompt.
2. Run `python -B "{{SKILLS_ROOT}}/game-sfx-review/scripts/assemble_review.py" --meta ... --cues ... --candidates ... [--voice-rows ... --voices ...] [--fx-map ... --fx-assets ...] --out docs/audio/review`. It hashes every candidate (`content_hash`), preserves unchanged decisions across renames/reorders, flags legacy unhashed entries as `"earlier choice, confirm"`, warns loudly on dropped cues/orphans/empty voice rows, and cuts `publish-files.json` by BOTH count (<=250) and size (<=60 MiB) with `index.html` in batch 1.
3. **Serve locally / over Tailscale (preferred):** start the local review server (autosaves straight to disk JSON, no upload limits), open in browser, check console and counts.
4. **If publishing externally:** obey real host limits (<=256 files including `index.html`, <=32 MiB/file, <=64 MiB/call); send `publish-files.json` batches in order. Past those limits, serve locally/Tailscale instead.

The page offers:
- cues grouped by phase, in priority order;
- per clip: play, a keep/maybe/reject decision, a note and a volume, plus "none of these, find more";
- for a generated clip: its exact prompt, backend and take number;
- an A-then-B compare and cue sequences that can layer voices;
- running counts and saved progress;
- **Export selection**, with a copy-text fallback;
- a voices tab and an effects tab when their data is present.

## Report after Stage 4
In chat, give:
- cues by priority and the number of candidates;
- cues with no candidate;
- library files that didn't decode;
- tools you couldn't install;
- the voice coverage and effect counts, if those stages ran;
- the page link, or the disk path;
- how to send the selection back: attach the exported JSON, or paste the text.

Say that nothing has been wired in yet.

## Stage 5: when the selection comes back
Follow `references/integration.md`:
- copy the kept clips into the game's asset folder (outside git if the repo bans binaries);
- write one cue-to-sound map as data;
- add one player that hooks the event consumer, with master volume, mute, an ambience volume and voice settings;
- keep tests, simulations, headless browsers and undo replays silent;
- run a second review round for the "find more" cues;
- then branch, PR and run the checks;
- run the game, and report which cues you verified by running and which only by reading.

Delete the artifact only after the owner confirms the integration.

## Gotchas
Read `references/gotchas.md` before Stage 2: Windows path limits, `python -I` and user-site packages, PyAV mismatches,
MSYS paths inside arguments, heredoc backslashes, artifact limits, browser caching, charset, MP3 loops, and Whisper
inventing words for grunts.

## Never prettify code
The owner does not read the code. Never spend tokens making code look nice: no reformatting, tidy-up refactors, renaming for style, decorative comments, docstrings, alignment or lint-style clean-ups, in new code or existing code. Write the shortest code that works and is correct; change only what the task needs. (Owner, 13 Nov 2026.)
