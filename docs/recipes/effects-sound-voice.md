# 1.1 effects, 1.2 sound, 1.3 voice

Release ladder (owner): 1.0 no animation or sound; 1.1 VFX; 1.2 SFX and music; 1.3 voice. The director owns the specs; the kit plays them. Never add motion or sound to 1.0.

## 1.1 effects
Components: [`motion-frame`](../../components/motion-frame/README.md) plays the director's JSON beats; [`effect-library`](../../components/effect-library/README.md) supplies the registered verbs and canvas effects. See [Effects by group](../../components/effect-library/README.md#effects-by-group) and use `EFFECT_NAMES` to validate registered names.
1. `createVerbs()`, `registerEffects(verbs, { resolve })` returns the layer; `createMotionPlayer({ specs, stages, verbs, speed, context: layer, onBeatEnd })`.
2. `stageFromLayout` builds stages from the screen layout JSON; `validateSpecs` in the game's check.
   When a game event supplies a zone or point, resolve it in the game and pass it to `retargetSpec` with the template position before playing the beat.
   Bind “Skip to end” with `skipOnInput(player, button)` and keep the unbind. This covers click-only activations as well as pointer and keyboard presses.
3. `speed` honours reduced motion (`withReducedMotion`) and automation (`withAutomationOff`). Use [paced-view](../../components/paced-view/README.md) when the game's store chooses the visible event steps and the game folds and advances the view. Use [event-storyboard](../../components/event-storyboard/README.md) when the motion player should queue every accepted event, commit its projected board and log, and coordinate reading holds and external waits.
   A card album's own leaf turn is [card-album](../../components/card-album/README.md) (give it the same `speed`); a page change inside a motion beat is `effect-library` `page-turn`.
   Use motion-frame beats for [effect-library](../../components/effect-library/README.md) verbs, the [deck-motions](../../components/deck-motions/README.md) riffle registered with `registerRiffle`, [pieces-3d-verbs](../../components/pieces-3d-verbs/README.md), and event sound cues via `onCue` and `onDroppedCue`. For a [board-viewport](../../components/board-viewport/README.md) pan, implement the player's pan session so `ensure` awaits the viewport's `focus` promise.
   [Token flights](../../components/token-flights/README.md) respond to placement changes. [Card-hand glide-ins](../../components/card-hand/README.md) animate a card tapped in hand when its destination appears. Both run outside the beat. To hold the current event, call the storyboard's `wait()` synchronously from the event's `viewAt` or `show`. Outside the commit scope, including in a microtask or React layout effect, `wait()` reserves the next event. In deferred work, use the beat's `run.data.wait()` while `run.data.isCurrent()` is true. Take the wait before the beat can finish if the deferred work might start later.
   For token flights, take a wait for each accepted move in `hold(move, launch)` and call `launch()` when the flight can start. Without `launch()`, the flight stays pending and the wait can stall the queue. Release the move's wait in `onLand`, which also runs when the layer cuts the flight short. If the game already took a wait and starts no motion, release it immediately.
   `useGlideIn` returns void. Find the glide in the destination element's `getAnimations()` after the hook's layout effect. Release the wait when the glide's `finished` promise settles, including on cancellation. If no glide started, release immediately.
4. Import `movements` from `effect-library` to get piece moves between two registries.
5. `token-flights`: tokens (coins, damage, discs) that moved between two views fly there; a ledger draws each in one place at a time.
7. A shine or flicker that repeats on a live element until the game stops it (outside a beat): `startSweep` and `startFlicker` in `effect-library`, each returns a stop function.
   A shine that follows the pointer over a card face is `card-shine` (`ShineSurface`); a band swept across on a timer is `startSweep`.
6. `target-arrow`: the curved arrow from the asking card to the pointer that snaps to a target, collapses into it and hits; `strikes.hold` makes token-flights wait for the hit. Set `headLength`, `headWidth` and `head` for a different size, built-in shape or custom outline.

6. `token-bag`: a bag with its count; the draw is a 2D flight from `[data-bag]` or a 3D shake-and-draw (three.js loaded lazily, falls back to 2D); the engine has drawn already.
   A booster-pack opening, tear and reveal, with ambient motes: `pack-opening` (`<PackOpening>` inside the game's dialog, `<PackArt>` on the shelf, `rollPack` for the seeded draw); sound hangs on its `onCue`.

## 1.2 sound
[`sound-player`](../../components/sound-player/README.md): one `SoundTable` of cues, tiers, music states, ambience. A cue is never cut (fades 150 ms). `createEventSounds` maps engine events to cues. The `check` lists missing files and over-size cues. Assets are made with [`audio-gen`](../../components/audio-gen/README.md) (free local models in WSL; paid voices only for EBR). A per-state music hold (`stateHoldMs`) and hold-exempt states (`holdExempt`) are in `sound-player`'s music table.

## 1.3 voice
[`voice`](../../components/voice/README.md): `VoiceTable` lines (`once`, `every`, `busy`), `voiceCues(table)` spread into the sound table, `createVoice({ table, player })`. Never-twice is keyed by the spoken text.

Proof: spec validation in the check, e2e with `finishAnimations` / `motionsDone` from `e2e-helpers`, sound `check` in the chain.
