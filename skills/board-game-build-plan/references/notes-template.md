# Reading notes template

Keep one notes file per game outside the repo (e.g. `scratchpad/notes/rules_notes.md`). It's your memory across a long read and the raw material for §3 of the plan. Cite every line (`RB p.12`, `FAQ #7`, `ERR`, `Forum #23`).

```markdown
# <Game> rules notes

## Sources and precedence
| Abbrev | File | What it is | Weight |
- precedence: owner's decisions > a source the owner designates authoritative > official rulings (designer, developer, publisher) > latest printed component text > rulebook text > community consensus (adjust per sources; the dossier's conflicts file usually settles it)
- known conflicts: …
- art coverage: which component families the dossier has art for, from which source; which have none

## Vocabulary and zones
- term — meaning — page
- zones: where a card/token can be; public vs hidden; ordered vs unordered

## Components
- each component type: count, printed fields (name, cost, icons, VP, codes…), sides, which are double-sided
- deck compositions per player count
- printed identifiers on components (useful for scanning/identification)

## Setup (per player count / mode)
1. … (every number)

## Turn / round structure
- phases, steps, who acts, what ends a turn

## Actions and keywords
- KEYWORD — exact effect — edge cases — rulings

## Resources, costs, payment, substitution

## Shared areas (market, board, supply)
- refill rules, empty-deck behaviour

## Triggers, passives, timing, ordering of simultaneous effects

## End of game, scoring, tie-breaks, special losses

## Solo / automa / AI opponent
- setup differences
- turn procedure, exact priority/matching rules
- "if unable" fallthroughs, tie-breaks, how it pays costs
- how it handles the human's effects on it
- difficulty levels (exact differences)
- AI scoring

## Variants and modes

## Worked examples (→ golden tests)
- page, situation, step list, expected outcome

## Things the rulebook delegates to components (→ effect language, VERIFY)

## Gaps / ambiguities (→ interpretations table, round-2 questions)
- question — candidate readings — evidence — proposed decision

## Leads: what specific components are expected to do (unverified)
- component — expected pattern — source (example/spotlight/forum) — DSL features it needs
```

## Icons and keywords (→ glossary entries, inline icon set)
- icon — meaning — where printed

## Tutorial candidates
- the beginner pairing or scenario the rulebook recommends; the mechanics a first game must show

Habits:
- **Copy numbers exactly; never estimate.** If a count comes from a community source, say so.
- **Quote printed text verbatim** wherever the engine, the tests or the UI will need the exact words; this is a private project and the words are what the game shows.
- **Keep designer rulings verbatim** (or note the post number) where they settle edge cases; you'll cite them.
- **Read garbled PDF pages as images.** Icon-heavy rulebooks lose meaning in text extraction.
- **When a page shows a component, record its anatomy.** Field positions matter for transcription and for any scanning tool's crop regions.
