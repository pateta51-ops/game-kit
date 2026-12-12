# Brief template: `docs/experience/BRIEF.md`

At most 400 lines. Keep the section numbers: the build plan and the batch prompts cite them ("BRIEF §3"). Tables over prose. No history: decisions that changed are in `directions.md`. Sections 7 and 9 are filled before 1.0 as lists and priorities; the specs, cue sheet and script they point to are written in the passes after 1.0 and live in `motion/`, `audio/` and `voice/`.

```markdown
# <Game> — Experience brief  v<n>, <date>
Director: <session name>. Gates: wireframes accepted <date> (review page items …); theme kit accepted <date> (…).
Releases: 1.0 no animation or sound; 1.1 motion; 1.2 sound and music; 1.3 voice (<wanted / not wanted>).

## 1. The world
Fantasy (one sentence). Mood: <3 words>, never <3 words>. Materials and how they move. Light.
What people read and write on / what marks a decision / what they count with.
What it sounds like: objects, instruments, voices.
World words: | World word | Plain meaning | Where used |

## 2. Identity
Fonts: | Role (title, heading, body, numbers, card text) | Font | File or stand-in | Licence |
Logo: file, where it appears, clear space.
Palette: | Token | Hex | Role | Sampled from |
Interaction colours: can act / acting / target, each shown against the palette.
Ornament: corners, dividers, borders, icon style (files).
Forbidden looks: <the generic tells that apply, and anything the owner rejected>.

## 3. The theme kit
| K-n | UI role | Object of the world | Material and frame technique | States | Arrives / leaves (1.1) | Sound family (1.2) |
Token file names. Kit sheet: kit/<file>.png.

## 4. Layout
| Screen | Wireframe (4K) | Wireframe (phone) | Layout file | Accepted |
Zone inventory: | Zone | Screen | Holds at most | Smallest size (4K, phone) |
The main loop strip: wireframes/<file>.
Shared parts (from game-kit; flow fixed, skin ours): | Screen or layer | Component | Where it sits | Skin: variables and frame |

## 5. Experience map
| Step (rules-structure §) | At the table | Kind | Digital treatment | XP | Beats |
Peak moments, ranked. Worst chores, ranked.

## 6. Experience features
| XP-nn | Name | Serves (map row) | What the player sees | Needs from the engine | Size | Owner: keep/drop | Release |

## 7. Beat sheet
| B-nn | What happens | Trigger (event, or detector over events) | How often | Motion | Sound | Voice | Owner: keep/drop |
Each channel cell: must / should / nice / none. For each must, one line on what the player would miss without it.
After the passes: the spec file (motion/B-nn.json) with its mark, kit or new, the cues and the lines for each beat.

## 8. Wording
Menu and system text in the world's voice with the plain meaning. What is never reworded: rules text, prompts, card text.

## 9. Sound, music and voice
Sound families: | Family | Object and material | Used by (K-n, kinds of beat) |
Music state map: | State | When (a rule over what the player can see) | Feel | Tempo and instruments | Enters / leaves |
Voice: wanted or not; the speakers (people of the world), and the kinds of line they get.
After the passes: audio/cue-sheet.md, audio/music.md, voice/script.md.

## 10. Checklist for the reviewer of a built screen
- Matches its wireframe: every zone present, in place, at or above its smallest size.
- Uses only theme-kit components and tokens; `theme:check` passes. A shared part (game-kit) is skinned through its variables, never rebuilt.
- Swap, squint and strip tests (state each in one line).
- Printed words as printed; no rule ids; no thumbnails; question above the board.
- 1.0: no animation and no sound; every beat of section 7 is emitted by name with nothing listening.
- From 1.1: every effect matches its spec, can be skipped, obeys the speed setting, and blocks no tap on a frequent beat. From 1.2: every sound is the owner's pick; tests and simulations stay silent.
- <game-specific points>

## 11. Open items
Review-page item numbers and what each holds up.
```
