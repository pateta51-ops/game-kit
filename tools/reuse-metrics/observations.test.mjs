import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { afterAll, describe, expect, it } from 'vitest';
import { measureGame } from './report.mjs';

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-observations-'));
afterAll(() => fs.rmSync(temporary, { recursive: true, force: true }));
const command = path.join(import.meta.dirname, 'observations.mjs');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
let sequence = 0;
function fixture({ empty = false, offset = 0 } = {}) {
  const id = String(++sequence), dir = path.join(temporary, id);
  fs.mkdirSync(dir);
  const identity = { projectId: 'synthetic-project', observationId: 'synthetic-observation-' + id };
  const start = new Date(Date.UTC(2026, 0, 1 + offset, 10)).toISOString();
  const end = new Date(Date.UTC(2026, 0, 1 + offset, 11)).toISOString();
  const time = minutes => new Date(Date.parse(start) + minutes * 60_000).toISOString();
  const write = (name, data) => { const bytes = JSON.stringify(data); fs.writeFileSync(path.join(dir, name), bytes); return { file: name, sha256: digest(bytes) }; };
  const protocol = { version: 1, id: 'synthetic-task-v1', identity, preparedAt: time(-10), start, workerId: 'worker-one',
    scope: 'Add a supported record and setup variation.', playable: 'Execute a human action and automatic response.',
    quality: 'Independently check rules, refusals, saves and simulation.', countingMethod: 'normalized-records-v1' };
  const protocolRef = write('protocol.json', protocol);
  const common = { version: 1, identity, sourceRevision: 'a'.repeat(40), kitRevision: 'b'.repeat(40), protocolSha256: protocolRef.sha256, window: { start, end } };
  const usage = { ...common, recordId: 'usage-' + id, kind: 'usage', at: time(1), inputIncludesCached: true,
    values: { inputTokens: 120, cachedInputTokens: 30, outputTokens: 20, costUsd: 1.25 } };
  const development = { ...common, recordId: 'development-' + id, kind: 'development-log',
    ciAttempts: [{ runId: 'run-' + id, attempt: 1, conclusion: 'failure', at: time(2) }, { runId: 'run-' + id, attempt: 2, conclusion: 'success', at: time(3) }],
    interventions: [{ id: 'intervention-' + id, at: time(4) }] };
  const review = { ...common, recordId: 'review-' + id, kind: 'endpoint-review', at: end, reviewerId: 'reviewer-two',
    playable: { status: 'accepted', at: time(10) }, quality: 'accepted', ruleDefects: ['defect-' + id] };
  const manifest = { version: 1, identity, sourceRevision: common.sourceRevision, kitRevision: common.kitRevision,
    window: common.window, protocol: protocolRef, records: empty ? [] : [write('usage.json', usage), write('development.json', development), write('review.json', review)] };
  const file = path.join(dir, 'observation.json');
  const save = () => fs.writeFileSync(file, JSON.stringify(manifest));
  const replace = (name, data) => { const index = manifest.records.findIndex(record => record.file === name); manifest.records[index] = write(name, data); save(); };
  save();
  return { file, dir, manifest, common, protocol, usage, development, review, write, save, replace, time };
}
const run = (...args) => spawnSync(process.execPath, [command, ...args], { encoding: 'utf8' });
const rejected = (result, message) => {
  expect(result.status, result.stdout + result.stderr).toBe(1);
  expect(result.stdout).toBe('');
  expect(result.stderr).toContain(message);
};
const read = file => { const result = run(file); expect(result.status, result.stderr).toBe(0); return JSON.parse(result.stdout).observations[0]; };

