import { afterEach, aroundEach, beforeEach, describe, expect, test } from 'vitest';

describe('afterEach assertion', () => {
  afterEach(() => { expect(1).toBe(1); });
  test('SC-301 empty test body', () => undefined);
});

test('SC-303 asserts in the test body', () => { expect(1).toBe(1); });
test('SC-304 asserts only after the test has finished', ({ onTestFinished }) => {
  onTestFinished(() => { expect(1).toBe(1); });
});

describe('test context in hooks', () => {
  beforeEach(async ({ expect: localExpect }) => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    localExpect(1).toBe(1);
  });
  beforeEach(() => { expect(1).toBe(1); });
  afterEach(({ expect: localExpect }) => { localExpect(1).toBe(1); });
  test('SC-305 empty test body', () => undefined);
  test('SC-307 body with local expect', ({ expect: localExpect }) => localExpect(1).toBe(1));
});

describe('aroundEach teardown assertion', () => {
  aroundEach(async (runTest) => {
    await runTest();
    expect(1).toBe(1);
  });
  test('SC-306 empty test body', () => undefined);
});
