# What the digital version can do better

Read at step 3. A catalogue to choose from, never a checklist to fill: propose an idea only when it serves a named row of this game's experience map. "Needs" is what the engine or data must provide, so the planner can put it in the contract.

Releases: an idea with no motion and no sound can ship in 1.0. Anything that moves waits for 1.1, anything heard for 1.2, anything spoken for 1.3. In 1.0 the chores still disappear: they are shown as paced steps, without animation.

## Chores disappear (UPKEEP, WAIT)
- **Setup done for you:** decks built and shuffled, markers placed, opening hands dealt, shown as a short deal. Needs: setup as events.
- **Clean-up and refills are done for you** and shown as paced steps (1.0); they animate in 1.1: rows refill, tokens return, markers advance. Needs: one event per move.
- **The opponent's turn shows its work:** the die or card, the row of the chart it matched, each step ticked off, skipped steps with the reason. Speed setting; any tap skips. Needs: bot events with reasons.
- **Quick start:** the last setup again, the rulebook's recommended first game, or "surprise me" that avoids the last few picks. Needs: setup history in storage.
- **Variants and difficulty as switches,** each in the rulebook's own words. Needs: options in the game config.

## Nothing to remember (BOOKKEEPING, LOOKUP)
- **Every tracked number on the table,** always visible, as an object of the world.
- **Breakdown on tap:** "Attack 7 = 4 printed + 2 from Shield Wall + 1 token". Needs: modifiers with their sources.
- **Trigger reminders:** an ability that could apply right now glows; a forgotten "may" is offered before the window closes. Needs: the windows the engine already opens.
- **End-of-turn guard:** "2 actions unused, 1 card still playable" before passing. Needs: legal actions at pass time.
- **Why can't I?** A disabled move says its reason in the rulebook's words. Needs: `reasons()` per illegal action.
- **Public-knowledge tracker:** what has left each deck, what remains by type, what the discard holds. Only what a table player could know; a setting.
- **Rules in place:** tap any icon or keyword for its entry; the current step's rule a tap away; the reference card as a panel.
- **Phase and round as an object:** a dial, a sun crossing the sky, a calendar, with the current step's name.
- **Resume recap:** on loading a save, the last few events and what is being asked now.

## Clear choices (DECISION)
- **Legal targets light up,** illegal ones dim, with the cost shown before committing.
- **Outcome preview:** what will change, as ghost values on the affected cards and tracks. Needs: a dry run of the action.
- **Odds on request:** the chance a roll or draw succeeds, as a setting. Needs: a pure probability helper over public information.
- **Threat preview:** what the bot will do next when the rules make that public.
- **Hint and recommended play:** a button, never automatic, that names a move and why. Needs: the drivers' `reasons()`; later release until the drivers are proven.
- **Undo** in the owner's two modes, with the reason when it is disabled.
- **Waste warnings:** "this discards 3 unspent energy" before an irreversible step.

## Moments get staged (REVEAL, DRAMA; from 1.1, sound from 1.2)
- **Dice with weight:** a themed tray, a real tumble, a hold before a decisive die settles. Needs: the roll and what it decides.
- **Fanfare scaled to rarity:** a maximum roll, a critical, a long combo, a clutch defence. A small flourish for uncommon, a full one for rare. Needs: a moment detector over the event stream (probability of the result, size of the swing).
- **Reveals with a beat:** the boss, the event card, the last draw: a slow turn, then the consequence.
- **Close calls called out:** survived at 1, won on the final turn, the deck's last card.
- **Combos counted:** a chain shows its links and total as it builds.
- **Final scoring as a ceremony:** category by category, running totals, the lead changing.
- **Turn and round banners** in the world's voice ("Year III of the war", "High noon").
- **Opponent presence:** a portrait or emblem that reacts, and short in-world lines at big moments, text only, a setting.

## The game remembers (after the last turn)
- **An in-world record of the game:** the captain's log, the senate record, the newspaper front page: result, turning points, numbers. Needs: counters and the moment list.
- **Instant replay:** the opponent's last turn, or the last few events again. Needs: replay from seed and actions.
- **Highlight reel:** the three biggest swings of the game, replayable from bookmarks. Needs: bookmarks at detected moments.
- **A graph of the game:** score or danger by round.
- **Luck report:** rolled or drawn against expectation.
- **Records and titles:** personal bests, win streaks, firsts, each with an in-world name ("Commendation", "Bounty collected"), per scenario and difficulty. Needs: a small career store.
- **Career log:** every finished game as a line in a ledger, with its seed to replay.
- **Rematch with the same seed,** to try a different line.

## The world around the table (the surface in 1.0, life in 1.1, sound in 1.2, voice in 1.3)
- **A surface and light of the setting,** with one slow living element (stars drifting, a candle, dust in the lamplight).
- **State changes the room:** light fails as danger rises, the sky moves with the round.
- **Sound bed and object sounds** (1.2): quiet, loopable, a volume setting.
- **Music that follows the game** (1.2): calm play, pressure, the peak, about to lose, victory and defeat each have their state; layers are added as pressure rises.
- **Flavour text where it lands:** on zoom, on first play of a card, in the scenario briefing.
- **The scenario opens as a briefing** in the world's form: orders, a letter, a transmission. Narration is the 1.3 voice pass, and optional.
- **A gallery:** every component at full size with its text and lore, as the world's archive.
- **Menus as places:** the home screen is somewhere in the world, with the logo.

## Teaching
- **The tutorial has a voice** from the world: a mentor, a first officer, a deputy.
- **First-time tips:** the first time a mechanic appears in a real game, one line and a pointer, once.
- **"What just happened?"** on any log line: the events behind it, with the rule.

## Comfort
- **Speed settings** for motion and the opponent's turn: Normal, Fast, Instant.
- **One-thumb play on the phone:** the decision docked at the bottom, second tap commits.
- **Pause anywhere; autosave always.**
- **A game clock and turn count,** as a setting.

## Never
- Automating a decision, auto-answering outside the owner's setting, or resolving a "may" silently.
- Showing hidden information, or odds that use it.
- Unskippable staging; fanfare on routine results.
- Achievements or names that are not from the game's world.
- 3D models. Paid services without the owner's yes.
