# reachability

Can the game still be won from here: a plain search over states the game names as strings (K891). No packages; import from `index`.

## Rules for agents

**What it does:** `reachability(start, next, isGoal, limit)` searches forward from `start`, marks backward from the goal keys, and returns `{ winnable, reached, doom }`, all JSON-ready.

**You must:**
1. Import from `kit/reachability/index`.
2. Build the keys yourself from the game's own state (position, items, codes, visit counts, money) so that equal states give equal strings; the kit holds no item, visit or money rules.
3. Make `next(key)` return every key one move can lead to (strings; duplicates are fine). It is called once per reached key.
4. Pass a `limit` on the number of keys. Reaching more than `limit` keys throws an `Error` naming the limit; catch it and raise the limit or shrink the key.
5. Use `doom` for a rewind or a warning: each step goes from a winnable key to a reached key that is not winnable.

**Common mistakes:**
- Putting counters in the key that never stop growing (the search never ends before the limit).
- Expecting an order of play: `winnable` and `doom` are sorted by plain string order.

- `reachability(start, next, isGoal, limit)`: `winnable` (sorted keys from which a goal key can be reached, goal keys included), `reached` (count of keys reached from `start`), `doom` (`{ from, to }` steps, sorted by `from` then `to`).
- A start from which no goal can be reached gives an empty `winnable` and an empty `doom`.

Not here: the game's own rules for items, visits or money; board spaces (board-model).

## Use it in 10 lines

```ts
import { reachability } from '../kit/reachability/index'

// key = "room|has key"; the door needs the key, the pit is a dead end
const next = (k: string) => ({ 'a|0': ['b|0', 'p|0'], 'b|0': ['a|1'], 'a|1': ['goal|1'], 'p|0': [] } as Record<string, string[]>)[k] ?? []
const r = reachability('a|0', next, (k) => k.startsWith('goal'), 100)
console.log(JSON.stringify(r.doom))
```
