// The guarded task loop (ported from Warp's Edge core/runner.ts). `run` pops tasks off the LIFO
// stack and executes them until the stack is empty, a prompt is open, or the game is over. A runaway loop (a handler that
// keeps scheduling itself) aborts with an EngineBugError instead of hanging the tab or a simulation.
import { draftOf, setHandlerBase } from './ctx.ts';
import type { Draft } from './draft.ts';
import { EngineBugError } from './errors.ts';
import type { Ctx, GameTypes, HandlerTable, KernelState } from './types.ts';

/** Tasks executed in one `applyAction` before the runner gives up. */
export const MAX_TASKS_PER_ACTION = 50_000;

/** `run`. A task whose kind has no handler is an engine bug. A trial can leave the existing stack below `stackFloor`. */
export function run<G extends GameTypes>(ctx: Ctx<G>, table: HandlerTable<G>, stackFloor = 0): void {
  const s = draftOf(ctx) as Draft<KernelState>;
  let executed = 0;
  while (s.prompt === null && s.stack.length > stackFloor && s.result === null) {
    const task = s.stack.pop() as G['task'];
    const handler = table[task.kind];
    if (handler === undefined) throw new EngineBugError(`no handler for task kind "${task.kind}"`);
    setHandlerBase(ctx, s.stack.length);
    handler(ctx, task);
    executed += 1;
    if (executed > MAX_TASKS_PER_ACTION) {
      throw new EngineBugError(
        `runaway task loop: more than ${String(MAX_TASKS_PER_ACTION)} tasks in one action`,
      );
    }
  }
  setHandlerBase(ctx, -1);
  // once the game is over no task and no prompt remain
  if (s.result !== null) {
    s.stack = [];
    s.prompt = null;
  }
}
