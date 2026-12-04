# event-storyboard
Play an answer one event at a time, revealing its log and projected board in order on a motion-frame player.

## Rules for agents

1. (K849) Give the storyboard its own motion-frame player with a default stage. Feed it the accepted events in order, including duplicates and events without a picture. Return `null` from `beatOf` for a zero-length event beat.
2. (K849) Supply the displayed board just after each event through `viewAt`. Reveal the log through the inclusive index passed to `logTo`. Use `logFrom` if your log uses absolute indices, and treat `Infinity` as the full log.
3. (K849) Use `wait()` before the next event or in a projection callback. In motion-frame hooks or delayed work use `run.data.wait()` and keep the returned release. Guard game-owned callbacks with `run.data.isCurrent()`. The storyboard owns the specs' `holdUntil` and `autoContinueMs`.
4. (K849) Use `showRead` to display the message and `continueReading()` for Continue. Pass the same speed getter to the storyboard and motion-frame. Motion-frame scales the 1,500 ms reading hold with that setting.
5. (K849) Bind skipping with motion-frame's `skipOnInput` and keep its unbind. Call `reset(restoredView)` on undo, redo, load, new game and unmount.

## API

- `createStoryboard<E, V>({ player, beatOf, viewAt, show, logTo, read?, showRead?, speed? })`. The optional `read(event)` returns a string or `null`, and `showRead(message)` receives it at event start and receives `null` when cleared.
- `answer({ events, after, logFrom = 0 })` queues one beat per event. At commit it reveals the log, publishes the message if any, and shows `viewAt(i)`. `beatOf` and `viewAt` use zero-based answer indices. The final queue commit shows `after`.
- `StoryboardEvent<E>` is the event beat's `run.data` with `event`, `index`, `logIndex`, `generation`, `isCurrent()` and `wait()`. Internal reading and settlement markers carry no event data.
- `wait()` returns an idempotent release function. An early release is remembered. When an event also has a message, its reading hold follows its external waits. Continue can be pressed early.
- `reset(view)` invalidates old event callbacks, drains the player, clears the message, shows `view` and calls `logTo(Infinity)`. A regular skip commits and logs all remaining events in order. Off does this synchronously.
- `planStoryboard(events, beatOf, read?)` builds the ordered entries without touching the player. Supply planners that can run when the answer is queued.

## Use it in 10 lines

```ts
import { createStoryboard } from '../kit/event-storyboard/index'
import { createMotionPlayer, createVerbs } from '../kit/motion-frame/index'
const speed = () => 1
const player = createMotionPlayer({ specs: {}, stages: { default: () => undefined }, verbs: createVerbs(), speed, context: undefined })
const story = createStoryboard({
  player, speed, beatOf: (_event: string) => null, viewAt: (i) => i + 1,
  show: (total) => console.log(total), logTo: (i) => console.log(i),
})
story.answer({ events: ['piece arrived'], after: 1 })
```
