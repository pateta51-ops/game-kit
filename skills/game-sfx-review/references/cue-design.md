# Designing the cue list

## Moments to look for (adapt to the game's own turn structure)
Walk the game in its own phase order and check the code for each of these:
- **Setup and round:** game start, round start, phase or step start (a banner, at most one tick), turn hand-over.
- **Economy:** resources gained or spent, cards drawn, cards played by type (unit/ally, attachment/equipment,
  event/spell), an illegal or blocked play (the store's rejected-action path).
- **Objectives:** progress placed, a goal or stage completed (a horn or swell), failure or penalty (a dark drop), a
  doom or threat track moving (once per burst), danger thresholds, a player eliminated.
- **Opposition:** something revealed from a hidden deck, by type (enemy / location / hazard / treachery), its
  "when revealed" text resolving, an enemy engaging or targeting.
- **Conflict:** an attack declared (each side), defence or block, unblocked or undefended, damage placed, healing,
  a unit destroyed (heroes louder than minor units), hidden cards (shadow cards, traps) dealt and revealed.
- **Clean-up:** readying or refreshing (one sound for the whole sweep, never per card), the round end (usually
  merged into the next round's start).
- **End:** victory, defeat, score screen.
- **General:** undo (muted during the replay), confirm and back buttons, menu music, in-game ambience (loops, with
  their own volume), optional phase beds such as a combat bed.
- **Characters and VFX:** see voices.md and vfx.md.

Write down what has no event of its own and say how it's covered. For example, surge is a second reveal, and doomed
is a threat change during a reveal.

## Columns
`id · situation (one line) · fires at (event + file:line) · frequency · sound wanted · priority`.
- **Frequency:** rare (a few per game), round (about once a round), often (several per round), constant (dozens per
  round).
- **Sound wanted:** one-shot or loop, short or long, soft or prominent, plus the material: steel, bowstring,
  hoofbeats, horn, magic, voice, drum, choir sting, ambience, or for sci-fi phaser, klaxon, hum.
- **Priority:**
  - must: the game is harder to read without it;
  - should (a director's beat sheet only): clearly better with it, playable without;
  - nice: mood;
  - skip: too frequent or covered elsewhere (keep the row and say why).

## Taste
- **Mood beats coverage.** A quest success is a horn or a swell, a treachery a dark sting, a shadow card a short rising
  tone. A sound on every click is noise.
- **Collapse bursts.** One resource, damage or threat sound per action, however many cards it touches.
- **Hover, selection and scrolling stay silent.** Only confirm and menu controls click.
- **Loops have their own volume** and are 12–60 s with a crossfaded seam. Ambience can vary by scenario or level.
- **Merge situations that should share one sound,** and say which.

## Sequences ("chains") for the page
Pick 4–8 chains that the owner will hear back to back. They should show the game's main rhythm (a planning turn, a
quest or turn resolution) and its peaks (reveal → engage → attack → damage → death, a win, a loss). Add a voice to a
step only when that stage ran.

## Picking candidates (Stage 3)
- Read the folder, the name and the signal together:
  - **duration** separates ticks from stings from beds;
  - **active fraction** finds sustained sounds and ambience;
  - **onsets** count hits;
  - **centroid** gives brightness;
  - **flatness** tells noisy sweeps and impacts from tonal stings.
- Prefer files named for the moment (`quest_complete`, `card_block`), then generic ones that fit the material.
- Long music cuts make good win and lose stingers: take the first 5–14 s and fade out.
- Same duration and loudness doesn't mean the same file. Compare hashes before calling two files duplicates.
- 2–4 candidates per cue. Give each a one-line reason that says why, for example "named for this moment" or "the
  loudest weapon hit".

## Format
| Target | Format |
|---|---|
| Browser game that includes iOS Safari | MP3 (one format everywhere); loops played via Web Audio |
| Desktop browsers only | OGG Vorbis or Opus, or MP3 |
| Native engine | what the engine imports (WAV or OGG for Unity and Godot) |

Use one loudness for every clip (−18 LUFS integrated, −1 dBFS peak). Very short ticks land 1–4 LU low after
limiting; say so. Set per-cue levels in the game's map, not in the files.
