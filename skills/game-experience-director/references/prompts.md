# Prompts and specs

You write these; workers and generators follow them. Each one answers, in this order: what it is for, where it starts and ends, what happens when, what it is made of, how big or long or loud, what it must not be, what is attached. Keep the words concrete: name the zone, the object, the millisecond. A reader who has never seen the game should be able to draw, animate or generate it from the page alone.

## 1. Wireframe prompt (Gate 1, to a Codex worker)

```text
Screen: the table, 3840x2160, at its fullest (5 market cards, 10 cards in hand, 6 in play, a question open).
Purpose: decide whether everything fits at full card size, and where the question sits.
Zones (id, title to print in the box, holds at most, smallest size in px):
  market   "Market row, 5 cards"            5 cards    5 x 300x420
  hand     "Your hand, up to 10"            10 cards   fan may overlap by 40%
  question "Question and answers"           1 question 1200x260, above the board
  ...
Draw: grey boxes with a 2 px outline and the title inside, true size. Three greys, one accent on the zone where
the player acts. No art, colour, fonts, icons or ornament.
Options: three, different in composition (where the hand, the market and the opponent sit), not in spacing.
Give every slot a motion spec may point at its own zone id (market.1 to market.5, hand.1 to hand.10).
Deliver per option: table-a.html, table-a.png (1920 wide), and table-a.layout.json in the kit layout-editor format:
  {"screens": {"desktop": {"w": 3840, "h": 2160, "card": [300, 420], "zones": {
     "you": {"r": [x, y, w, h], "label": "Your area"},
     "you.hand": {"r": [x, y, w, h], "label": "Your hand, up to 10", "cards": 10, "fan": "row"},
     "market.3": {"r": [x, y, w, h], "label": "Market card 3", "cards": 1}}},
   "phone": {"w": 390, "h": 664, "card": [..], "zones": {...}}}}
Nested zones get dotted ids (you.hand inside you). The HTML draws its boxes from the JSON, so the owner's
edits in the layout editor redraw it. Open the JSON in kit layout-editor/editor.html: no warnings.
Attached: zone-inventory.md, the owner's sketch (owner-sketch.png).
```

## 2. Kit and key-screen prompt (Gate 2, to a Codex worker)

```text
World: a frontier town, 1880. Weathered pine, newsprint, brass, lamplight from the left. Never: neon, glass, gradients.
Kit sheet, one picture, every element labelled underneath in small plain text:
  Panel: a pine board with four nail heads; opens by dropping 6 px and settling.
  Question box: a wanted poster, wood type headline (font: Rye), torn bottom edge, one nail at the top.
  Primary button: a brass stamp; pressed state sinks 3 px with an ink ring. Disabled: tarnished, no ring.
  Tracker: cartridges in a belt, filled and empty.
  ... (every row of BRIEF section 3)
Fonts by role: title Rye, body Vollkorn, numbers Oswald (files attached). Palette: tokens.json attached.
Key screens: skin table-b.png, phone-a.png, home-a.png, gameover-a.png exactly as laid out; move no zone.
Use the eight attached faces at full size. Deliver PNG at 3840x2160 and 390x664.
Attached: accepted wireframes, world sheet, logo.svg, fonts, faces, the owner's two reference pictures.
```

## 3. Motion spec (1.1; a JSON file per beat, played by the game-vfx-review storyboard and later by the game)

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

`at` and `to` are zone ids of the accepted wireframe's layout file (or `[x, y]`). `do` is either one of the 12 basic storyboard verbs (`move`, `lift`, `settle`, `fade-in`, `fade-out`, `show`, `hide`, `flip`, `scale`, `shake`, `glow`, `text`) OR any valid effect id from the game's **locked** kit (`node kit/kit.mjs effects <words>`). Every step carries a `note` in plain words: the notes are the storyboard's captions and the spec the owner reads. Limits by how often the beat fires (`frequency` is one of these words): `constant` 400 ms; `often` and `each round` 900; `rare` and `once` 2500. A frequent beat never blocks the next tap.

`"effect"` beside `"intent"` is derived from the steps (and checked by `record.mjs --kit-dir kit`): when **every** step plays a valid locked-kit effect id (including any combination of kit steps with game parameters), the beat is `"kit"` (or names the single kit effect id) — already vetted, no storyboard for the owner, no acceptance, straight to the build. When any step needs a custom/own effect the locked kit lacks, mark `"effect": "own"`: only `"own"` beats are sketched and accepted first.

## 4. Sound cue (1.2; a row of the cue sheet, then its prompt)

`| Cue | Beats and the time on each | What is on screen at that instant | Object and material | Attack, body, tail | Length | Loudness tier (frequent = quiet) | Variations | Not |`

```text
card-land | B-07 at 570 ms, B-12 at 300 ms | a card stops on a pile | one stiff playing card dropped flat on a
scarred wooden table | soft slap, a short papery body, no tail | 180 ms | quiet | 3 | no whoosh, no reverb, not a
"UI click"

Prompt: A single stiff paper playing card dropped flat onto a bare wooden saloon table from a hand's height: a
soft dry slap with a faint papery flutter just before it, close microphone, dead room, no reverb, no music,
no voice. 0.2 seconds.
```

Layer the description (attack, body, tail, texture): the generator rewards it. One family per kind of object, so a new card sound is the same paper.

## 5. Music state (1.2; a row of the state map, then its prompt)

```text
pressure | danger track at 6 or more, or a boss in play | closing in, deliberate | 84 BPM, D minor, low frame
drum added to the calm loop's guitar, a held harmonica note | fades in over 4 s on the bar; holds 20 s at least

Prompt: Instrumental, no vocals. 84 BPM, D minor. A sparse fingerpicked steel-string guitar figure over a slow,
low frame drum on beats one and three, a single held harmonica note far away. Dry, close, dusty. Tension that
does not resolve. Seamless loop, 96 seconds. Leaves the mid-range free for sound effects.
```

All states share key and tempo, or are layers of one loop, so they can crossfade or stack.

## 6. Voice line (1.3; a row of the script, then the voice prompt per speaker)

```text
VL-04 | B-21 boss enters | The Marshal's deputy | "That's him. Don't let him reach the bank." | low, quick, said
sideways | 3 s | once, as the boss card settles | never while a question is open

Voice, the deputy: a man in his fifties, dry, tired, a slight drawl, speaks close and quietly, never theatrical.
```

Lines are short, spoken by people of the world, and never read rules or card text.
