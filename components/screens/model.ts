export type Option = { value: string; label: string };
export type SetupSpec = {
  seats?: { min: number; max: number; count?: number; kinds: Option[]; names?: boolean };
  scenarios?: Option[];
  difficulties?: Option[];
  many?: { key: string; label: string; options: Option[]; min?: number; max?: number; default?: string[] }[];
  extra?: { key: string; label: string; options: Option[]; default?: string }[];
  locks?: (setup: Setup) => SetupLock[];
};
export type SetupLock = { field: string; value?: string; among?: string[]; reason: string };
export type Setup = { seats: { kind: string; name?: string }[]; scenario?: string; difficulty?: string; [extra: string]: unknown };

export type Field = { key: string; label: string; options: Option[]; many?: { min: number; max: number } };
const core = ['seats', 'scenario', 'difficulty'];

export function defaultSetup(spec: SetupSpec): Setup {
  const sp = spec.seats;
  const n = sp ? Math.min(sp.max, Math.max(sp.min, sp.count ?? sp.min)) : 0;
  const s: Setup = { seats: Array.from({ length: n }, () => ({ kind: sp?.kinds[0]?.value ?? '' })) };
  if (spec.scenarios) s.scenario = spec.scenarios[0]?.value ?? '';
  if (spec.difficulties) s.difficulty = spec.difficulties[0]?.value ?? '';
  for (const e of spec.extra ?? []) if (!core.includes(e.key)) s[e.key] = e.default ?? e.options[0]?.value ?? '';
  for (const e of spec.many ?? []) if (!core.includes(e.key)) s[e.key] = e.default ?? e.options.slice(0, e.min ?? 0).map((o) => o.value);
  return s;
}

const warned = new Set<string>();
const warn = (m: string) => { if (!warned.has(m)) { warned.add(m); console.warn(m); } };

export function setupLocks(spec: SetupSpec, setup: Setup): SetupLock[] {
  const all = (spec.locks?.(setup) ?? []).filter((l) => l.field !== 'seats' && l.among?.length !== 0);
  const manyKeys = (spec.many ?? []).map((m) => m.key);
  return all.filter((l) => {
    if (manyKeys.includes(l.field)) { warn(`setupLocks: lock on select-many field "${l.field}" ignored`); return false; }
    const v = l.among && all.find((x) => x.field === l.field && x.value !== undefined);
    if (v && !l.among!.includes(v.value!)) { warn(`setupLocks: "among" lock on "${l.field}" excludes its fixed value; the fixed value wins`); return false; }
    return true;
  });
}

export function fitSetup(spec: SetupSpec, setup: Setup): Setup {
  let n = setup;
  for (let i = 0; i < 8; i += 1) {
    let next = n;
    for (const l of setupLocks(spec, next)) {
      const v = l.value ?? (l.among && !l.among.includes(String(next[l.field])) ? l.among[0] : next[l.field]);
      if (v !== next[l.field]) next = { ...next, [l.field]: v };
    }
    if (next === n) break;
    n = next;
  }
  return n;
}

export function validateSetup(spec: SetupSpec, setup: Setup): string[] {
  const err: string[] = [];
  const bad = () => setupLocks(spec, setup).filter((l) => (l.value !== undefined && setup[l.field] !== l.value) || (l.among !== undefined && !l.among.includes(String(setup[l.field])))).map((l) => l.field);
  const has = (o: Option[], v: unknown) => o.some((x) => x.value === v);
  const n = setup.seats?.length ?? 0;
  if (spec.seats) {
    if (n < spec.seats.min || n > spec.seats.max) err.push('seats');
    else if (setup.seats.some((s) => !has(spec.seats!.kinds, s.kind))) err.push('seat-kind');
  }
  if (spec.scenarios && !has(spec.scenarios, setup.scenario)) err.push('scenario');
  if (spec.difficulties && !has(spec.difficulties, setup.difficulty)) err.push('difficulty');
  for (const e of spec.extra ?? []) if (!core.includes(e.key) && !has(e.options, setup[e.key])) err.push(e.key);
  for (const e of spec.many ?? []) {
    const v = setup[e.key];
    if (core.includes(e.key)) continue;
    if (!Array.isArray(v) || new Set(v).size !== v.length || v.some((x) => !has(e.options, x)) || v.length < (e.min ?? 0) || v.length > (e.max ?? e.options.length)) err.push(e.key);
  }
  for (const f of bad()) if (!err.includes(f)) err.push(f);
  return err;
}
export const defaultWords = { start: 'Start', seats: 'Players', seat: 'Seat', name: 'Name', scenario: 'Scenario', difficulty: 'Difficulty', invalid: 'Check the set-up' };
export type Words = typeof defaultWords;