describe('record-traced development observations', () => {
  it('derives quantities from actual digest-bound record bytes and exports compatible legacy telemetry', () => {
    const f = fixture();
    const result = read(f.file);
    expect(result.telemetry.inputTokens).toMatchObject({ kind: 'measured', value: 120, evidenceStatus: 'record-traced', trace: { method: 'sum-total-input-including-cache' } });
    expect(result.telemetry.cachedInputTokens.value).toBe(30);
    expect(result.telemetry.minutesToPlayable.value).toBe(10);
    expect(result.telemetry.failedCiRuns.value).toBe(1);
    expect(result.telemetry.ruleDefects.value).toBe(1);
    expect(result.supplemental.ciAttempts.value).toBe(2);
    expect(result.supplemental.interventions.value).toBe(1);
    for (const metric of Object.values(result.telemetry)) {
      expect(metric.trace.records.length).toBeGreaterThan(0);
      for (const source of metric.trace.records) expect(source.sha256).toMatch(/^[a-f0-9]{64}$/);
    }
    fs.mkdirSync(path.join(f.dir, 'kit'));
    fs.writeFileSync(path.join(f.dir, 'kit/kit.lock.json'), JSON.stringify({ commit: f.common.kitRevision, components: {} }));
    expect(measureGame(f.dir, result.legacyTelemetry).telemetry.inputTokens.value).toBe(120);
    expect(JSON.stringify(result)).not.toContain(f.dir);
    expect(result.outcome.status).toBe('accepted');
    expect(result.recordIntegrity).toBe('matched');
  });

  it('keeps absent raw usage, cost, endpoints and baseline unmeasured', () => {
    const f = fixture({ empty: true });
    const result = run(f.file), report = JSON.parse(result.stdout);
    expect(result.status).toBe(0);
    expect(report.observations[0].status).toBe('unmeasured');
    expect(report.observations[0].telemetry.inputTokens.kind).toBe('missing');
    expect(report.observations[0].telemetry.costUsd.kind).toBe('missing');
    expect(report.observations[0].outcome.status).toBe('not-assessed');
    expect(report.comparison).toMatchObject({ status: 'missing-baseline', differences: {} });
  });

  it('preserves estimates and inferences without promoting provenance labels to record traces', () => {
    const f = fixture({ empty: true });
    f.manifest.metrics = { costUsd: { kind: 'estimated', value: 2, provenance: 'synthetic-estimate' }, ruleDefects: { kind: 'inferred', value: 1, provenance: 'synthetic-inference' } };
    f.save();
    const result = read(f.file);
    expect(result.telemetry.costUsd).toMatchObject({ kind: 'estimated', value: 2, evidenceStatus: 'operator-reported' });
    expect(result.telemetry.ruleDefects.kind).toBe('inferred');
    f.manifest.metrics.inputTokens = { kind: 'measured', value: 100, provenance: 'unsupported-label' };
    f.save();
    rejected(run(f.file), 'measured values must come from source records');
  });

  it.each(['digest', 'revision', 'window', 'protocol', 'cached', 'unsafe'])('rejects %s mismatch before emitting measurements', kind => {
    const f = fixture();
    if (kind === 'digest') fs.appendFileSync(path.join(f.dir, 'usage.json'), ' ');
    if (kind === 'revision') f.usage.sourceRevision = 'c'.repeat(40);
    if (kind === 'window') f.usage.at = f.time(-1);
    if (kind === 'protocol') f.usage.protocolSha256 = '0'.repeat(64);
    if (kind === 'cached') f.usage.values.cachedInputTokens = 121;
    if (kind === 'unsafe') f.usage.values.inputTokens = Number.MAX_SAFE_INTEGER + 1;
    if (kind !== 'digest') f.replace('usage.json', f.usage);
    rejected(run(f.file), kind === 'digest' ? 'digest mismatch' : kind === 'cached' ? 'cached input exceeds total' : kind === 'unsafe' ? 'unsafe or invalid' : 'mismatch');
  });

  it('rejects repeated observations, source records, CI attempts and unsafe aggregates', () => {
    const f = fixture();
    rejected(run(f.file, f.file), 'duplicate observation');
    f.manifest.records.push(f.manifest.records[0]); f.save();
    rejected(run(f.file), 'duplicate source record');
    f.manifest.records.pop();
    f.development.ciAttempts.push(f.development.ciAttempts[0]); f.replace('development.json', f.development);
    rejected(run(f.file), 'duplicate CI attempt');
    f.development.ciAttempts.pop(); f.replace('development.json', f.development);
    f.usage.values.inputTokens = Number.MAX_SAFE_INTEGER; f.replace('usage.json', f.usage);
    f.manifest.records.push(f.write('second-usage.json', { ...f.usage, recordId: 'another-record', values: { inputTokens: 1 } })); f.save();
    rejected(run(f.file), 'unsafe or invalid');
  });

  it('requires a predeclared protocol and independent playable outcome', () => {
    const f = fixture();
    f.review.reviewerId = f.protocol.workerId; f.replace('review.json', f.review);
    rejected(run(f.file), 'independent reviewer');
    f.review.reviewerId = 'reviewer-two'; f.review.quality = 'rejected'; f.replace('review.json', f.review);
    const result = read(f.file);
    expect(result.outcome.status).toBe('rejected');
    expect(result.telemetry.minutesToPlayable.kind).toBe('missing');
    f.review.playable.status = 'rejected'; f.review.playable.at = f.time(-1); f.replace('review.json', f.review);
    rejected(run(f.file), 'source/task-window mismatch');
    f.review.playable.at = f.time(10); f.replace('review.json', f.review);
    f.protocol.preparedAt = f.time(1); f.manifest.protocol = f.write('protocol.json', f.protocol); f.save();
    rejected(run(f.file), 'before task start');
  });

  it('compares only independent accepted observations with the same scope and methods', () => {
    const current = fixture(), baseline = fixture({ offset: 1 });
    baseline.usage.values.inputTokens = 150; baseline.replace('usage.json', baseline.usage);
    const comparison = JSON.parse(run(current.file, '--baseline', baseline.file).stdout).comparison;
    expect(comparison).toMatchObject({ status: 'comparable', differences: { inputTokens: 30 }, causalSavings: 'not-established' });
    baseline.protocol.scope = 'A different task.';
    baseline.manifest.protocol = baseline.write('protocol.json', baseline.protocol);
    for (const [name, record] of [['usage.json', baseline.usage], ['development.json', baseline.development], ['review.json', baseline.review]]) {
      record.protocolSha256 = baseline.manifest.protocol.sha256; baseline.replace(name, record);
    }
    const incompatible = JSON.parse(run(current.file, '--baseline', baseline.file).stdout).comparison;
    expect(incompatible).toMatchObject({ status: 'incompatible-protocol', differences: {} });
  });

  it('leaves incomplete usage quantities missing and refuses aliased records', () => {
    const f = fixture();
    f.manifest.records.push(f.write('partial-usage.json', { ...f.usage, recordId: 'partial-usage', values: { inputTokens: 10 } })); f.save();
    const result = read(f.file);
    expect(result.telemetry.inputTokens.value).toBe(130);
    expect(result.telemetry.cachedInputTokens.kind).toBe('missing');
    expect(result.telemetry.costUsd.kind).toBe('missing');
    fs.linkSync(path.join(f.dir, 'usage.json'), path.join(f.dir, 'alias.json'));
    rejected(run(f.file), 'unaliased local file');
  });

  it('keeps a no-kit baseline distinct from the legacy locked-game projection', () => {
    const f = fixture();
    f.manifest.kitRevision = 'none';
    for (const [name, record] of [['usage.json', f.usage], ['development.json', f.development], ['review.json', f.review]]) {
      record.kitRevision = 'none'; f.replace(name, record);
    }
    expect(read(f.file).legacyTelemetry).toBe(null);
    const current = fixture({ offset: 1 });
    expect(JSON.parse(run(current.file, '--baseline', f.file).stdout).comparison.status).toBe('comparable');
    f.review.quality = 'not-assessed'; f.replace('review.json', f.review);
    expect(JSON.parse(run(current.file, '--baseline', f.file).stdout).comparison).toMatchObject({ status: 'unaccepted-outcome', differences: {} });
  });
});

