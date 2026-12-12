# Motion spec format

One JSON file per beat, named `<id>.json`. The storyboard recorder and the game's motion layer both read it.

```json
{
  "id": "B-07",
  "name": "Buy from the market",
  "effect": "own",
  "intent": "The card I bought left the market, cost me 3 coins, and is now on my discard pile.",
  "trigger": "event cardBought",
  "frequency": "often",
  "stage": "table-b",
  "maxMs": 900,
  "actors": [
    {"id": "card", "label": "Bought card", "at": "market.3", "w": 300, "h": 420},
    {"id": "coins", "label": "3 coins", "at": "purse", "w": 110, "h": 110}
  ],
  "steps": [
    {"t": 0, "dur": 120, "actor": "card", "do": "lift", "note": "The card rises a little; its shadow grows."},
    {"t": 0, "dur": 300, "actor": "coins", "do": "move", "to": "market.3", "then": "hide", "note": "Three coins fly from the purse to the slot and vanish."},
    {"t": 120, "dur": 450, "actor": "card", "do": "move", "to": "discard", "ease": "out", "note": "The card crosses the table to the discard pile."},
    {"t": 570, "dur": 150, "actor": "card", "do": "settle", "note": "It lands with a small bounce."},
    {"t": 600, "dur": 300, "actor": "market.3", "do": "glow", "note": "The empty slot refills from the deck."}
  ],
  "sound": [{"t": 0, "cue": "coin-pay"}, {"t": 570, "cue": "card-land"}],
  "end": "The card is face up on the discard pile; the purse shows 3 fewer.",
  "speed": {"fast": 0.5, "instant": "jump to the end state"}
}
```

| Field | Meaning |
|---|---|
| `id`, `name` | The beat id from the beat sheet, and its name |
| `intent` | What the player must understand when it has played, in one sentence |
| `effect` | Derived from steps: `"kit"` (or kit effect id) when every step uses a valid verb from the game's **locked** kit (`node kit/kit.mjs effects`), including combinations of kit steps with game parameters — exempt from storyboard approval. `"own"` when any step needs a custom effect not in the locked kit — must be sketched and accepted first |
| `trigger` | The engine event, or the detector over events, that starts it |
| `frequency` | `constant`, `often`, `each round`, `rare` or `once`: sets the length limit (400, 900, 900, 2500, 2500 ms) |
| `stage` | The layout it plays on: the file `<stage>.layout.json` |
| `maxMs` | The longest it may take at Normal speed |
| `actors` | What moves: `id`, `label` (what the box says), `at` (a zone id, or `[x, y]` in stage units), `w`, `h`, and `hidden: true` for one that appears later |
| `steps` | `t` (start, ms), `dur` (ms), `actor` (an actor id, or a zone id for `glow`), `do`, `note`, and by verb: `to` (zone or `[x, y]`, or a factor for `scale`), `ease` (`out`, `in`, `inout`, `linear`), `then: "hide"`, `label` (for `text` and `flip`), `pulse: true` (for `scale`) |
| `sound` | Marks for the sound pass: `t` and a cue name |
| `end` | The state of the screen when it is over |
| `speed` | The factor at Fast, and what Instant does |

Verbs and effects: the 12 basic storyboard verbs (`move`, `lift`, `settle`, `fade-in`, `fade-out`, `show`, `hide`, `flip`, `scale`, `shake`, `glow`, `text`) plus every effect id in the game's **locked** kit catalogue (`node kit/kit.mjs effects <words>`; never read the global live kit checkout for a game's locked capabilities). `record.mjs --kit-dir kit` loads the locked kit's verbs automatically and draws any non-basic kit verb as a labelled `[kit: <verb>]` marker beside the kit's strip.

Rules: steps on one actor follow each other; two actors may overlap in time. Every step has a note. The origin of a move is where the actor is; say the destination. A beat that needs more than five or six steps is two beats.
