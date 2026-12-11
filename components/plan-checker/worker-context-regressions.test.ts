// K907: runs the Python regression suite for plancheck.py and worker_context.py (test_worker_context.py, synthetic local
// files only) under the kit's own check, so a change to either script is proved here and not only in the planner skill.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { candidates } from './plancheck.ts';

describe('K907 worker-context regression suite (Python)', () => {
  it('test_worker_context.py passes against this folder\'s plancheck.py and worker_context.py', () => {
    const py = candidates(process.env, process.platform)[0] ?? ['python'];
    const result = spawnSync(py[0] ?? 'python', [...py.slice(1), '-X', 'utf8', join(import.meta.dirname, 'test_worker_context.py')], {
      encoding: 'utf-8',
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    });
    expect(result.status, `${result.stdout}${result.stderr}`.slice(-3000)).toBe(0);
  }, 180_000);
});
