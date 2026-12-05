import { aroundEach, describe, expect, it } from 'vitest';
import { recordScenarioRuns } from '../scenarioRan.ts';

recordScenarioRuns(process.env.KIT_SCENARIO_LOG as string, /\bSC-\d{3}\b/);

describe('SC-001 outer', () => {
  describe('inner', () => {
    it('SC-001 SC-002 passes', () => expect(1).toBe(1));
  });
});
it('SC-003 uses the test context', ({ expect: localExpect }) => localExpect(1).toBe(1));
let retryWithAssertion = false;
it('SC-004 retries with an assertion', { retry: 1 }, () => {
  const ready = retryWithAssertion;
  retryWithAssertion = true;
  expect(ready).toBe(true);
});
let repeated = false;
it('SC-005 repeats', { repeats: 1 }, () => {
  if (!repeated) expect(1).toBe(1);
  repeated = true;
});
it.skip('SC-006 skipped', () => expect(1).toBe(1));
it.fails('SC-007 expected failure', () => expect(1).toBe(2));
it('SC-008 fails', () => expect(1, 'ordinary failure').toBe(2));
it('SC-009 empty pass', () => undefined);
it('SC-010 skips after asserting', ({ skip }) => {
  expect(1).toBe(1);
  skip();
});
describe('teardown', () => {
  aroundEach(async (runTest) => {
    await runTest();
    throw new Error('teardown failure');
  });
  it('SC-011 fails after the body', () => expect(1).toBe(1));
});
it.concurrent('SC-012 concurrent', () => expect(1).toBe(1));
let retryWithoutAssertion = false;
it('SC-013 retries without assertions', { retry: 1 }, ({ expect: localExpect }) => {
  if (retryWithoutAssertion) return;
  retryWithoutAssertion = true;
  localExpect(1).toBe(2);
});
it('SC-014 fails an assertion-count requirement', () => {
  expect.assertions(2);
  expect(1).toBe(1);
});
describe('callback', () => {
  recordScenarioRuns(process.env.KIT_SCENARIO_CALLBACK_LOG as string, (title) => title === 'callback > maps identifiers' ? ['custom', 'custom'] : []);
  it('maps identifiers', () => expect(1).toBe(1));
});
