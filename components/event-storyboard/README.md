# event-storyboard
Play an answer one event at a time, revealing its log and projected board in order on a motion-frame player.

## Rules for agents

1. (K849) Give the storyboard its own motion-frame player with a default stage. Feed it the accepted events in order, including duplicates and events without a picture. Return `null` from `beatOf` for a zero-length event beat or `{ spec, beside }` to play parallel visuals with it.
2. (K849) Supply the displayed board just after each event through `viewAt(i, event)`. A dispatch with separate real action snapshots may call `answer()` once per action with its own events, `viewAt`, `after` and `logFrom`. The answers queue in order. Reveal the log through the inclusive index passed to `logTo`. Use `logFrom` for absolute indices and treat `Infinity` as the full log.
3. (K849) Use `wait()` as described in rule 7. Guard delayed game callbacks with `run.data.isCurrent()` and use `run.data.commit(fn)` for a mid-event commit. The storyboard owns the specs' `holdUntil` and `autoContinueMs`.
4. (K849) Use `showRead` to display the message and `continueReading()` for Continue. Pass the same speed getter to the storyboard and motion-frame and call `speedChanged()` when it changes. Switching to Off drops in-flight waits and applies the remaining log and view commits in order.
5. (K849, K866) Bind a “Skip to end” button with motion-frame's `skipOnInput(player, button)` and keep its unbind. The binding skips on a press, key or click-only activation and handles each activation once, suppressing even unrelated clicks it receives during a handled press and its release turn. Use `skipOnInput` for “Skip to end” because `hurryOnInput` leaves beats marked `hurry: 'keep'` playing. Never call `skipAll()` from your own click handler (kit rule `skip-from-own-listener`). Call `reset(restoredView)` on undo, redo, load, new game and unmount.
6. (K849) Use this queue for a commit per accepted event, ordered log and board reveals, reading holds and waits. Use [paced-view](../paced-view/README.md) when the store selects which events become steps and the game folds the displayed view and advances those steps. For an opponent turn panel, use [table-panels](../table-panels/README.md#rules-for-agents) with storyboard progress. For forced prompts, use [prompt-host’s store helper](../prompt-host/README.md#rules-for-agents). By default, submit the flattened events from `answerWithForced` as one `story.answer({ events, after, logFrom })`. If the game keeps a real snapshot for each action in the chain, it may submit once per action with that action's events, `viewAt`, `after` and `logFrom`, still in one undo step. Clear prompts from the per-event views and any intermediate `after` views. Show the actionable prompt only in the final `after`.
7. (K849) Put effect-library verbs, deck-motions' registered riffle, pieces-3d-verbs, sound cues and board-viewport pans wired through the player's `pan` session in motion-frame beats. For independent motion, call `wait()` synchronously in the event's `viewAt` or `show` to hold that event. Outside the commit scope, including in a microtask or React layout effect, `wait()` reserves the next event. In motion-frame hooks or deferred work use the beat's `run.data.wait()` while `run.data.isCurrent()` is true. For token flights, take the wait in `hold(move, launch)`, call `launch()` and release in `onLand`. For a card-hand glide-in, release when the destination's Web Animation finishes or is cancelled. Release any wait immediately if no motion starts. See the [motion recipe](../../docs/recipes/effects-sound-voice.md#11-effects) for the wiring.
8. (K865) For per-action submissions from game-store, enable `trail: true` and project each entry's raw events for the store's seat before passing them to `story.answer` with `after` and `logFrom`. Keep one display event per log position. Supply the game's `viewAt` for that entry starting from `before`. [Game-store rules](../game-store/README.md#rules-for-agents)

## API

- `createStoryboard<E, V>({ player, beatOf, viewAt, show, logTo, read?, showRead?, speed?, readMs?, readCountsMotion? })`. The optional `read(event)` returns a string, `{ text, auto?: boolean }` or `null`. `showRead` receives the text at event start and `null` when cleared.
- `answer({ events, after, viewAt?, logFrom = 0 })` queues the entire answer before playback starts. At commit it reveals the log, publishes the message if any, and shows the result of `viewAt(i, event)`. The answer's `viewAt` takes precedence over the option-level callback. The index is zero-based within the answer. The final queue commit shows `after`.
- `beatOf(event, i)` may return a motion spec, `null`, or `{ spec, beside?: MotionSpec[] }`. The beside beats play in parallel with `spec` and share its `run.data` and hurry policy. In ordinary playback the queue waits for the whole group. On `hurry()`, kept visuals can outlast snapped commits. Their publication scope closes before the next event's log and view or the final `after` view is shown.
- `StoryboardEvent<E>` is the event beat's `run.data` with `event`, `index`, `logIndex`, `generation`, `isCurrent()`, `wait()` and `commit(fn)`. Each function passed to `commit(fn)` runs once per event while it is current. Skip and snap invalidate `isCurrent()`. `generation` changes on reset. Internal reading and settlement markers carry no event data.
- `wait()` returns an idempotent release function for the event in the synchronous commit scope or reserves the next event outside that scope. An early release is remembered. External waits hold the queue even if the beat fails. A reading hold follows motion and external waits.
- `continueReading(): boolean` returns `true` if a message was showing, even when pressed before its reading hold starts. Reads advance automatically by default. Use `auto: false` to wait for Continue. `readMs(speed)` gives the total reading slot in milliseconds for a positive duration factor and defaults to `1500 * speed`. If it throws, the player reports it to `onProblem` and uses the default. Set `readCountsMotion: true` to subtract the time the event's motion played, including its beside beats, from that slot.
- `speedChanged()` drains immediately at Off, including a pending reading hold. A regular skip also commits and logs all remaining events in order.
- `reset(view)` invalidates storyboard callbacks and game callbacks that check `run.data.isCurrent()`. It skips the player's beats, clears the message, calls `logTo(Infinity)`, then shows `view`. An answer queued in `show(view)` logs after the full log, even if `show` calls `skipAll()` or `hurry()`.
- `planStoryboard(events, beatOf, read?)` builds the ordered entries without touching the player. Supply planners that can run when the answer is queued.

## Use it in 10 lines

```ts
import { createStoryboard, type StoryboardEvent } from '../kit/event-storyboard/index'
import { createMotionPlayer, createVerbs } from '../kit/motion-frame/index'
const speed = () => 1
const player = createMotionPlayer({ specs: {}, stages: { default: () => undefined }, verbs: createVerbs(), speed, context: undefined,
  onBeatStart: (run) => { const entry = run.data as StoryboardEvent<string> | undefined; if (entry?.isCurrent()) console.log(entry.event); } })
const story = createStoryboard({
  player, speed, beatOf: (_event: string) => null, viewAt: (i) => i + 1,
  show: (total) => console.log(total), logTo: (i) => console.log(i),
})
story.answer({ events: ['piece arrived'], after: 1 })
```
