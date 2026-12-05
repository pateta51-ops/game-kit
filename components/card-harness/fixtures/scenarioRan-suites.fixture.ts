import { describe, expect, test } from 'vitest';

function signal() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

const emptyStarted = signal();
const otherAsserted = signal();

describe.concurrent('first suite', () => {
  test('SC-401 empty serial test', { concurrent: false }, async () => {
    emptyStarted.resolve();
    await otherAsserted.promise;
  });
});

describe.concurrent('second suite', () => {
  test('SC-402 asserting serial test', { concurrent: false }, async () => {
    await emptyStarted.promise;
    expect(1).toBe(1);
    otherAsserted.resolve();
  });
});
