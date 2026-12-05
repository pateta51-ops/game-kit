import { expect, test } from 'vitest';

test.fails.concurrent('SC-201 expected failure concurrent', () => { throw new Error('body should not run'); });
test('SC-202 serial control', () => expect(1).toBe(1));
