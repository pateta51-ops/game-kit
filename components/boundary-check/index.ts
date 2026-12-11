// Three small checks: a type-level module boundary, a rule-violation list for the screen, a catalogue-wide face-against-behaviour check.

// Text of a file in which every path must NOT be importable; `tsc` reports an unused @ts-expect-error when one becomes importable.
export function boundaryFile(forbidden: string[]): string {
  return forbidden.map((p) => `// @ts-expect-error internal path must stay unimportable\nimport ${JSON.stringify(p)};`).join('\n') + '\nexport {};\n';
}

export interface Violation { rule: string; text: string; links?: { kind: string; id: string }[]; severity?: 'warn' | 'error' }

// The view carries violations; the screen lists them (errors first, same rule + text once) and never blocks the move.
export function violationList(vs: Violation[]): Violation[] {
  const seen = new Set<string>();
  const out = vs.filter((v) => {
    const k = `${v.rule}|${v.text}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const rank = (v: Violation) => (v.severity === 'error' ? 0 : 1);
  return out.map((v, i) => ({ v, i })).sort((a, b) => rank(a.v) - rank(b.v) || a.i - b.i).map((x) => x.v);
}

export interface CatalogueRule<C> { name: string; fails: (card: C) => string | null }

// Every card against every rule; returns "<id>: <rule>: <why>" lines, empty when the catalogue is consistent.
export function catalogueCheck<C>(cards: C[], id: (c: C) => string, rules: CatalogueRule<C>[]): string[] {
  const out: string[] = [];
  for (const c of cards) for (const r of rules) { const why = r.fails(c); if (why) out.push(`${id(c)}: ${r.name}: ${why}`); }
  return out;
}

// K238 (GAPS-3 UI A8): the release ladder (1.0 no animation or sound; 1.1 VFX; 1.2 SFX and music; 1.3 voice). The kit components a game at that release must not import.
const RELEASE_LATER: Record<string, string[]> = {
  '1.0': ['motion-frame', 'effect-library', 'pieces-3d-verbs', 'sound-player', 'voice'],
  '1.1': ['sound-player', 'voice'],
  '1.2': ['voice'],
  '1.3': [],
};
export const releaseForbidden = (release: string): string[] => {
  const f = RELEASE_LATER[release];
  if (!f) throw new Error(`unknown release ${release}; use one of ${Object.keys(RELEASE_LATER).join(', ')}`);
  return f;
};

// The game's `release` field in, its source files (path -> text) in: "<file>: imports kit/<component> (not before release X)" lines, empty when clean.
export function releaseCheck(release: string, files: Record<string, string>): string[] {
  const out: string[] = [];
  const first = (c: string) => Object.keys(RELEASE_LATER).find((r) => !RELEASE_LATER[r]!.includes(c)) ?? '1.3';
  for (const c of releaseForbidden(release)) {
    const re = new RegExp(String.raw`(?:from|import)\s*\(?\s*['"][^'"]*\bkit/${c}(?:/[^'"]*)?['"]`);
    for (const [f, text] of Object.entries(files)) if (re.test(text)) out.push(`${f}: imports kit/${c} (not before release ${first(c)})`);
  }
  return out;
}

type TokKind = 'ident' | 'str' | 'num' | 'regex' | 'punct';
interface Tok { kind: TokKind; text: string; value?: string; line: number; isControlHeaderClose?: boolean; isPostfixNonNull?: boolean }

const REGEX_BEFORE_KEYWORDS = new Set([
  'return', 'throw', 'case', 'default', 'in', 'of', 'instanceof', 'typeof', 'void', 'delete',
  'await', 'yield', 'else', 'do', 'new', 'export',
]);
const CONTROL_PAREN_KW = new Set(['if', 'while', 'for', 'with', 'catch']);
const NON_EXPR_END_KW = new Set([
  ...REGEX_BEFORE_KEYWORDS, 'const', 'let', 'var', 'function', 'class', 'interface', 'type',
  'async', 'static', 'public', 'private', 'protected', 'override', 'abstract', 'declare',
  'extends', 'implements', 'keyof', 'readonly', 'infer',
]);
const MULTI_PUNCT = [
  '!==', '===', '...', '?.', '!=', '==', '=>', '++', '--', '&&', '||', '??', '<=', '>=',
  '+=', '-=', '*=', '/=', '%=', '**',
];

function scanSource(src: string): { tokens: Tok[]; masked: string } {
  const n = src.length;
  let i = 0;
  let line = 1;
  let out = '';
  const tokens: Tok[] = [];
  let canStartRegex = true;
  let braceDepth = 0;
  const templateStack: number[] = [];
  const parenControlStack: boolean[] = [];

  const scanTemplateTail = (startLine: number, hasExpr: boolean) => {
    let val = '';
    while (i < n) {
      const ch = src[i]!;
      if (ch === '\\' && i + 1 < n) {
        const nxt = src[i + 1]!;
        if (nxt === '\n') { line++; out += ' \n'; } else { out += '  '; val += nxt; }
        i += 2;
      } else if (ch === '`') {
        out += '`';
        i++;
        if (!hasExpr) tokens.push({ kind: 'str', text: '`...`', value: val, line: startLine });
        canStartRegex = false;
        return;
      } else if (ch === '$' && src[i + 1] === '{') {
        out += '${';
        i += 2;
        templateStack.push(braceDepth);
        braceDepth++;
        tokens.push({ kind: 'punct', text: '${', line });
        canStartRegex = true;
        return;
      } else {
        if (ch === '\n') { line++; out += '\n'; } else out += ' ';
        val += ch;
        i++;
      }
    }
  };

  while (i < n) {
    const ch = src[i]!;
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      if (ch === '\n') line++;
      out += ch;
      i++;
      continue;
    }
    if (ch === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n' && src[i] !== '\r') { out += ' '; i++; }
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      out += '  ';
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') { line++; out += '\n'; } else out += ' ';
        i++;
      }
      if (i < n) { out += '  '; i += 2; }
      continue;
    }
    if (ch === '/' && canStartRegex) {
      const tokLine = line;
      const start = i;
      out += '/';
      i++;
      let inClass = false;
      while (i < n && src[i] !== '\n' && src[i] !== '\r') {
        const c = src[i]!;
        if (c === '\\') {
          if (i + 1 < n && src[i + 1] !== '\n' && src[i + 1] !== '\r') { out += '  '; i += 2; continue; }
          break;
        }
        if (c === '[') inClass = true;
        else if (c === ']') inClass = false;
        else if (c === '/' && !inClass) { out += '/'; i++; break; }
        out += ' ';
        i++;
      }
      while (i < n && /[a-zA-Z]/.test(src[i]!)) { out += src[i]!; i++; }
      tokens.push({ kind: 'regex', text: src.slice(start, i), line: tokLine });
      canStartRegex = false;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const tokLine = line;
      out += ch;
      i++;
      let val = '';
      while (i < n) {
        const c = src[i]!;
        if (c === '\\' && i + 1 < n) {
          const nxt = src[i + 1]!;
          if (nxt === '\n') { line++; out += ' \n'; } else { out += '  '; val += nxt; }
          i += 2;
        } else if (c === ch) {
          out += ch;
          i++;
          break;
        } else if (c === '\n' || c === '\r') {
          if (c === '\n') line++;
          out += c;
          i++;
          break;
        } else {
          val += c;
          out += ' ';
          i++;
        }
      }
      tokens.push({ kind: 'str', text: ch + val + ch, value: val, line: tokLine });
      canStartRegex = false;
      continue;
    }
    if (ch === '`') {
      const tokLine = line;
      out += '`';
      i++;
      scanTemplateTail(tokLine, false);
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      const start = i;
      i++;
      while (i < n && /[A-Za-z0-9_$]/.test(src[i]!)) i++;
      const word = src.slice(start, i);
      out += word;
      const prev = tokens[tokens.length - 1];
      const afterDot = prev?.kind === 'punct' && (prev.text === '.' || prev.text === '?.');
      tokens.push({ kind: 'ident', text: word, line });
      canStartRegex = !afterDot && REGEX_BEFORE_KEYWORDS.has(word);
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      const start = i;
      i++;
      while (i < n && (/[0-9a-zA-Z_.]/.test(src[i]!) || ((src[i] === '+' || src[i] === '-') && (src[i - 1] === 'e' || src[i - 1] === 'E')))) i++;
      const num = src.slice(start, i);
      out += num;
      tokens.push({ kind: 'num', text: num, line });
      canStartRegex = false;
      continue;
    }
    let punct = ch;
    for (const mp of MULTI_PUNCT) {
      if (mp === '?.' && /[0-9]/.test(src[i + 2] ?? '')) continue;
      if (src.startsWith(mp, i)) { punct = mp; break; }
    }
    if (punct === '}' && templateStack.length > 0 && braceDepth - 1 === templateStack[templateStack.length - 1]) {
      braceDepth--;
      templateStack.pop();
      out += '}';
      i++;
      tokens.push({ kind: 'punct', text: '}', line });
      canStartRegex = false;
      scanTemplateTail(line, true);
      continue;
    }
    out += punct;
    i += punct.length;
    if (punct === '(') {
      const prev = tokens[tokens.length - 1];
      const prev2 = tokens[tokens.length - 2];
      const prev3 = tokens[tokens.length - 3];
      const afterDot = prev2?.kind === 'punct' && (prev2.text === '.' || prev2.text === '?.');
      const isCtrl = !afterDot && prev?.kind === 'ident' && (
        CONTROL_PAREN_KW.has(prev.text) ||
        (prev.text === 'await' && prev2?.kind === 'ident' && prev2.text === 'for' && !(prev3?.kind === 'punct' && (prev3.text === '.' || prev3.text === '?.')))
      );
      parenControlStack.push(isCtrl);
      tokens.push({ kind: 'punct', text: '(', line });
      canStartRegex = true;
    } else if (punct === ')') {
      const isCtrlClose = parenControlStack.pop() ?? false;
      tokens.push({ kind: 'punct', text: ')', line, isControlHeaderClose: isCtrlClose });
      canStartRegex = isCtrlClose;
    } else if (punct === '{') {
      braceDepth++;
      tokens.push({ kind: 'punct', text: '{', line });
      canStartRegex = true;
    } else if (punct === '}') {
      if (braceDepth > 0) braceDepth--;
      tokens.push({ kind: 'punct', text: '}', line });
      canStartRegex = true;
    } else if (punct === '!') {
      const prev = tokens[tokens.length - 1];
      const exprEndPrev = prev !== undefined && (
        (prev.kind === 'ident' && !NON_EXPR_END_KW.has(prev.text)) ||
        (prev.kind === 'punct' && (prev.text === ']' || (prev.text === ')' && !prev.isControlHeaderClose) || (prev.text === '!' && prev.isPostfixNonNull === true)))
      );
      let nextNonWs = i;
      while (nextNonWs < n && (src[nextNonWs] === ' ' || src[nextNonWs] === '\t' || src[nextNonWs] === '\r' || src[nextNonWs] === '\n')) nextNonWs++;
      const nextIsDot = src[nextNonWs] === '.' || (src[nextNonWs] === '?' && src[nextNonWs + 1] === '.');
      const isPostfixNonNull = exprEndPrev && (prev.line === line || nextIsDot);
      tokens.push({ kind: 'punct', text: '!', line, isPostfixNonNull });
      canStartRegex = !isPostfixNonNull;
    } else {
      tokens.push({ kind: 'punct', text: punct, line });
      canStartRegex = punct !== ']' && punct !== '++' && punct !== '--';
    }
  }
  return { tokens, masked: out };
}

