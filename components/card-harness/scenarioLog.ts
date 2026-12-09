import { existsSync, readFileSync, rmSync } from 'node:fs';

export interface ScenarioRunRecord {
  readonly file: string;
  readonly test: string;
  readonly ids: readonly string[];
}

export function clearScenarioLog(log: string): void {
  rmSync(log, { force: true });
}

export function readScenarioLog(log: string): ScenarioRunRecord[] {
  if (!existsSync(log)) throw new Error(`scenario run log ${log} is missing: run the tests with recordScenarioRuns first`);
  return readFileSync(log, 'utf8').split('\n').filter((line) => line.trim() !== '').map((line) => JSON.parse(line) as ScenarioRunRecord);
}
