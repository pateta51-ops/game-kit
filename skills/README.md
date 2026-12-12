# skills

The owner's persona skills for a board-game build: the instructions and helper scripts each kind of agent session works from. They sit beside the kit so that the kit and the skills that tell sessions how to use it can be read, reviewed and shared together. They are not kit components: `kit.mjs pull` copies nothing from here into a game, and `npm run check` lints these files but does not run their tests.

| Folder | Session it sets up |
|---|---|
| `board-game-dossier` | researches a game and assembles its cited dossier |
| `game-rules-arbiter` | decides every rules question from the dossier's sources |
| `kit-librarian` | tells a planner, mechanic by mechanic, what the kit already holds |
| `board-game-build-plan` | the planner: turns dossier, rulings and the director's brief into the build plan |
| `game-experience-director` | art, UX, motion and sound direction |
| `game-build-architect` | runs the plan's batches through workers (`agents/` holds the worker definitions) |
| `game-kit-steward` | the steward of this repository: takes gaps, lands and tags |
| `game-vfx-review` | plans and reviews visual effects as storyboard clips |
| `game-sfx-review` | sound, music and voices, chosen by ear on a review page |

## These are copies

The masters live in the owner's skills folder, outside this repository, together with what these files refer to but this folder does not hold: the owner's standing rules (`OWNER_RULES.md`), the holds file (`HOLDS.json`), the build script and adapters that fill the `{{...}}` tokens for each harness, and the hooks. Change a skill in the masters first, then bring the change here.

The copies differ from the masters only where this repository requires it: every path into the owner's own folders is replaced, because this repository is public (`npm run personal`), and a handful of script lines are written the way this repository's lint asks.

- In the Markdown files the masters folder is the token `{{SKILLS_MASTERS}}`. Add it to each adapter's token list, next to `{{SKILLS_ROOT}}`, before building from these copies; until then a built skill names `{{SKILLS_MASTERS}}/OWNER_RULES.md` and a session cannot open it.
- The scripts read the masters folder from the environment variable `SKILLS_MASTERS` (or the holds file from `HOLDS_JSON`). With neither set, `game-kit-steward/scripts/steward.sh` and `game-build-architect/scripts/resume.mjs` print a `WARNING` line and show no holds, and `tag.sh` and `land-kit.sh` refuse, because they cannot check for a hold.
- Two tests read a real game's rulings when `SETI_REPO` names its checkout, and are skipped without it.

`C:/projects/game-kit` stays as the default kit checkout, as elsewhere in this repository.

## Tests

Each skill keeps its tests in its `scripts/` folder. `test_*.mjs` run with `node --test <file>`. The Python files come in three kinds: `test_kit_checks.py` and `test_sharedrules.py` are scripts (`python -B <file>`), `test_validate_dossier.py` and `test_sfx_review.py` hold plain test functions (`python -B -m pytest <file>`), and the rest are unittest modules (`python -B -m unittest <module>`). They are run by hand or by the session that changes a skill, not by this repository's check.
