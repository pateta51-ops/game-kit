Grow face-up card rows, check their triggers after each addition, and pay icon costs by discarding cards.

## Rules for agents

- Define rows in `newZones` with `seen: 'all'`. Use `seatZone` for personal rows and pass shared rows through `relatedRows` for checks and `rows` for payment.
- Install `rowHandlers(config)` and queue `addRowCard` or `refillRow` tasks with `ctx.then` in the order they should run. Add from a deck or by physical card id (move if already in a zone, place otherwise). `refillRow` stops at the requested size, an empty deck, or a held trigger. Call `clearRow` on the draft, supplying the rows and destination. It moves cards to the top in reading order and returns the moved ids.
- Count tag or icon occurrences with `field`, `value`, `atLeast` and optional `atMost` and `class`. Compose with `all` or `any`, or name a game predicate with `predicate`. React to all matching rule ids in `checked` after every addition.
- Have `window` return an occurrence kind only when a response is available. Install engine-core `timingHandlers`, handle that kind in its `before` hook and use a no-op `happen` for that kind. The occurrence keys `source` and `target` carry the row and added card. The subsequent check reads the current row after responses resolve.
- Use `payments` as the options of a single-pick prompt with the `PayCost` widget. Each option carries one deterministic icon assignment per payer set. Supply game labels in the prompt look, the activation card id as `target`, and forbidden icons in `neverPays`. Row cards and ordinary extras supply one icon each. Second-zone cards supply up to `max`, using each printed icon occurrence at most once. A `whole` extra pays all of a single-kind cost by itself.
- For a card-language effect, use a game custom verb. `choosePayment` expects ways defined as card-language steps. In the custom verb’s `run`, ask with the `PaymentOption[]` returned by `payments` and pass them directly to prompt-host’s `PayCost` widget. In `resume`, call `pay` with the picked id.
- Rebuild the payment spec from current state on answer and pass the picked id to `pay`. Supply only currently available extras with unique ids distinct from card ids, and spend them with the synchronous `spend` callback on the draft. Only specs with `spend` can offer extra payers. Use `canSpend` to validate extras together when they share a resource. Continue the effect only on success. Deck exhaustion, rewards and responses remain game rules.

- `predicates` maps game-owned predicate names to the checks named by row triggers.

<!-- prettier-ignore-start -->

## Use it in 10 lines

```ts
import { cardsIn, newZones } from '../kit/card-zones/index.ts';
import { pay, payments } from '../kit/discard-row/index.ts';

const s = { zones: newZones({ row: { seen: 'all', cards: ['target', 'payer'] }, discard: { seen: 'all' } }) };
const spec = { rows: ['row'], discard: 'discard', target: 'target', icons: () => ['x'] };
const options = payments(s, ['x'], spec);
export const paid = pay(s, ['x'], spec, options[0]!.id);
export const discarded = cardsIn(s, 'discard');
```

<!-- prettier-ignore-end -->
