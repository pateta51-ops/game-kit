// Test-depth audit of a game on the kit's card-harness inventory. By script (heuristics), outside the model.
//   node depth-audit.mjs [--report docs/testing/<inventory>.md] [--tests tests[,dir2]] [--helper <regex>] [--out <file>] [--allow-empty-poor <reviewed-evidence.md>]
// Run from the game's checkout. Reads the generated inventory report (the ids under "## clause" and "## poor") and
// every *.test.ts(x) under --tests. Literal it/test titles and cardCase({clause, title?}, fn) cite inventory ids.
// Lists: clauses with no full-resolve test (no running test names the id without "poor"); poor items (clauses with a
// condition or a cost) with no "<id> poor" test; poor tests whose body calls no not-offered helper (default
// expectNotOffered( or expectNotFired( ); families (the id up to its first - . or #) with clauses and no poor item;
// and, for a reviewer to judge, card tests that may be unable to fail (a >= 0 bound, every expect inside an if,
// skip/todo). Which clauses are conditional is the game's inventory's word. Prints a summary; the lists go to --out
// (default: the temp folder). Exit 1 when a required coverage list is not empty.
// Expected-failing or statically skipped tests do not satisfy coverage. Runtime checks still prove execution.
// Empty inventories fail by default; --allow-empty-poor names existing source-reviewed evidence for no blockers.
// Literal-enabled skipIf(false)/runIf(true) count; other conditional declarations need runtime evidence.
// Dynamic/interpolated titles are listed as unproven, not evaluated. Helper presence is static evidence only.
// Also lists running full-resolve tests with no printed quote (no cardCase( in the body), counted into the exit code.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d }
const dir = 'docs/testing'
const report = arg('--report', (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter((f) => /inventory.*\.md$/i.test(f)).map((f) => `${dir}/${f}`)[0])
if (!report || !fs.existsSync(report)) { console.log('no inventory report: pass --report <file> (the kit card-harness inventory writes it)'); process.exit(2) }
const ids = { clause: [], poor: [] }
const sections = new Set()
let kind = ''
for (const l of fs.readFileSync(report, 'utf8').split(/\r?\n/)) {
  const h = /^## (.+)$/.exec(l)
  if (h) { kind = h[1].trim(); sections.add(kind); continue }
  const m = /^\| `([^`]+)` \|/.exec(l)
  if (m && ids[kind]) ids[kind].push(m[1])
}
if (!sections.has('clause') || !sections.has('poor')) { console.log('inventory has no clause/poor depth sections: regenerate it with the game\'s current card-harness inventory, then compare its obligations with the sources'); process.exit(1) }
if (ids.poor.some((id) => !ids.clause.includes(id))) { console.log('invalid inventory: every poor item must name a declared clause'); process.exit(2) }
const emptyEvidence = arg('--allow-empty-poor', '')
if (process.argv.includes('--allow-empty-poor') && (!emptyEvidence || !fs.existsSync(emptyEvidence) || !fs.statSync(emptyEvidence).isFile() || !fs.readFileSync(emptyEvidence, 'utf8').trim())) {
  console.log('--allow-empty-poor needs a nonempty existing file recording the source-reviewed reason'); process.exit(2)
}
const walk = (d) => (!fs.existsSync(d) ? [] : fs.readdirSync(d).flatMap((n) => { const p = path.join(d, n); return fs.statSync(p).isDirectory() ? (n === 'node_modules' ? [] : walk(p)) : /\.test\.tsx?$/.test(n) ? [p] : [] }))
const HEAD = /\b(it|test|cardCase|describe)((?:\.\w+)*)\s*\(/g
// Mask quoted text/comments before locating call bounds; this remains a static, literal-title audit.
const mask = (s) => {
  const out = s.split('')
  const blank = (a, b) => { for (let j = a; j < b; j++) if (out[j] !== '\n') out[j] = ' ' }
  for (let i = 0; i < s.length; i++) {
    const q = s[i]
    if (s.startsWith('//', i)) { const e = s.indexOf('\n', i); const end = e < 0 ? s.length : e; blank(i, end); i = end - 1; continue }
    if (s.startsWith('/*', i)) { const e = s.indexOf('*/', i + 2); const end = e < 0 ? s.length : e + 2; blank(i, end); i = end - 1; continue }
    if ('\'"`'.includes(q)) {
      let j = i + 1
      for (; j < s.length; j++) { if (s[j] === '\\') j++; else if (s[j] === q) { j++; break } }
      blank(i, j); i = j - 1; continue
    }
    if (q === '/' && /(?:^|[([{=:;,!?&|+*%^~<>-]|\breturn)\s*$/.test(s.slice(0, i))) {
      let j = i + 1, cls = false
      for (; j < s.length && s[j] !== '\n'; j++) { if (s[j] === '\\') j++; else if (s[j] === '[') cls = true; else if (s[j] === ']') cls = false; else if (s[j] === '/' && !cls) { j++; break } }
      blank(i, j); i = j - 1
    }
  }
  return out.join('')
}
const callEnd = (code, open) => {
  let depth = 0
  for (let i = open; i < code.length; i++) { if (code[i] === '(') depth++; else if (code[i] === ')' && --depth === 0) return i }
  return code.length - 1
}
const parts = (code, start, end) => {
  const spans = [], stack = []; let from = start
  for (let i = start; i < end; i++) {
    const c = code[i]
    if ('([{'.includes(c)) stack.push(c)
    else if (')]}'.includes(c)) stack.pop()
    else if (c === ',' && !stack.length) { spans.push([from, i]); from = i + 1 }
  }
  spans.push([from, end]); return spans
}
const trivia = (s, start, end) => {
  let i = start
  while (i < end) {
    if (/\s/.test(s[i])) i++
    else if (s.startsWith('//', i)) { const n = s.indexOf('\n', i + 2); i = n < 0 ? end : n + 1 }
    else if (s.startsWith('/*', i)) { const n = s.indexOf('*/', i + 2); i = n < 0 ? end : n + 2 }
    else break
  }
  return i
}
const literal = (s, start, end) => {
  const q = s[start]; let value = ''
  if (!'\'"`'.includes(q ?? '') || !q) return null
  for (let i = start + 1; i < end; i++) {
    const c = s[i]
    if (c === q) return { value, end: i + 1 }
    if ((q === '`' && c === '$' && s[i + 1] === '{') || (q !== '`' && c === '\n')) return null
    if (c !== '\\') { value += c; continue }
    const next = s[++i]
    if (next === undefined || /[1-9]/.test(next) || (next === '0' && /[0-9]/.test(s[i + 1] ?? ''))) return null
    if (next === '\n') continue
    if (next === 'x' || next === 'u') {
      const m = /^(?:x[\da-fA-F]{2}|u[\da-fA-F]{4}|u\{[\da-fA-F]+\})/.exec(s.slice(i, end))
      if (!m) return null
      try { value += String.fromCodePoint(parseInt(m[0].slice(1).replace(/[{}]/g, ''), 16)) } catch { return null }
      i += m[0].length - 1
    } else value += ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', 0: '\0' })[next] ?? next
  }
  return null
}
// Match the public cardCase wrapper: it registers clause, or `${clause} ${title}`.
// Dynamic objects/titles stay unproven; never infer a title from comments or another argument.
// K663: `printed` may also reference a uniquely-declared, in-scope same-file `const` string literal.
const topIndex = (code, start, end, ch) => {
  const stack = []
  for (let i = start; i < end; i++) {
    const c = code[i]
    if ('([{'.includes(c)) stack.push(c)
    else if (')]}'.includes(c)) { if (stack.length) stack.pop() }
    else if (c === ch && !stack.length && (ch !== '=' || (code[i + 1] !== '=' && code[i + 1] !== '>' && !'!=<>'.includes(code[i - 1] ?? '')))) return i
  }
  return -1
}
const paramParts = (code, start, end) => {
  const spans = [], stack = []; let from = start, inType = false, angle = 0
  for (let i = start; i < end; i++) {
    const c = code[i]
    if ('([{'.includes(c)) stack.push(c)
    else if (')]}'.includes(c)) { if (stack.length) stack.pop() }
    else if (!stack.length) {
      if (c === ':' && !inType) inType = true
      else if (inType && c === '<') angle++
      else if (inType && c === '>' && angle > 0) angle--
      else if (c === '=' && angle === 0 && code[i + 1] !== '=' && code[i + 1] !== '>') inType = false
      else if (c === ',' && angle === 0) { spans.push([from, i]); from = i + 1; inType = false }
    }
  }
  spans.push([from, end]); return spans
}
const extractBindings = (code, start, end, out) => {
  let a = start, b = end
  while (a < b && /\s/.test(code[a])) a++
  while (b > a && /\s/.test(code[b - 1])) b--
  if (a >= b) return
  if (code.startsWith('...', a)) { a += 3; while (a < b && /\s/.test(code[a])) a++ }
  const eq = topIndex(code, a, b, '=')
  if (eq >= 0) b = eq
  while (b > a && /\s/.test(code[b - 1])) b--
  if (code[a] === '{' || code[a] === '[') {
    const open = code[a], close = open === '{' ? '}' : ']'
    let depth = 0, endIdx = -1
    for (let i = a; i < b; i++) {
      if (code[i] === open) depth++
      else if (code[i] === close && --depth === 0) { endIdx = i; break }
    }
    if (endIdx < 0) return
    for (const [pa, pb] of parts(code, a + 1, endIdx)) {
      let ia = pa, ib = pb
      while (ia < ib && /\s/.test(code[ia])) ia++
      while (ib > ia && /\s/.test(code[ib - 1])) ib--
      if (ia >= ib) continue
      if (open === '{') {
        const peq = topIndex(code, ia, ib, '=')
        const lim = peq >= 0 ? peq : ib
        const col = topIndex(code, ia, lim, ':')
        if (col >= 0) extractBindings(code, col + 1, ib, out)
        else extractBindings(code, ia, lim, out)
      } else extractBindings(code, ia, ib, out)
    }
    return
  }
  const col = topIndex(code, a, b, ':')
  if (col >= 0) b = col
  const seg = code.slice(a, b).trim().replace(/^(?:(?:public|private|protected|readonly)\s+)+/, '')
  const id = /^[A-Za-z_$][\w$]*/.exec(seg)
  if (id) out.push(id[0])
}
const matchOpenParen = (code, closeIdx) => {
  let depth = 0
  for (let i = closeIdx; i >= 0; i--) {
    if (code[i] === ')') depth++
    else if (code[i] === '(' && --depth === 0) return i
  }
  return -1
}
const returnTypeCloseParen = (code, end) => {
  let i = end
  while (i >= 0 && /\s/.test(code[i])) i--
  if (i < 0) return -1
  if (code[i] === ')') {
    const open = matchOpenParen(code, i)
    if (open >= 0) {
      let before = open - 1
      while (before >= 0 && /\s/.test(code[before])) before--
      if (before >= 0 && code[before] === ':') {
        let p = before - 1
        while (p >= 0 && /\s/.test(code[p])) p--
        if (p >= 0 && code[p] === ')') return p
      }
    }
    return i
  }
  let depth = 0
  for (; i >= 0; i--) {
    const c = code[i]
    if (c === '>' && code[i - 1] === '=') { i--; continue }
    if (')]}>'.includes(c)) depth++
    else if ('([{<'.includes(c)) {
      if (depth === 0) return -1
      depth--
    } else if (depth === 0) {
      if (c === ':') {
        let p = i - 1
        while (p >= 0 && /\s/.test(code[p])) p--
        return p >= 0 && code[p] === ')' ? p : -1
      }
      if (c === ';' || c === '=' || c === ',') return -1
    }
  }
  return -1
}
const arrowParams = (code, arrowIdx) => {
  const out = new Set()
  let before = arrowIdx - 1
  while (before >= 0 && /\s/.test(code[before])) before--
  if (before < 0) return { params: out, colonPre: false }
  const closeParen = returnTypeCloseParen(code, before)
  if (closeParen >= 0) {
    const openParen = matchOpenParen(code, closeParen)
    let colonPre = false
    if (openParen >= 0) {
      let pre = openParen - 1
      while (pre >= 0 && /\s/.test(code[pre])) pre--
      colonPre = pre >= 0 && code[pre] === ':'
      const names = []
      for (const [pa, pb] of paramParts(code, openParen + 1, closeParen)) extractBindings(code, pa, pb, names)
      for (const n of names) out.add(n)
    }
    return { params: out, colonPre }
  }
  const idMatch = /(?:^|[^\w$.])([A-Za-z_$][\w$]*)$/.exec(code.slice(0, before + 1))
  if (idMatch) out.add(idMatch[1])
  return { params: out, colonPre: false }
}
const blockParams = (code, open) => {
  const out = new Set()
  let end = open - 1
  while (end >= 0 && /\s/.test(code[end])) end--
  if (end < 0) return out
  if (end >= 1 && code[end - 1] === '=' && code[end] === '>') {
    return arrowParams(code, end - 1).params
  }
  const cand = returnTypeCloseParen(code, end)
  if (cand >= 0) {
    const openParen = matchOpenParen(code, cand)
    const head = openParen >= 0 ? code.slice(Math.max(0, openParen - 80), openParen) : ''
    // Any callable block header (function, catch, object/class method, setter, constructor) binds parameters;
    // only JS control-flow statements with parenthesized conditions do not.
    if (openParen >= 0 && !/\b(?:if|while|for|with|switch)\s*$/.test(head)) {
      const names = []
      for (const [pa, pb] of paramParts(code, openParen + 1, cand)) extractBindings(code, pa, pb, names)
      for (const n of names) out.add(n)
    }
  }
  return out
}
const exprArrowScopes = (code) => {
  const scopes = []
  for (let i = 0; i < code.length - 1; i++) {
    if (code[i] !== '=' || code[i + 1] !== '>') continue
    let bodyStart = i + 2
    while (bodyStart < code.length && /\s/.test(code[bodyStart])) bodyStart++
    if (bodyStart >= code.length || code[bodyStart] === '{') continue
    const { params, colonPre } = arrowParams(code, i)
    if (!params.size) continue
    let depth = 0, end = code.length
    for (let j = bodyStart; j < code.length; j++) {
      const c = code[j]
      if ('([{'.includes(c)) depth++
      else if (')]}'.includes(c)) {
        if (depth === 0) { end = j; break }
        depth--
      } else if (depth === 0) {
        if (c === ';' || c === ',') { end = j; break }
        if (colonPre && c === '=' && code[j + 1] !== '=' && code[j + 1] !== '>' && !'!=<>'.includes(code[j - 1] ?? '')) { end = j; break }
        if (c === '\n') {
          const prev = code.slice(bodyStart, j).trimEnd().slice(-1)
          const next = code.slice(j + 1).trimStart()[0] ?? ''
          if (!'=,+([{:?:&|'.includes(prev) && !'?:+.&|=!<>'.includes(next)) { end = j; break }
        }
      }
    }
    scopes.push({ open: i, close: end, params })
  }
  return scopes
}
const braceBlocks = (code) => {
  const stack = [], blocks = []
  for (let i = 0; i < code.length; i++) {
    if (code[i] === '{') stack.push(i)
    else if (code[i] === '}' && stack.length) {
      const open = stack.pop()
      blocks.push({ open, close: i, params: blockParams(code, open) })
    }
  }
  return blocks
}
const countDecls = (code) => {
  const decls = new Map()
  const add = (n) => decls.set(n, (decls.get(n) ?? 0) + 1)
  for (const m of code.matchAll(/(?<![\w$.])(?:function(?:\s*\*)?|class)\s+([A-Za-z_$][\w$]*)\b/g)) add(m[1])
  for (const m of code.matchAll(/(?<![\w$.])(const|let|var)\b/g)) {
    if (m[1] === 'const' && /\bas\s+$/.test(code.slice(0, m.index))) continue
    let i = m.index + m[0].length, depth = 0, lhsStart = i, inLhs = true
    const flush = (end) => {
      const names = []
      extractBindings(code, lhsStart, end, names)
      for (const n of names) add(n)
    }
    for (; i < code.length; i++) {
      const c = code[i]
      if ('([{'.includes(c)) depth++
      else if (')]}'.includes(c)) {
        if (depth === 0) { if (inLhs) flush(i); break }
        depth--
      } else if (depth === 0) {
        if (inLhs && c === '=' && code[i + 1] !== '=' && code[i + 1] !== '>') { flush(i); inLhs = false }
        else if (inLhs && (c === 'i' || c === 'o') && /^(?:in|of)\b/.test(code.slice(i)) && (i === 0 || !/[\w$]/.test(code[i - 1]))) { flush(i); break }
        else if (c === ',') { if (inLhs) flush(i); inLhs = true; lhsStart = i + 1 }
        else if (c === ';') { if (inLhs) flush(i); break }
        else if (c === '\n' && !inLhs) {
          const prev = code.slice(lhsStart, i).trimEnd().slice(-1)
          const next = code.slice(i + 1).trimStart()[0] ?? ''
          if (!'=,+([{:?:&|'.includes(prev) && !'+.,?&|'.includes(next)) break
        }
      }
    }
    if (i === code.length && inLhs) flush(i)
  }
  return decls
}
// Fail-closed allowlist for newline-terminated literal initializers: only ASI-guaranteed
// new statement/declaration/test boundaries prove the expression ended before the newline.
const PROVEN_NEWLINE_NEXT = /^(?:[\n\r]+\s*)(?:$|[;}]|(?:const|let|var|export|import|function|class|interface|type|enum|async|return|if|for|while|do|switch|try|throw|describe|it|test|cardCase|beforeEach|afterEach|beforeAll|afterAll)\b)/
const stringConsts = (code, source, blocks) => {
  const decls = countDecls(code), consts = new Map()
  for (const m of code.matchAll(/(?<![\w$.])const\s+([A-Za-z_$][\w$]*)\s*(?::\s*string\s*)?=/g)) {
    if (/\bas\s+$/.test(code.slice(0, m.index))) continue
    const name = m[1]
    if (decls.get(name) !== 1) continue
    const valStart = trivia(source, m.index + m[0].length, source.length)
    const lit = literal(source, valStart, source.length)
    if (!lit) continue
    const rest = code.slice(lit.end)
    const tail = /^[ \t]*(?:as[ \t]+const\b[ \t]*)?/.exec(rest)
    const after = rest.slice(tail[0].length)
    if (!/^(?:[;,}]|$)/.test(after) && !PROVEN_NEWLINE_NEXT.test(after)) continue
    let enc = { open: 0, close: code.length }
    for (const b of blocks) {
      if (b.open < m.index && m.index < b.close && (b.close - b.open) < (enc.close - enc.open)) enc = b
    }
    consts.set(name, { value: lit.value, declStart: m.index, blockStart: enc.open, blockEnd: enc.close })
  }
  return consts
}
const resolvePrintedConst = (consts, scopes, name, callStart) => {
  const entry = consts.get(name)
  if (!entry) return undefined
  if (!(entry.declStart < callStart && entry.blockStart <= callStart && callStart <= entry.blockEnd)) return undefined
  for (const b of scopes) {
    if (b.open > entry.blockStart && b.open <= callStart && callStart <= b.close && b.params.has(name)) return undefined
  }
  return entry.value
}
const cardInfo = (code, source, start, end, consts, blocks, callStart) => {
  start = trivia(source, start, end)
  while (end > start && /\s/.test(code[end - 1])) end--
  if (code[start] !== '{' || code[end - 1] !== '}') return null
  const values = new Map()
  for (const [a, b] of parts(code, start + 1, end - 1)) {
    const keyStart = trivia(source, a, b)
    if (keyStart === b) continue
    const quoted = literal(source, keyStart, b), plain = /^[A-Za-z_$][\w$]*/.exec(code.slice(keyStart, b))
    const key = quoted?.value ?? plain?.[0], keyEnd = quoted?.end ?? (plain ? keyStart + plain[0].length : keyStart)
    const colon = trivia(source, keyEnd, b)
    if (!key || code[colon] !== ':') return null
    const valStart = trivia(source, colon + 1, b)
    const value = literal(source, valStart, b)
    if (value && trivia(source, value.end, b) === b) values.set(key, value.value)
    else if (key === 'printed') {
      const ident = code.slice(valStart, b).trim()
      values.set(key, /^[A-Za-z_$][\w$]*$/.test(ident) ? resolvePrintedConst(consts, blocks, ident, callStart) : undefined)
    } else values.set(key, undefined)
  }
  if (typeof values.get('clause') !== 'string' || (values.has('title') && typeof values.get('title') !== 'string')) return null
  return { title: values.has('title') ? `${values.get('clause')} ${values.get('title')}` : values.get('clause'), quoted: typeof values.get('printed') === 'string' && values.get('printed').trim().length > 0 }
}
const declaration = (code, source, start, consts, blocks) => {
  let open = code.indexOf('(', start), end = callEnd(code, open)
  const method = code.slice(start, open), condition = code.slice(open + 1, end).trim()
  const conditional = /\.skipIf\b/.test(method) ? condition !== 'false' : /\.runIf\b/.test(method) ? condition !== 'true' : false
  // each/skipIf/runIf have a second call containing the title and body.
  const next = /^\s*\(/.exec(code.slice(end + 1))
  if (next) { open = end + 1 + next[0].lastIndexOf('('); end = callEnd(code, open) }
  const args = parts(code, open + 1, end), [ta, tb] = args[0]
  if (/^cardCase\s*$/.test(method)) {
    const card = cardInfo(code, source, ta, tb, consts, blocks, start)
    return { end, title: card?.title ?? null, quoted: card?.quoted ?? false, disabled: false, body: code.slice((args[1] ?? [end])[0], end).split('\n') }
  }
  const title = literal(source, trivia(source, ta, tb), tb)
  const [oa, ob] = args[1] ?? [end, end], optionStart = trivia(source, oa, ob)
  let optionEnd = ob
  while (optionEnd > optionStart && /\s/.test(code[optionEnd - 1])) optionEnd--
  const hasOptions = code[optionStart] === '{', fields = hasOptions ? parts(code, optionStart + 1, optionEnd - 1) : []
  const disabled = fields.some(([a, b]) => {
    const keyStart = trivia(source, a, b), quoted = ['\'', '"'].includes(source[keyStart]) ? literal(source, keyStart, b) : null
    const plain = /^(skip|todo|fails)\b/.exec(code.slice(keyStart, b))
    const key = quoted?.value ?? plain?.[1], keyEnd = quoted?.end ?? (plain ? keyStart + plain[0].length : keyStart)
    if (!['skip', 'todo', 'fails'].includes(key)) return false
    const rest = code.slice(keyEnd, b).trim()
    return rest.startsWith(':') && !/^(false|undefined|null|0)$/.test(rest.slice(1).trim())
  })
  const bodyStart = (args[hasOptions ? 2 : 1] ?? [end])[0]
  return { end, title: title && trivia(source, title.end, tb) === tb ? title.value : null, disabled: disabled || conditional, body: code.slice(bodyStart, end).split('\n') }
}
const noEvidence = (mod) => /\.(skip|todo|fails)\b/.test(mod)
const tests = []
const files = arg('--tests', 'tests').split(',').flatMap(walk)
for (const f of files) {
  const source = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n'), code = mask(source), blocks = braceBlocks(code), scopes = [...blocks, ...exprArrowScopes(code)], consts = stringConsts(code, source, blocks), calls = []
  for (const m of code.matchAll(HEAD)) {
    if (/[\w$.]/.test(code[m.index - 1] ?? '')) continue
    calls.push({ ...declaration(code, source, m.index, consts, scopes), start: m.index, kind: m[1], mod: m[2] })
  }
  for (const d of calls) {
    if (d.kind === 'describe' || (d.kind === 'cardCase' && calls.some((p) => p.kind !== 'describe' && p.start < d.start && p.end > d.end))) continue
    const disabled = d.disabled || noEvidence(d.mod) || calls.some((p) => p.start < d.start && p.end > d.end && (p.disabled || noEvidence(p.mod)))
    tests.push({ ...d, at: `${f.replace(/\\/g, '/')}:${source.slice(0, d.start).split('\n').length}`, disabled })
  }
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const runs = (t) => !noEvidence(t.mod) && !t.disabled
// The supplied card-harness depth.ts assertion contract, on the already masked callback body.
const asserts = (t) => /\b(?:expect|assert)\w*\s*[(.]|\.should\b/.test(t.body.join('\n'))
const helper = new RegExp(arg('--helper', '\\bexpectNot(Offered|Fired)\\s*\\('))
const card = new Set()
const separator = (c) => c === undefined || /[\s()[\]{},;:!?"'`]/.test(c)
const cites = (id) => {
  const re = new RegExp(esc(id), 'g'), full = [], poor = []
  for (const t of tests) for (const m of (t.title ?? '').matchAll(re)) {
    const end = m.index + id.length
    if (!separator(t.title[m.index - 1]) || !(separator(t.title[end]) || (t.title[end] === '.' && separator(t.title[end + 1])))) continue
    card.add(t); (/^ poor\b/.test(t.title.slice(end)) ? poor : full).push(t)
  }
  return { full, poor }
}
const noFull = ids.clause.filter((id) => !cites(id).full.some((t) => runs(t) && asserts(t)))
const noQuote = [...new Set(ids.clause.flatMap((id) => cites(id).full.filter(runs)))].filter((t) => !(t.kind === 'cardCase' ? t.quoted : /\bcardCase\s*\(/.test(t.body.join('\n')))).map((t) => t.at)
const noPoor = [], noHelper = []
for (const id of ids.poor) {
  const p = cites(id).poor.filter(runs)
  if (!p.length) noPoor.push(id)
  else if (!p.some((t) => helper.test(t.body.join('\n')))) noHelper.push(`${id}  ${p[0].at}`)
}
const onlyInIf = (B) => {
  let n = 0, free = 0
  const st = []
  for (const l of B) {
    if (!l.trim()) continue
    const ind = l.search(/\S/), isIf = /^\s*(\}\s*else\s+)?if\s*\(/.test(l)
    while (st.length && st[st.length - 1] >= ind) st.pop()
    if (/\bexpect\w*\(/.test(l)) { n++; if (!st.length && !isIf) free++ }
    if (isIf) st.push(ind)
  }
  return n > 0 && free === 0
}
const weak = { '>= 0': [], 'asserts only inside if': [], 'no source assertion (not coverage)': [], 'expected failure, skipped or conditional declaration (not coverage)': [] }
let pinned = 0
for (const t of card) {
  if (!runs(t)) weak['expected failure, skipped or conditional declaration (not coverage)'].push(t.at)
  if (!asserts(t)) weak['no source assertion (not coverage)'].push(t.at)
  if (/\.fails\b/.test(t.mod)) pinned++
  if (/toBeGreaterThanOrEqual\(\s*0\s*\)|>=\s*0\s*\)\s*\.toBe\(\s*true\s*\)/.test(t.body.join('\n'))) weak['>= 0'].push(t.at)
  if (onlyInIf(t.body)) weak['asserts only inside if'].push(t.at)
}
const fam = (id) => id.split(/[-.#]/)[0]
const count = (a) => a.reduce((m, id) => m.set(fam(id), (m.get(fam(id)) ?? 0) + 1), new Map())
const fc = count(ids.clause), fp = count(ids.poor)
const bare = [...fc].filter(([f]) => !fp.has(f)).map(([f, n]) => `${f} (${n} clauses)`)
const nWeak = Object.values(weak).reduce((n, a) => n + a.length, 0)
const unprovenTitles = tests.filter((t) => t.title === null).map((t) => t.at)
const out = arg('--out', path.join(os.tmpdir(), `depth-audit-${path.basename(process.cwd())}.md`))
const sec = (t, a) => `## ${t} (${a.length})\n${a.join('\n')}\n`
fs.writeFileSync(out, [`# Test-depth audit: ${path.basename(process.cwd())}, ${new Date().toISOString().slice(0, 10)}\n\nFrom ${report} and ${files.length} test files (script, heuristics).\n`,
  sec('Clauses with no full-resolve test', noFull), sec('Clauses with a condition or a cost and no poor test', noPoor),
  sec('Poor tests that call no not-offered helper', noHelper), ...Object.entries(weak).map(([k, a]) => sec(`Tests that may be unable to fail (judge each): ${k}`, a)),
  sec('Families with clauses and no poor item', bare), sec('Card tests with no printed quote (no cardCase)', noQuote), sec('Dynamic or unsupported titles (not coverage)', unprovenTitles)].join('\n'))
console.log(`depth audit, ${report}: ${ids.clause.length} clauses, ${ids.poor.length} with a condition or a cost, ${tests.length} tests in ${files.length} files`)
if (!ids.poor.length) console.log(emptyEvidence ? `no poor obligations: source-reviewed exception supplied in ${emptyEvidence} (review its applicability; this script does not prove it)` : 'no poor obligations: regenerate/compare the inventory with the sources; if none are due, supply --allow-empty-poor <reviewed-evidence.md>')
if (!ids.clause.length) console.log('the inventory declares no clauses; the reviewer must confirm that this is applicable')
console.log(`no full-resolve test: ${noFull.length}`)
console.log(`condition or cost, no poor test: ${noPoor.length}`)
console.log(`poor test without a not-offered helper: ${noHelper.length}`)
console.log(`tests that may be unable to fail, to judge: ${nWeak} (${Object.entries(weak).map(([k, a]) => `${k}: ${a.length}`).join('; ')})`)
console.log(`families with clauses and no poor item: ${bare.length ? bare.slice(0, 14).join(', ') + (bare.length > 14 ? ', ...' : '') : 'none'}`)
console.log(`pinned known bugs (it.fails) among the card tests: ${pinned}`)
console.log(`card test without a printed quote (no cardCase): ${noQuote.length}`)
console.log(`dynamic or unsupported titles (not coverage): ${unprovenTitles.length}`)
console.log(`lists: ${out}`)
process.exit(noFull.length + noPoor.length + noHelper.length + noQuote.length > 0 || !ids.clause.length || (!ids.poor.length && !emptyEvidence) ? 1 : 0)
