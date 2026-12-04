# 1.1 effects, 1.2 sound, 1.3 voice

Release ladder (owner): 1.0 no animation or sound; 1.1 VFX; 1.2 SFX and music; 1.3 voice. The director owns the specs; the kit plays them. Never add motion or sound to 1.0.

## 1.1 effects
Components: [`motion-frame`](../../components/motion-frame/README.md) plays the director's JSON beats; [`effect-library`](../../components/effect-library/README.md) supplies the registered verbs and canvas effects. See [Effects by group](../../components/effect-library/README.md#effects-by-group) and use `EFFECT_NAMES` to validate registered names.
1. `createVerbs()`, `registerEffects(verbs, { resolve })` returns the layer; `createMotionPlayer({ specs, stages, verbs, speed, context: layer, onBeatEnd })`.
2. `stageFromLayout` builds stages from the screen layout JSON; `validateSpecs` in the game's check.
3. `speed` honours reduced motion (`withReducedMotion`) and automation (`withAutomationOff`). Use [paced-view](../../components/paced-view/README.md) when the game's store chooses the visible event steps and the game folds and advances the view. Use [event-storyboard](../../components/event-storyboard/README.md) when the motion player should queue every accepted event, commit its projected board and log, and coordinate reading holds and external waits.
   Use motion-frame beats for [effect-library](../../components/effect-library/README.md) verbs, the [deck-motions](../../components/deck-motions/README.md) riffle registered with `registerRiffle`, [pieces-3d-verbs](../../components/pieces-3d-verbs/README.md), and event sound cues via `onCue` and `onDroppedCue`. For a [board-viewport](../../components/board-viewport/README.md) pan, implement the player's pan session so `ensure` awaits the viewport's `focus` promise.
   [Token flights](../../components/token-flights/README.md) start when placement changes. [Card-hand glide-ins](../../components/card-hand/README.md) start when the played card appears. Both run outside the beat. If the next event must wait, acquire the storyboard's `wait()` before publishing the view change and release it when the animations settle. For flights, use `hold` to track the moves the flight layer accepts and `onLand` to settle them, including cut-short flights. For a glide, the game observes the destination element's Web Animation because `useGlideIn` returns void. Release immediately when no motion starts.
4. Import `movements` from `effect-library` to get piece moves between two registries.
5. `token-flights`: tokens (coins, damage, discs) that moved between two views fly there; a ledger draws each in one place at a time.
7. A shine or flicker that repeats on a live element until the game stops it (outside a beat): `startSweep` and `startFlicker` in `effect-library`, each returns a stop function.
6. `target-arrow`: the curved arrow from the asking card to the pointer that snaps to a target, collapses into it and hits; `strikes.hold` makes token-flights wait for the hit. Set `headLength`, `headWidth` and `head` for a different size, built-in shape or custom outline.

6. `token-bag`: a bag with its count; the draw is a 2D flight from `[data-bag]` or a 3D shake-and-draw (three.js loaded lazily, falls back to 2D); the engine has drawn already.

## 1.2 sound
[`sound-player`](../../components/sound-player/README.md): one `SoundTable` of cues, tiers, music states, ambience. A cue is never cut (fades 150 ms). `createEventSounds` maps engine events to cues. The `check` lists missing files and over-size cues. Assets are made with [`audio-gen`](../../components/audio-gen/README.md) (free local models in WSL; paid voices only for EBR). A per-state music hold (`stateHoldMs`) and hold-exempt states (`holdExempt`) are in `sound-player`'s music table.

## 1.3 voice
[`voice`](../../components/voice/README.md): `VoiceTable` lines (`once`, `every`, `busy`), `voiceCues(table)` spread into the sound table, `createVoice({ table, player })`. Never-twice is keyed by the spoken text.

Proof: spec validation in the check, e2e with `finishAnimations` / `motionsDone` from `e2e-helpers`, sound `check` in the chain.