const PARENT_SEG = '.' + '.';
const PARENT_PREFIX = PARENT_SEG + '/';

function normalizePosix(p: string): string {
  const stack: string[] = [];
  for (const part of p.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === PARENT_SEG) {
      if (stack.length > 0 && stack[stack.length - 1] !== PARENT_SEG) stack.pop();
      else stack.push(PARENT_SEG);
    } else {
      stack.push(part);
    }
  }
  return stack.join('/');
}

function resolveImportTarget(fromKey: string, spec: string, keyLookup: Map<string, string>): string | null {
  const s = spec.replace(/\\/g, '/');
  if (!(s === '.' || s === PARENT_SEG || s.startsWith('./') || s.startsWith(PARENT_PREFIX))) return null;
  const fromNorm = normalizePosix(fromKey);
  const slash = fromNorm.lastIndexOf('/');
  const dir = slash >= 0 ? fromNorm.slice(0, slash) : '';
  const base = normalizePosix(dir ? `${dir}/${s}` : s);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.mjs`,
  ];
  if (base.endsWith('.js')) candidates.push(`${base.slice(0, -3)}.ts`, `${base.slice(0, -3)}.tsx`);
  if (base.endsWith('.mjs')) candidates.push(`${base.slice(0, -4)}.mts`, `${base.slice(0, -4)}.ts`);
  const idxBase = base ? `${base}/` : '';
  candidates.push(`${idxBase}index.ts`, `${idxBase}index.tsx`, `${idxBase}index.js`, `${idxBase}index.mjs`);
  for (const c of candidates) {
    const hit = keyLookup.get(c);
    if (hit !== undefined) return hit;
  }
  return null;
}

function allNamedTypeOnly(inner: Tok[]): boolean {
  const specs: Tok[][] = [];
  let cur: Tok[] = [];
  for (const t of inner) {
    if (t.kind === 'punct' && t.text === ',') {
      if (cur.length > 0) specs.push(cur);
      cur = [];
    } else {
      cur.push(t);
    }
  }
  if (cur.length > 0) specs.push(cur);
  return specs.length > 0 && specs.every((sp) => sp.length >= 2 && sp[0]?.kind === 'ident' && sp[0].text === 'type' && sp[1]?.text !== 'as');
}

function parseImportExportEdges(tokens: Tok[]): { spec: string; typeOnly: boolean }[] {
  const edges: { spec: string; typeOnly: boolean }[] = [];
  let brace = 0;
  let paren = 0;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (brace === 0 && paren === 0 && t.kind === 'ident' && (t.text === 'import' || t.text === 'export')) {
      const prev = tokens[i - 1];
      if (prev?.kind === 'punct' && (prev.text === '.' || prev.text === '?.')) continue;
      if (t.text === 'import') {
        const nxt = tokens[i + 1];
        if (!nxt) continue;
        if (nxt.kind === 'str' && nxt.value !== undefined) {
          edges.push({ spec: nxt.value, typeOnly: false });
          i++;
          continue;
        }
        if (nxt.kind === 'punct' && (nxt.text === '(' || nxt.text === '.')) continue;
        let j = i + 1;
        let headerType = false;
        if (tokens[j]?.kind === 'ident' && tokens[j]!.text === 'type') {
          const afterType = tokens[j + 1];
          if (afterType && !(afterType.kind === 'ident' && afterType.text === 'from') && !(afterType.kind === 'punct' && afterType.text === ',')) {
            headerType = true;
            j++;
          }
        }
        let hasValueBinding = false;
        let inlineBrace: Tok[] | null = null;
        while (j < tokens.length) {
          const tj = tokens[j]!;
          if (tj.kind === 'punct' && tj.text === ';') break;
          if (tj.kind === 'ident' && tj.text === 'from' && tokens[j + 1]?.kind === 'str') {
            const spec = tokens[j + 1]!.value;
            if (spec !== undefined) {
              const typeOnly = headerType || (!hasValueBinding && inlineBrace !== null && allNamedTypeOnly(inlineBrace));
              edges.push({ spec, typeOnly });
            }
            j++;
            break;
          }
          if (tj.kind === 'punct' && tj.text === '{') {
            const inner: Tok[] = [];
            j++;
            while (j < tokens.length && !(tokens[j]!.kind === 'punct' && tokens[j]!.text === '}')) {
              inner.push(tokens[j]!);
              j++;
            }
            inlineBrace = inner;
          } else if (tj.kind === 'punct' && tj.text === '*') {
            hasValueBinding = true;
            if (tokens[j + 1]?.kind === 'ident' && tokens[j + 1]!.text === 'as' && tokens[j + 2]) j += 2;
          } else if (tj.kind === 'ident') {
            hasValueBinding = true;
          }
          j++;
        }
        i = j;
        continue;
      } else {
        let j = i + 1;
        let headerType = false;
        if (tokens[j]?.kind === 'ident' && tokens[j]!.text === 'type') {
          const afterType = tokens[j + 1];
          if (afterType?.kind === 'punct' && (afterType.text === '{' || afterType.text === '*')) {
            headerType = true;
            j++;
          } else continue;
        }
        const tj = tokens[j];
        if (tj?.kind === 'punct' && tj.text === '*') {
          j++;
          if (tokens[j]?.kind === 'ident' && tokens[j]!.text === 'as' && tokens[j + 1]) j += 2;
          if (tokens[j]?.kind === 'ident' && tokens[j]!.text === 'from' && tokens[j + 1]?.kind === 'str') {
            const spec = tokens[j + 1]!.value;
            if (spec !== undefined) edges.push({ spec, typeOnly: headerType });
            j++;
          }
          i = j;
          continue;
        }
        if (tj?.kind === 'punct' && tj.text === '{') {
          const inner: Tok[] = [];
          j++;
          while (j < tokens.length && !(tokens[j]!.kind === 'punct' && tokens[j]!.text === '}')) {
            inner.push(tokens[j]!);
            j++;
          }
          if (tokens[j]?.kind === 'punct' && tokens[j]!.text === '}' && tokens[j + 1]?.kind === 'ident' && tokens[j + 1]!.text === 'from' && tokens[j + 2]?.kind === 'str') {
            const spec = tokens[j + 2]!.value;
            if (spec !== undefined) {
              const typeOnly = headerType || allNamedTypeOnly(inner);
              edges.push({ spec, typeOnly });
            }
            j += 2;
          }
          i = j;
          continue;
        }
      }
    }
    if (t.kind === 'punct') {
      if (t.text === '{' || t.text === '${') brace++;
      else if (t.text === '}' && brace > 0) brace--;
      else if (t.text === '(') paren++;
      else if (t.text === ')' && paren > 0) paren--;
    }
  }
  return edges;
}

function findCyclePath(start: string, sccSet: Set<string>, adj: Map<string, string[]>): string[] {
  if (sccSet.size === 1) return [start, start];
  const visited = new Set<string>([start]);
  const path = [start];
  let steps = 0;
  const dfs = (u: string): boolean => {
    if (++steps > 1000) return false;
    for (const v of adj.get(u) ?? []) {
      if (!sccSet.has(v)) continue;
      if (v === start && path.length === sccSet.size) {
        path.push(start);
        return true;
      }
      if (!visited.has(v)) {
        visited.add(v);
        path.push(v);
        if (dfs(v)) return true;
        path.pop();
        visited.delete(v);
      }
    }
    return false;
  };
  if (dfs(start)) return path;
  const parent = new Map<string, string>();
  const seen = new Set<string>();
  const queue: string[] = [];
  for (const v of adj.get(start) ?? []) {
    if (!sccSet.has(v)) continue;
    if (v === start) return [start, start];
    seen.add(v);
    parent.set(v, start);
    queue.push(v);
  }
  for (let head = 0; head < queue.length; head++) {
    const u = queue[head]!;
    for (const v of adj.get(u) ?? []) {
      if (!sccSet.has(v)) continue;
      if (v === start) {
        const rev = [start];
        for (let cur: string | undefined = u; cur !== undefined; cur = parent.get(cur)) rev.push(cur);
        return rev.reverse();
      }
      if (!seen.has(v)) {
        seen.add(v);
        parent.set(v, u);
        queue.push(v);
      }
    }
  }
  return [start, start];
}

// K910: Tarjan SCC cycle detection on relative imports/re-exports; ignores type-only imports by default.
export function cycleCheck(files: Record<string, string>, options?: { includeTypeImports?: boolean }): string[] {
  const includeType = options?.includeTypeImports === true;
  const nodes = Object.keys(files).sort();
  const keyLookup = new Map<string, string>();
  for (const k of nodes) keyLookup.set(normalizePosix(k), k);

  const adj = new Map<string, string[]>();
  for (const file of nodes) {
    const { tokens } = scanSource(files[file] ?? '');
    const targets = new Set<string>();
    for (const edge of parseImportExportEdges(tokens)) {
      if (edge.typeOnly && !includeType) continue;
      const target = resolveImportTarget(file, edge.spec, keyLookup);
      if (target !== null) targets.add(target);
    }
    adj.set(file, [...targets].sort());
  }

  let nextIdx = 0;
  const indices = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const sccs: string[][] = [];

  const strongConnect = (v: string) => {
    const idx = nextIdx++;
    indices.set(v, idx);
    lowlink.set(v, idx);
    stack.push(v);
    onStack.add(v);

    for (const w of adj.get(v) ?? []) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const scc: string[] = [];
      while (stack.length > 0) {
        const w = stack.pop()!;
        onStack.delete(w);
        scc.push(w);
        if (w === v) break;
      }
      if (scc.length > 1 || (scc.length === 1 && (adj.get(scc[0]!)?.includes(scc[0]!) ?? false))) {
        sccs.push(scc.sort());
      }
    }
  };

  for (const n of nodes) if (!indices.has(n)) strongConnect(n);
  sccs.sort((a, b) => a[0]!.localeCompare(b[0]!));

  return sccs.map((scc) => {
    const path = findCyclePath(scc[0]!, new Set(scc), adj);
    const label = scc.length === 1 ? '1 file' : `${scc.length} files`;
    return `cycle (${label}): ${path.join(' -> ')}`;
  });
}

const DEFAULT_TEXT_PROPERTIES = ['text', 'printed', 'description', 'effectText'] as const;
const ALLOW_PRINTED_TEXT_RE = /\/\/\s*boundary-allow\s+printed-text(?![\w-])\s*:\s*\S/;
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// K910: flags runtime regex or substring matching on printed text fields unless excused via // boundary-allow printed-text: <reason>.
export function printedTextCheck(files: Record<string, string>, options?: { properties?: readonly string[] }): string[] {
  const props = options?.properties ?? DEFAULT_TEXT_PROPERTIES;
  if (props.length === 0) return [];
  const propAlt = props.map(escapeRegExp).join('|');
  const methodRe = new RegExp(
    String.raw`(?:\?\.|\.)(?:${propAlt})(?![\w$])(?:\s*(?:\?\.|\.)(?:toLowerCase|toUpperCase|trim)\s*\(\s*\))*\s*(?:\?\.|\.)(?:includes|match|matchAll|search|indexOf|lastIndexOf|startsWith|endsWith)\s*\(`,
    'g',
  );
  const regexCallRe = /(?:\?\.|\.)(?:test|exec)\s*\(/g;
  const propAccessRe = new RegExp(String.raw`(?:\?\.|\.)(?:${propAlt})(?![\w$])`);
  const out: string[] = [];

  for (const file of Object.keys(files).sort()) {
    const text = files[file] ?? '';
    const rawLines = text.split(/\r?\n/);
    const { masked } = scanSource(text);
    const lineStarts = [0];
    for (let k = 0; k < masked.length; k++) if (masked[k] === '\n') lineStarts.push(k + 1);
    const lineNumAt = (pos: number) => {
      let lo = 0;
      let hi = lineStarts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (lineStarts[mid]! <= pos) lo = mid;
        else hi = mid - 1;
      }
      return lo + 1;
    };
    const isAllowed = (ln: number) =>
      ALLOW_PRINTED_TEXT_RE.test(rawLines[ln - 1] ?? '') || ALLOW_PRINTED_TEXT_RE.test(rawLines[ln - 2] ?? '');

    const hitLines = new Set<number>();
    for (const m of masked.matchAll(methodRe)) {
      const ln = lineNumAt(m.index);
      if (!isAllowed(ln)) hitLines.add(ln);
    }
    for (const m of masked.matchAll(regexCallRe)) {
      const openIdx = m.index + m[0].length - 1;
      let depth = 1;
      let j = openIdx + 1;
      while (j < masked.length && depth > 0) {
        if (masked[j] === '(') depth++;
        else if (masked[j] === ')') depth--;
        j++;
      }
      const args = masked.slice(openIdx + 1, depth === 0 ? j - 1 : masked.length);
      const propMatch = propAccessRe.exec(args);
      if (propMatch) {
        const callLn = lineNumAt(m.index);
        const propLn = lineNumAt(openIdx + 1 + propMatch.index);
        if (!isAllowed(callLn) && !isAllowed(propLn)) hitLines.add(callLn);
      }
    }
    for (const ln of [...hitLines].sort((a, b) => a - b)) {
      out.push(`${file}:${ln}: printed-text match: ${(rawLines[ln - 1] ?? '').trim()}`);
    }
  }
  return out;
}

export interface CastRatchetResult { count: number; asCasts: number; nonNulls: number; problems: string[] }

// K910: shrink-only ratchet counting unsafe `as <Type>` (excluding `as const`) and optional non-null `!` assertions.
export function castRatchet(
  files: Record<string, string>,
  maxCasts: number,
  options?: { countNonNull?: boolean },
): CastRatchetResult {
  const countNonNull = options?.countNonNull !== false;
  let asCasts = 0;
  let nonNulls = 0;

  for (const text of Object.values(files)) {
    const { tokens } = scanSource(text);
    let brace = 0;
    let paren = 0;
    let importClause = false;
    let exportBraceMode = false;
    let exportBraceDepth = 0;
    let skipAsIdx = -1;

    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i]!;
      const prev = tokens[i - 1];
      const next = tokens[i + 1];

      if (importClause) {
        if (t.kind === 'punct' && t.text === ';' && brace === 0 && paren === 0) importClause = false;
        else if (t.kind === 'ident' && t.text === 'from' && next?.kind === 'str') {
          importClause = false;
          i++;
        }
      }

      if (!importClause && !exportBraceMode && brace === 0 && paren === 0 && t.kind === 'ident') {
        const afterDot = prev?.kind === 'punct' && (prev.text === '.' || prev.text === '?.');
        if (!afterDot && t.text === 'import') {
          if (next?.kind === 'str') {
            i++;
            continue;
          }
          if (!(next?.kind === 'punct' && (next.text === '(' || next.text === '.'))) importClause = true;
        } else if (!afterDot && t.text === 'export') {
          let k = i + 1;
          if (tokens[k]?.kind === 'ident' && tokens[k]!.text === 'type') k++;
          const tk = tokens[k];
          if (tk?.kind === 'punct' && tk.text === '{') {
            exportBraceMode = true;
            exportBraceDepth = brace;
          } else if (tk?.kind === 'punct' && tk.text === '*') {
            if (tokens[k + 1]?.kind === 'ident' && tokens[k + 1]!.text === 'as') skipAsIdx = k + 1;
          }
        }
      }

      if (!importClause && !exportBraceMode && i !== skipAsIdx) {
        if (t.kind === 'ident' && t.text === 'as') {
          const validPrev = prev !== undefined && (
            (prev.kind === 'ident' && !NON_EXPR_END_KW.has(prev.text)) ||
            prev.kind === 'num' ||
            prev.kind === 'str' ||
            prev.kind === 'regex' ||
            (prev.kind === 'punct' && (
              prev.text === ')' ||
              prev.text === ']' ||
              prev.text === '}' ||
              prev.text === '>' ||
              (prev.text === '!' && prev.isPostfixNonNull === true)
            ))
          );
          const validNext = next !== undefined && !(next.kind === 'ident' && next.text === 'const') && (
            next.kind === 'ident' ||
            next.kind === 'str' ||
            next.kind === 'num' ||
            (next.kind === 'punct' && (next.text === '{' || next.text === '[' || next.text === '('))
          );
          if (validPrev && validNext) asCasts++;
        } else if (countNonNull && t.kind === 'punct' && t.text === '!' && t.isPostfixNonNull === true) {
          nonNulls++;
        }
      }

      if (t.kind === 'punct') {
        if (t.text === '{' || t.text === '${') brace++;
        else if (t.text === '}') {
          if (brace > 0) brace--;
          if (exportBraceMode && brace === exportBraceDepth) exportBraceMode = false;
        } else if (t.text === '(') paren++;
        else if (t.text === ')' && paren > 0) paren--;
      }
    }
  }

  const count = asCasts + nonNulls;
  const problems = count > maxCasts ? [`cast ratchet exceeded: ${count} > ${maxCasts} (as: ${asCasts}, non-null: ${nonNulls})`] : [];
  return { count, asCasts, nonNulls, problems };
}

export interface BaselineRatchetResult {
  previousCount: number;
  currentCount: number;
  added: string[];
  removed: string[];
  problems: string[];
}

// K910: shrink-only ratchet for JSON baselines (category -> list of excused keys).
export function baselineRatchet(
  previous: Readonly<Record<string, readonly string[]>>,
  current: Readonly<Record<string, readonly string[]>>,
  options?: { allowedAdditions?: readonly string[] },
): BaselineRatchetResult {
  const toSet = (m: Readonly<Record<string, readonly string[]>>) => {
    const s = new Set<string>();
    for (const [cat, keys] of Object.entries(m)) for (const k of keys) s.add(`${cat}:${k}`);
    return s;
  };
  const prevSet = toSet(previous);
  const currSet = toSet(current);
  const allowed = new Set(options?.allowedAdditions ?? []);
  const added = [...currSet].filter((x) => !prevSet.has(x)).sort();
  const removed = [...prevSet].filter((x) => !currSet.has(x)).sort();
  const problems = added.filter((x) => !allowed.has(x)).map((x) => `baseline ratchet: added entry ${x} is not in allowedAdditions`);
  return {
    previousCount: prevSet.size,
    currentCount: currSet.size,
    added,
    removed,
    problems,
  };
}
