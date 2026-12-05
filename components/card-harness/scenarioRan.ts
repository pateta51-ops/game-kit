import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, relative } from 'node:path';
import { afterAll, expect, TestRunner, type RunnerTestSuite, type TestContext } from 'vitest';
import type { ScenarioRunRecord } from './scenarioLog.ts';

// Reading an unused context expect would change which assertion state Vitest validates.
const localAssertions = (ctx: TestContext): number =>
  '_local' in ctx && ctx._local === true ? ctx.expect.getState().assertionCalls : 0;

type AttemptEvidence = Map<TestContext['task'], Set<number>>;

function trackBodyAssertions(suite: RunnerTestSuite, asserting: AttemptEvidence): void {
  for (const task of suite.tasks) {
    if (task.mode === 'skip' || task.mode === 'todo') continue;
    if (task.concurrent === true) throw new Error(`recordScenarioRuns: "${task.name}" is a concurrent ${task.type}; run scenario tests and suites sequentially`);
    if (task.type === 'suite') trackBodyAssertions(task, asserting);
  }

  const { beforeEach, afterEach } = TestRunner.getSuiteHooks(suite);
  const leaf = (ctx: TestContext) => (ctx.task.suite ?? ctx.task.file) === suite;
  const pending = new WeakMap<TestContext['task'], number>();
  const baselines = new WeakMap<TestContext['task'], number>();
  const count = (ctx: TestContext) => expect.getState().assertionCalls + localAssertions(ctx);
  const setupDone = (ctx: TestContext) => {
    const { task } = ctx;
    const remaining = (pending.get(task) ?? beforeEach.length) - 1;
    if (remaining === 0) baselines.set(task, count(ctx));
    else pending.set(task, remaining);
  };

  // Capture the baseline after the leaf suite's last setup hook settles, even with parallel hooks.
  if (beforeEach.length === 0) beforeEach.push((ctx) => { if (leaf(ctx)) setupDone(ctx); });
  else beforeEach.forEach((hook, index) => {
    beforeEach[index] = Object.assign(async (...args: Parameters<typeof hook>) => {
      try {
        return await hook(...args);
      } finally {
        if (leaf(args[0])) setupDone(args[0]);
      }
    }, hook);
  });

  const bodyDone = (ctx: TestContext) => {
    if (!leaf(ctx)) return;
    const { task } = ctx;
    pending.delete(task);
    const before = baselines.get(task);
    baselines.delete(task);
    if (before === undefined || count(ctx) <= before) return;
    // Vitest appends the current attempt's final result after teardown.
    const attempts = asserting.get(task) ?? new Set<number>();
    attempts.add(task.result?.attempts?.length ?? 0);
    asserting.set(task, attempts);
  };
  // The first marker runs before user teardown in both stack and registration order.
  afterEach.unshift(bodyDone);
  afterEach.push(bodyDone);
}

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
  const asserting: AttemptEvidence = new Map();
  TestRunner.getCurrentSuite().on('beforeAll', (suite) => trackBodyAssertions(suite, asserting));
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
