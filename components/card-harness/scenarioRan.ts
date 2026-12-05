import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, relative } from 'node:path';
import { afterAll, beforeEach, expect, type TestContext } from 'vitest';
import type { ScenarioRunRecord } from './scenarioLog.ts';

// Reading an unused context expect would change which assertion state Vitest validates.
const localAssertions = (ctx: TestContext): number =>
  '_local' in ctx && ctx._local === true ? ctx.expect.getState().assertionCalls : 0;

function fullTitle(task: TestContext['task']): string {
  const names = [task.name];
  for (let suite = task.suite; suite && suite !== task.file; suite = suite.suite) names.push(suite.name);
  return names.reverse().join(' > ');
}

export function recordScenarioRuns(log: string, extract: RegExp | ((title: string) => readonly string[])): void {
  let idsIn: (title: string) => readonly string[];
  if (typeof extract === 'function') idsIn = extract;
  else {
    const pattern = new RegExp(extract.source, extract.global ? extract.flags : `${extract.flags}g`);
    idsIn = (title) => title.match(pattern) ?? [];
  }
  const asserting = new Map<TestContext['task'], Set<number>>();
  beforeEach((ctx) => {
    const { task } = ctx;
    if (task.concurrent === true) throw new Error(`recordScenarioRuns: "${task.name}" is a concurrent test; scenario assertion counts require sequential tests`);
    const before = localAssertions(ctx);
    ctx.onTestFinished(() => {
      // Vitest appends the current attempt's final result after this hook.
      const index = task.result?.attempts?.length ?? 0;
      if (expect.getState().assertionCalls > 0 || localAssertions(ctx) > before) {
        const attempts = asserting.get(task) ?? new Set<number>();
        attempts.add(index);
        asserting.set(task, attempts);
      } else asserting.get(task)?.delete(index);
    });
  });
  afterAll(() => {
    for (const [task, attempts] of asserting) {
      const { result } = task;
      if (result?.state !== 'pass' || task.fails === true) continue;
      const passedWithAssertions = result.attempts?.some((attempt, index) => attempt.state === 'pass' && attempts.has(index)) ?? attempts.size > 0;
      if (!passedWithAssertions) continue;
      const test = fullTitle(task);
      const ids = [...new Set(idsIn(test))];
      if (ids.length === 0) continue;
      const file = relative(process.cwd(), task.file.filepath).replace(/\\/g, '/');
      const record: ScenarioRunRecord = { file, test, ids };
      mkdirSync(dirname(log), { recursive: true });
      appendFileSync(log, `${JSON.stringify(record)}\n`);
    }
  });
}