const controls = () => ({ model: 'synthetic-model', reasoningEffort: 'high', modelConfigSha256: 'c'.repeat(64), startingState: 'd'.repeat(40), acceptanceSha256: 'e'.repeat(64) });
function setControls(f, value) {
  f.protocol.controls = value;
  f.manifest.protocol = f.write('protocol.json', f.protocol);
  f.common.protocolSha256 = f.manifest.protocol.sha256;
  for (const ref of [...f.manifest.records]) {
    const record = JSON.parse(fs.readFileSync(path.join(f.dir, ref.file), 'utf8'));
    record.protocolSha256 = f.manifest.protocol.sha256;
    f.replace(ref.file, record);
  }
  for (const record of [f.usage, f.development, f.review]) record.protocolSha256 = f.manifest.protocol.sha256;
  f.save();
}
function addEffort(f, value, suffix = 'one') {
  const record = { ...f.common, recordId: f.common.identity.observationId + '-effort-' + suffix, kind: 'effort-log', ...value };
  f.manifest.records.push(f.write('effort-' + suffix + '.json', record)); f.save();
  return record;
}
const interval = (f, id, from, to) => ({ id, start: f.time(from), end: f.time(to) });

describe('K897 optional controls and effort observations', () => {
  it('matches explicitly declared experimental controls and reports one-pair differences without causal claims', () => {
    const current = fixture(), baseline = fixture({ offset: 1 });
    setControls(current, controls()); setControls(baseline, controls());
    baseline.usage.values.inputTokens = 150; baseline.replace('usage.json', baseline.usage);
    const result = run(current.file, '--baseline', baseline.file);
    expect(result.status, result.stderr).toBe(0);
    const comparison = JSON.parse(result.stdout).comparison;
    expect(comparison).toMatchObject({ status: 'comparable', controlStatus: 'matching-declarations', sampleSize: { current: 1, baseline: 1 },
      differences: { inputTokens: 30 }, relativeDifferences: { inputTokens: 0.2 }, causalSavings: 'not-established' });
    expect(read(current.file).protocol.controls).toEqual(controls());
  });

  it.each(Object.keys(controls()))('refuses controlled comparisons when %s differs', field => {
    const current = fixture(), baseline = fixture({ offset: 1 });
    setControls(current, controls());
    const other = controls(); other[field] = field.endsWith('Sha256') ? 'f'.repeat(64) : field === 'startingState' ? 'f'.repeat(40) : 'different';
    setControls(baseline, other);
    const result = run(current.file, '--baseline', baseline.file);
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout).comparison).toMatchObject({ status: 'incompatible-controls', differences: {}, effortDifferences: {} });
  });

  it('does not promote missing or partial controls to controlled comparability; legacy comparisons remain available', () => {
    const current = fixture(), baseline = fixture({ offset: 1 });
    const legacy = run(current.file, '--baseline', baseline.file);
    expect(legacy.status, legacy.stderr).toBe(0);
    expect(JSON.parse(legacy.stdout).comparison).toMatchObject({ status: 'comparable', controlStatus: 'not-supplied' });
    setControls(current, { model: 'synthetic-model' });
    const partial = run(current.file, '--baseline', baseline.file);
    expect(partial.status, partial.stderr).toBe(0);
    expect(JSON.parse(partial.stdout).comparison).toMatchObject({ status: 'incomplete-controls', differences: {} });
  });

  it('keeps absent effort and first-pass evidence unknown in the generated scorecard', () => {
    const f = fixture(), result = read(f.file);
    expect(result.effort.toolCalls.kind).toBe('missing');
    expect(result.effort.activeMinutes.kind).toBe('missing');
    expect(result.scorecard.context.packetTokens.value).toBe(null);
    expect(result.scorecard.implementation.toolCalls.value).toBe(null);
    expect(result.scorecard.firstPassAcceptance.value).toBe(null);
    expect(result.scorecard.verifiedComponentAdoption.value).toBe(null);
    expect(result.scorecard.correctness.status).toBe('accepted');
  });

  it('retains effort estimates as estimates and excludes them from record-traced differences', () => {
    const current = fixture(), baseline = fixture({ offset: 1 });
    for (const f of [current, baseline]) {
      f.manifest.metrics = { packetTokens: { kind: 'estimated', value: 800, provenance: 'character-estimate' } }; f.save();
    }
    const observation = read(current.file);
    expect(observation.effort.packetTokens).toMatchObject({ kind: 'estimated', value: 800, evidenceStatus: 'operator-reported' });
    expect(observation.scorecard.context.packetTokens.kind).toBe('estimated');
    const result = run(current.file, '--baseline', baseline.file);
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout).comparison.effortDifferences).not.toHaveProperty('packetTokens');
    expect(observation.legacyTelemetry.metrics).not.toHaveProperty('packetTokens');
    addEffort(current, { context: { packetTokens: 850 } });
    rejected(run(current.file), 'manual metric conflicts with a record-derived measurement');
  });

  it('derives counters, active time and scoped overhead from opaque records without equating them with wall time', () => {
    const f = fixture();
    f.review.firstPass = true; f.replace('review.json', f.review);
    addEffort(f, { counters: { toolCalls: 2, filesRead: 1, searches: 2, repeatedSearches: 1,
      implementationAttempts: 1, testFailures: 0, humanInterventions: 0 },
    intervals: { activeMinutes: [interval(f, 'active-1', 0, 4), interval(f, 'active-2', 6, 9)],
      reworkMinutes: [interval(f, 'rework-1', 1, 2)], governanceMinutes: [interval(f, 'governance-1', 2, 3)] },
    context: { packetCharacters: 3000, packetTokens: 800 } });
    const result = read(f.file);
    for (const [key, value] of Object.entries({ toolCalls: 2, filesRead: 1, searches: 2, repeatedSearches: 1, implementationAttempts: 1,
      testFailures: 0, humanInterventions: 0, activeMinutes: 7, reworkMinutes: 1, governanceMinutes: 1, packetCharacters: 3000, packetTokens: 800 })) {
      expect(result.effort[key]).toMatchObject({ kind: 'measured', value, evidenceStatus: 'record-traced' });
      expect(result.effort[key].trace.records.length).toBe(1);
    }
    expect(result.telemetry.minutesToPlayable.value).toBe(10);
    expect(result.scorecard.firstPassAcceptance).toMatchObject({ value: true, evidenceStatus: 'record-traced' });
    expect(result.scorecard.governanceOverhead.value).toBe(1);
    expect(result.legacyTelemetry.metrics).not.toHaveProperty('activeMinutes');
    expect(JSON.stringify(result)).not.toContain(f.dir);
  });

  it('preserves explicit zero but keeps partially captured counter totals unknown', () => {
    const f = fixture();
    addEffort(f, { counters: { toolCalls: 0, filesRead: 0 } });
    expect(read(f.file).effort.toolCalls.value).toBe(0);
    addEffort(f, { counters: { toolCalls: 1 } }, 'two');
    const result = read(f.file);
    expect(result.effort.toolCalls.value).toBe(1);
    expect(result.effort.filesRead.kind).toBe('missing');
    expect(result.effort.packetCharacters.kind).toBe('missing');
  });

  it('compares supported effort and leaves a zero baseline relative difference undefined', () => {
    const current = fixture(), baseline = fixture({ offset: 1 });
    addEffort(current, { counters: { toolCalls: 1, humanInterventions: 0 } });
    addEffort(baseline, { counters: { toolCalls: 2, humanInterventions: 0 } });
    const result = run(current.file, '--baseline', baseline.file);
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout).comparison).toMatchObject({ effortDifferences: { toolCalls: 1, humanInterventions: 0 },
      effortRelativeDifferences: { toolCalls: 0.5, humanInterventions: null } });
  });

  it.each([
    ['repeated-exceeds-searches', 'repeated searches exceed or lack searches'],
    ['counter-overflow', 'unsafe or invalid toolCalls'],
    ['overlap', 'overlapping activeMinutes intervals'],
    ['interval-window', 'source/task-window mismatch'],
    ['rework-outside-active', 'reworkMinutes interval is outside recorded active time'],
    ['context-twice', 'initial context must be recorded once'],
    ['fractional-context', 'unsafe or invalid packetTokens'],
    ['unknown-counter', 'unsupported effort counters field'],
    ['invalid-control', 'invalid source revision'],
  ])('rejects %s rather than publishing misleading effort', (kind, reason) => {
    const f = fixture();
    if (kind === 'invalid-control') setControls(f, { ...controls(), startingState: 'unverified-short-ref' });
    else if (kind === 'repeated-exceeds-searches') addEffort(f, { counters: { searches: 1, repeatedSearches: 2 } });
    else if (kind === 'counter-overflow') { addEffort(f, { counters: { toolCalls: Number.MAX_SAFE_INTEGER } }); addEffort(f, { counters: { toolCalls: 1 } }, 'two'); }
    else if (kind === 'overlap') { addEffort(f, { intervals: { activeMinutes: [interval(f, 'one', 1, 5)] } }); addEffort(f, { intervals: { activeMinutes: [interval(f, 'two', 4, 6)] } }, 'two'); }
    else if (kind === 'interval-window') addEffort(f, { intervals: { activeMinutes: [interval(f, 'outside', 0, 61)] } });
    else if (kind === 'rework-outside-active') addEffort(f, { intervals: { activeMinutes: [interval(f, 'active', 0, 4)], reworkMinutes: [interval(f, 'rework', 3, 5)] } });
    else if (kind === 'context-twice') { addEffort(f, { context: { packetCharacters: 3000 } }); addEffort(f, { context: { packetCharacters: 3000 } }, 'two'); }
    else if (kind === 'fractional-context') addEffort(f, { context: { packetTokens: 1.5 } });
    else addEffort(f, { counters: { inventedCounter: 0 } });
    rejected(run(f.file), reason);
  });

  it('rejects a first-pass acceptance claim with a rejected endpoint', () => {
    const f = fixture(); f.review.firstPass = true; f.review.quality = 'rejected'; f.replace('review.json', f.review);
    rejected(run(f.file), 'first-pass acceptance requires an accepted endpoint');
  });
});
