# The themed kit

Read at step 1. The examples show the depth expected. They are not recipes: the game's own graphic design comes first, and a game whose box is clean and modern gets a clean and modern screen in that game's hand, not a costume.

## From the world to the screen

For each UI role, name the object of the world that does that job, its material, and how it arrives and leaves.

| UI role | Space (ship's bridge) | Ancient Rome | Wild West |
|---|---|---|---|
| Table surface | Dark deck plating, a viewport with slow stars | White marble with veining, a mosaic border | Scarred saloon table, lamplight from one side |
| Panel | A console readout: thin luminous border, clipped corners, scan line on open | A wax tablet in a wooden frame, or carved stone | A plank board with nail heads, or a ledger page |
| Question box | An incoming transmission with a header strip | A scroll that unrolls from its rods | A wanted poster: wood type, a nail at the top, torn edge |
| Primary button | A lit key with a label plate | A signet seal pressed in red wax | A brass stamp, or the sheriff's star |
| Danger or irreversible | A guarded switch under a flip cover | A thumb turned down, or a broken seal | A red "DEAD OR ALIVE" overprint |
| Tracker | Segmented gauges and pips | Coins stacked, tally stones, laurel steps | Poker chips, cartridges in a belt, a cylinder's six chambers |
| Dice tray | A recessed sensor well | A turricula (dice tower) or a marble tray | A leather-lined cigar box lid |
| Log | A scrolling comms record with stardates | The acta: dated lines as on a notice board | Telegraph slips, or newspaper column lines |
| Lookup popover | A scanner readout pinned to the item | A marginal gloss in a smaller hand | A printed handbill tacked beside it |
| Menus | Stations on the bridge | Inscriptions on a monument, the logo as the pediment | A saloon signboard and a posted notice wall |
| Game over | The captain's log entry for the mission | A senate record, or a triumphal inscription | The front page of the town paper |
| Ambience | Engine hum, soft console chirps | Forum murmur, cicadas, a fountain | Wind, a creaking sign, a far piano |

More settings, one line each, to show the same thinking:
- **High fantasy:** illuminated vellum, a guild seal for buttons, rune stones for counters, a tavern table, a bard's ledger as the log.
- **Gothic horror:** case files and asylum forms, a typewriter log, candle wax for decisions, a ticking clock as the turn tracker, light that fails as doom rises.
- **Age of sail:** sea charts, brass instruments as gauges, a ship's articles to sign, the logbook, rope and canvas edges.
- **Wilderness or expedition:** a field journal, trail markers, a compass as the turn dial, pressed-leaf dividers, weather as the round tracker.
- **War room:** stencilled orders, a map table, pins and string, teletype log, rubber stamps (APPROVED, DENIED).
- **Viking saga:** carved wood and knotwork borders, rune-cut staves as counters, a shield wall of options, the saga told as verse lines in the log.
- **Cyberpunk:** a cracked handheld deck, glitch only on events (never on reading text), sticker labels as tabs.

## The tells of a generic screen

Any of these, unexplained by the game's own design, fails the swap test:
- rounded rectangles with a soft drop shadow for every container; one corner radius everywhere;
- frosted glass panels; purple-to-blue gradients; neon glow as the only "game" signal;
- a system or default web font anywhere; one font for everything;
- a centred modal on a dimmed backdrop for every question; toasts sliding in from a corner;
- a hamburger menu, a gear, stock line icons, emoji standing in for icons;
- flat pill buttons in a row labelled OK / Cancel;
- progress bars for things the game counts with objects;
- menu items named New Game / Load / Settings with nothing of the world around them (the plain meaning must stay visible, but as the subtitle, not the whole design);
- a game-over screen that is a title, a number and a button;
- the same hover, press and open animation on every element;
- a table that is a flat colour.

## Building the kit so it stays cheap and sharp

- **One set of frame components** (Panel, QuestionBox, Button, Tab, Tracker, Popover, Sheet, Notice, Divider) and one token file. Every screen uses them; nothing styles itself. This is what makes later screens need no mock.
- **Frames are vector:** SVG with nine-slice scaling or `border-image`, masks for torn or carved edges. Textures are small seamless tiles. No full-screen bitmaps: the repository has a size budget and the phone caches the art offline.
- **Ornament lives on edges and corners.** The reading surface stays calm.
- **The art is the loudest thing on screen.** Chrome sits back; strong colour is saved for can-act, acting and target.
- **Motion belongs to the object** (from 1.1; in 1.0 elements simply appear): a scroll unrolls, a poster is nailed up, a console line scans in. Each is 150 to 300 ms and obeys the speed setting.
- **Sound belongs to the object too** (from 1.2): paper, wax, wood, relays, one family per object. Music uses the instruments of the world.
- **Wording:** world words with the plain meaning beside them ("Muster the legions", subtitle "New game"). Rules text and prompts are never reworded.
- **A check for the build:** `theme:check` fails on any colour, font, radius or shadow outside the token file, and on a system font.
