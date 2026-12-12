# Character voices

Many games ship per-character lines ("barks") for entering play, attacking and dying, sometimes with reaction
emotes such as greeting, guard, travel, caution and thanks. When the target game has characters, units or cards that
act, those lines add a layer on top of the sound cues.

## 1. Group the lines
Write a config for `scripts/group_voices.py`:
- the path prefixes that hold barks;
- which prefix is the enemy side;
- regex patterns on the file stem with named groups `name` and `slot`, plus the map from raw slot words to slots
  (Play → enter, Attack → act, Death → leave, Greetings → greet, Guard → defend…).

Check the output counts against the folder. Files that no pattern matches are dropped silently, so list a few
unmatched stems and widen the patterns if any were meant to count.

## 2. Map sets to the game's characters
Build this mapping per game. Write a small script for it, and keep the alias and trait tables in it as data. Each of
the game's characters (cards, units) gets, in order:
1. **Named:** its own character's set. Sources:
   - an existing catalog of name matches;
   - normalised names (strip accents, spaces and punctuation);
   - an alias table you write by hand for near misses ("Berevor" → "Beravor", "Mithrandir" → "Gandalf").
   Mark alias rows `check: true` so the owner confirms them by ear. Treat prefix matches as low confidence and check
   them: they often hit an event card that only shares a word ("Mithrandir's Advice").
2. **Shared by trait:** the library usually has many characters that exist only in the source game. Group them into
   shared voices by trait or faction (orcs, goblins, spiders, wolves, trolls, undead, men of a region, dwarves,
   elves, soldiers…), ordered most specific first. For broad traits such as "Creature", use words in the card title
   instead ("bat", "wolf", "rat").
3. **None:** the generic sound cue only.

Report coverage per kind (own / shared / silent) over titles, not printings. List the voice sets left out as
source-only characters, and the ones that matched nothing.

## 3. Cut sprites
`scripts/cut_voices.py` makes one MP3 per set: all its lines back to back with gaps, plus the start and end of each
line. One file per character keeps the page within the artifact's file limits, which allow about 500 files.
Thousands of separate lines would not fit. The page plays a line with Web Audio from the decoded sprite.
Byte-identical sets reused under several names (a tutorial copy, an "ally" copy, six identical minions) are dropped
by `assemble_review.py`.

## 4. Speaking rules (put them in cues.json as voice cues)
- **The lines and their triggers:**
  - Enters: a card enters play, or an enemy is revealed.
  - Attacks: an attack is declared, by a player character or an enemy.
  - Dies: a character is destroyed or an enemy defeated.
  - Emotes: defend uses the guard emote, otherwise an attack line; quest commit uses take action; game start uses a
    greeting from one random hero; then travel, caution at the danger threshold, and thanks on healing or a goal.
- **At most one line per action burst.** The priority order is death, attack, enter, then the rest.
- **No line within about 3 s of the last one,** and never the same variant twice in a row.
- **Frequency settings per side:** every time, about half the time, named characters only, or never. Voices get their
  own volume.
- **Hidden information stays hidden.** A face-down card never speaks, so play from redacted events.

## Transcripts
Whisper is useful for spotting lines that are fun or clear. It invents words for grunts, snarls and screams ("Good!"
for a death groan), so treat a short transcript on an attack or death line as a guess. Skip long narration: it costs
time and is rarely cue material.
