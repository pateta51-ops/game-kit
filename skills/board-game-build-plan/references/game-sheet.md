# Game sheet: what every plan asks of the kit before it designs rules code

Owner, 21 Nov 2026. Fill it in at stage 5, from the rules (§3 notes), before the reuse map. It goes into §4.11 as one table. The table has **one row per line below** (22 questions; first cell = the line's title). From kit v0.236.0 (K584) each line of the kit's mechanics map (`kit/recipes/mechanics.md` in the game, `docs/recipes/mechanics.md` in game-kit) names the question it belongs to, and the map is printed grouped by question: before you answer a question, read the map lines under it. `plancheck.py` fails a question with no row; a new map line never fails a plan; a question answered "build-own" or "not in this game" while the map has a built line under it gets a warning that names those lines, so look at them again:

`| Game sheet line | Answer | Kit part or build-own row |`

- **Answer** says what this game has on that line, in its own printed terms, or starts with "not in this game".
- **Kit part or build-own row** names the kit part that covers it, a row of the build-own table, or both when the part covers it partly. It is empty only when the answer is "not in this game".
- Search before you answer: `node C:\projects\game-kit\kit.mjs search <plain words>`, two phrasings at least. A part the search prints counts only when its README section "Rules for agents" says it does this: in Nov 2026 the search printed `achievements` for "status" and `card-pile` for "grid", and found nothing for "modifier".
- The kit's own map of needs to parts is `docs/recipes/game-systems.md`: read it once.
- From kit K914 the kit map follows the sheet in §4.11 (`| Kit map | Answer | Order | Brings | Core action | Checked |`): send the sheet's lines that are in the game to the kit librarian and paste its answers, one row per mechanic (`references/planning-playbook.md`, stage 5). The sheet says what the game has; the kit map says which part and export each line is built on and what that part brings.
- A line with several things (three clocks, two kinds of dice) gets one table row for each, each starting with the line's title.
- Take each part, guide and "missing" word from the map lines under the question; the table below says only what to ask of the game.

| Line | Ask of the game |
|---|---|
| Who the player controls | One unit, a team, a board, a hand; what each unit holds; does each unit have its own state |
| What can run out | Health, time, crew, food, cards; is there a maximum; what happens at zero; every way to lose |
| Clocks and tracks | Round, doom or day tracks; what a space does on landing or passing; what ends the round |
| The phase list | The game's own steps in order; once-per-turn and once-per-round limits |
| Where the opposition comes from | A deck drawn and resolved, pieces on a board, a row of cards, a chart |
| Dice | Rolled and held, placed on slots, pooled, used as pieces; patterns (pair, run, even, sum); checks against a difficulty; rerolls; odds shown |
| Positions | Map, grid, row or formation; distance, paths, line of sight, range shapes, walls |
| Numbers several cards change | Costs, stats, limits; the order of changes, floors and caps; a breakdown on screen |
| Costs and payment | Resources, paying by discarding or exhausting, substitutes, all or nothing |
| May an effect be offered | An effect that would do nothing, a cost that cannot be paid, "up to" against "exactly": the arbiter's standing rulings |
| Lasting effects and status | "Until end of turn", tokens that expire, named conditions |
| Triggers and windows | "When" and "after", reactions, prevention, replacement, things that happen at once |
| Cards as data | Which printed clauses the standard verbs cover, which need a game verb |
| Hidden information | Face-down cards, a hand the opponent cannot see, looking at the top N |
| Objectives and scoring | Win and lose checks, progress toward a goal, a score sheet |
| Set-up picks | Hero, boss, scenario, difficulty, modules; how many lists the player picks from |
| Between games | Campaign, unlocks, a save sheet, or nothing |
| Loading the content | The dossier's card files, their columns and icon codes |
| Attacks and damage | Who attacks whom, amounts, armor or block, what defeat means |
| Tokens and markers | Tokens on cards, spaces or units; a supply that can run out; a bag |
| Levels and upgrades | A card that flips or gains a level; stats read from a base card plus overlays |
| Markets and rows | A row the player buys or recruits from; how it refills |

A line whose search finds nothing, or a part that does not fit, is a row of the build-own table, never a silent decision to write it in the game.
