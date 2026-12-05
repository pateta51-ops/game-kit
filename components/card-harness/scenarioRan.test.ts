import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { clearScenarioLog, readScenarioLog } from './scenarioLog.ts';

const dir = mkdtempSync(join(tmpdir(), 'scenario-ran-'));
const log = join(dir, 'scenario.jsonl');
const callbackLog = join(dir, 'callback.jsonl');
const root = fileURLToPath(new URL('../../', import.meta.url));
const file = 'components/card-harness/fixtures/scenarioRan.fixture.ts';
let result: ReturnType<typeof runFixture>;

function runFixture(fixture = file, setupFiles: string[] = [], hooks: 'stack' | 'list' | 'parallel' = 'stack') {
  const config = join(dir, 'vitest.config.mjs');
  writeFileSync(config, `export default ${JSON.stringify({ root, test: { include: [fixture], setupFiles, sequence: { hooks } } })}`);
  return spawnSync(process.execPath, [join(root, 'node_modules/vitest/vitest.mjs'), 'run', '--config', config], {
    cwd: root, env: { ...process.env, KIT_SCENARIO_LOG: log, KIT_SCENARIO_CALLBACK_LOG: callbackLog }, encoding: 'utf8',
  });
}

beforeAll(() => { result = runFixture(); });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

it('records one entry per asserting pass, with IDs from the entire title', () => {
  expect(readScenarioLog(log)).toEqual([
    { file, test: 'SC-001 outer > inner > SC-001 SC-002 passes', ids: ['SC-001', 'SC-002'] },
    { file, test: 'SC-003 uses the test context', ids: ['SC-003'] },
    { file, test: 'SC-004 retries with an assertion', ids: ['SC-004'] },
    { file, test: 'SC-005 repeats', ids: ['SC-005'] },
  ]);
  expect(readScenarioLog(callbackLog)).toEqual([
    { file, test: 'callback > maps identifiers', ids: ['custom'] },
  ]);
});

it('omits skipped, expected-fail, failing and zero-assertion tests', () => {
  expect(result.status, result.stderr).toBe(1);
  expect(result.stderr).toContain('ordinary failure');
  expect(result.stderr).toContain('teardown failure');
  expect(result.stderr).toContain('expected number of assertions to be 2, but got 1');
  expect(readScenarioLog(log).flatMap(({ ids }) => ids)).toEqual(['SC-001', 'SC-002', 'SC-003', 'SC-004', 'SC-005']);
});

it('refuses concurrent tests rather than attributing another test’s assertions', () => {
  const run = runSetupFixture('concurrent');
  expect(run.status, run.stderr).toBe(1);
  expect(run.stderr).toMatch(/SC-012 concurrent.*is a concurrent test/);
});

function runSetupFixture(name: string, hooks?: 'stack' | 'list' | 'parallel') {
  clearScenarioLog(log);
  return runFixture(`components/card-harness/fixtures/scenarioRan-${name}.fixture.ts`, ['components/card-harness/fixtures/scenarioRan.setup.ts'], hooks);
}

it('rejects concurrent suites even when their tests are marked serial', () => {
  const run = runSetupFixture('suites');
  expect(run.status, run.stderr).toBe(1);
  expect(run.stderr).toMatch(/first suite.*is a concurrent suite/);
  expect(() => readScenarioLog(log)).toThrow(/is missing/);
});

it('fails the run for an expected-failure concurrent test', () => {
  const run = runSetupFixture('fails');
  expect(run.status, run.stderr).toBe(1);
  expect(run.stderr).toMatch(/SC-201 expected failure concurrent.*is a concurrent test/);
  expect(() => readScenarioLog(log)).toThrow(/is missing/);
});

it.for(['stack', 'list', 'parallel'] as const)('credits the test body alone with %s hooks', (hooks) => {
  const run = runSetupFixture('hooks', hooks);
  expect(run.status, run.stderr).toBe(0);
  expect(readScenarioLog(log).flatMap(({ ids }) => ids)).toEqual(['SC-303', 'SC-307']);
});

it('clears a stale log before launch and refuses to read it as fresh evidence', () => {
  const stale = join(dir, 'stale.jsonl');
  writeFileSync(stale, '{"file":"t.test.ts","test":"SC-099","ids":["SC-099"]}\n');
  clearScenarioLog(stale);
  expect(() => readScenarioLog(stale)).toThrow(/scenario run log .* is missing/);
});
