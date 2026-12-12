// Storyboard clips from motion specs, with no drawing model.
// Usage:
//   node record.mjs <spec.json | folder of specs> <layout.json | folder of layouts> <outdir> [fps=12] [--kit-dir <locked kit dir>]
// Pre-validates spec ids (missing/duplicate id fails fast), reads valid kit effect verbs from the game's locked kit/,
// and isolates per-spec rendering errors so one bad spec reports its id while the rest of the batch completes.
/* global window, document */ // named inside the page functions below, which run in the browser
import { createRequire } from 'node:module'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const BUILTIN_VERBS = ['move', 'lift', 'settle', 'fade-in', 'fade-out', 'show', 'hide', 'flip', 'scale', 'shake', 'glow', 'text']
const LIMIT = { constant: 400, often: 900, 'each round': 900, rare: 2500, once: 2500 }

export function loadKitVerbs(kitDir = null) {
  const verbs = new Set()
  const candidate = kitDir || path.join(process.cwd(), 'kit')
  const kitMjs = path.join(candidate, 'kit.mjs')
  if (fs.existsSync(kitMjs)) {
    const r = spawnSync(process.execPath, [kitMjs, 'effects', '--list'], { encoding: 'utf8', timeout: 15000 })
    if (r.status === 0 && r.stdout) {
      for (const m of r.stdout.matchAll(/^\s*([a-z][a-z0-9-]+)\b/gm)) verbs.add(m[1])
    }
  }
  const fxJson = path.join(candidate, 'effects', 'catalog.json')
  if (fs.existsSync(fxJson)) {
    try {
      const j = JSON.parse(fs.readFileSync(fxJson, 'utf8'))
      for (const item of Array.isArray(j) ? j : Object.keys(j.effects || j)) {
        const id = typeof item === 'string' ? item : item?.id
        if (id) verbs.add(id)
      }
    } catch { /* ignore unreadable catalog */ }
  }
  return verbs
}

export function validateSpecBatch(specFiles, layoutArg, kitVerbs = new Set()) {
  const seenIds = new Map()
  const parsed = []
  const fatal = []
  const allowedVerbs = new Set([...BUILTIN_VERBS, ...kitVerbs])
  const isLayoutDir = fs.existsSync(layoutArg) && fs.statSync(layoutArg).isDirectory()

  for (const file of specFiles) {
    let S
    try {
      S = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch (e) {
      fatal.push(`${file}: invalid JSON (${e.message})`)
      continue
    }
    const id = typeof S.id === 'string' ? S.id.trim() : ''
    if (!id) {
      fatal.push(`${file}: missing required "id" field (refusing to write undefined.mp4)`)
      continue
    }
    if (!/^[A-Za-z0-9._-]+$/.test(id)) {
      fatal.push(`${file}: invalid spec id "${id}"`)
      continue
    }
    if (seenIds.has(id)) {
      fatal.push(`${file}: duplicate spec id "${id}" (already defined in ${seenIds.get(id)})`)
      continue
    }
    seenIds.set(id, file)

    const errors = []
    const warn = []
    const lf = isLayoutDir ? path.join(layoutArg, `${S.stage}.layout.json`) : layoutArg
    let L = null
    if (!fs.existsSync(lf)) {
      errors.push(`no layout file ${lf}`)
    } else {
      try {
        L = JSON.parse(fs.readFileSync(lf, 'utf8'))
        if (L.screens) {
          const wanted = S.screen || 'desktop'
          if (!L.screens[wanted]) warn.push(`screen "${wanted}" not in layout; falling back to "${Object.keys(L.screens)[0]}"`)
          L = L.screens[wanted] || Object.values(L.screens)[0]
        }
        if (!L || !L.zones) {
          L = { w: 3840, h: 2160, zones: L || {} }
          warn.push('layout has no w, h and zones: assumed a bare zone map at 3840x2160')
        }
        for (const [zid, z] of Object.entries(L.zones)) {
          const r = Array.isArray(z) ? z : z?.r
          if (!Array.isArray(r) || r.length < 4) errors.push(`zone "${zid}" has no valid rectangle`)
        }
      } catch (e) {
        errors.push(`invalid layout JSON ${lf}: ${e.message}`)
      }
    }

    if (!Array.isArray(S.steps) || !S.steps.length) {
      errors.push('spec has no steps')
    }
    const actors = new Set((S.actors || []).map((a) => a.id))
    const zones = new Set(Object.keys(L?.zones || {}))
    const place = (v) => Array.isArray(v) || zones.has(v)
    for (const k of ['id', 'name', 'intent', 'trigger', 'frequency', 'end']) if (!S[k]) warn.push(`no "${k}"`)
    for (const a of S.actors || []) if (!place(a.at)) warn.push(`actor ${a.id} starts at unknown zone ${a.at}`)

    let allKit = Array.isArray(S.steps) && S.steps.length > 0
    for (const s of S.steps || []) {
      if (!allowedVerbs.has(s.do)) warn.push(`unknown verb ${s.do}`)
      if (!kitVerbs.has(s.do)) allKit = false
      if (!actors.has(s.actor) && !zones.has(s.actor)) warn.push(`step on unknown actor ${s.actor}`)
      if (s.do === 'move' && !place(s.to)) warn.push(`move to unknown zone ${s.to}`)
      if (!s.note) warn.push(`step at ${s.t} ms has no note`)
    }
    const total = Math.max(...(S.steps || []).map((s) => s.t + (s.dur || 0)), 1)
    if (S.maxMs && total > S.maxMs) warn.push(`runs ${total} ms, over its own maxMs ${S.maxMs}`)
    if (S.frequency && !LIMIT[S.frequency]) warn.push(`unknown frequency "${S.frequency}"`)
    if (LIMIT[S.frequency] && total > LIMIT[S.frequency]) warn.push(`runs ${total} ms, over limit ${LIMIT[S.frequency]} for "${S.frequency}"`)

    parsed.push({ file, id, S, L, total, errors, warn, derivedKind: allKit ? 'kit' : 'own' })
  }

  return { fatal, parsed }
}

async function main() {
  const argv = process.argv.slice(2)
  let kitDir = null
  const pos = []
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--kit-dir') kitDir = argv[++i]
    else pos.push(argv[i])
  }
  const [specArg, layoutArg, out, fpsArg] = pos
  if (!specArg || !layoutArg || !out) {
    console.error('usage: node record.mjs <spec.json|dir> <layout.json|dir> <outdir> [fps] [--kit-dir <locked kit dir>]')
    process.exit(2)
  }
  const fps = Number(fpsArg || 12)
  const here = path.dirname(fileURLToPath(import.meta.url))
  const specFiles = fs.statSync(specArg).isDirectory()
    ? fs.readdirSync(specArg).filter((f) => f.endsWith('.json')).sort().map((f) => path.join(specArg, f))
    : [specArg]

  const kitVerbs = loadKitVerbs(kitDir)
  const { fatal, parsed } = validateSpecBatch(specFiles, layoutArg, kitVerbs)
  if (fatal.length) {
    for (const msg of fatal) console.error('ERROR: ' + msg)
    process.exit(1)
  }

  const require = createRequire(path.join(process.cwd(), 'package.json'))
  const { chromium } = require('playwright')
  fs.mkdirSync(out, { recursive: true })
  let browser
  for (const opt of [{}, { channel: 'msedge' }, { channel: 'chrome' }]) {
    try { browser = await chromium.launch(opt); break } catch { /* next */ }
  }
  if (!browser) { console.error('no browser: install one with `npx playwright install chromium`'); process.exit(1) }

  const sec = (v) => (v / 1000).toFixed(2)
  let bad = 0
  try {
    for (const item of parsed) {
      const { id, S, L, total, errors, warn, derivedKind } = item
      if (errors.length) {
        console.error(`${id}: FAILED validation — ${errors.join('; ')}`)
        bad++
        continue
      }
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
      let tmpDir = null
      try {
        const page = await context.newPage()
        await page.addInitScript(([s, l]) => { window.__SPEC__ = s; window.__LAYOUT__ = l }, [S, L])
        await page.goto(pathToFileURL(path.join(here, 'storyboard.html')).href)
        await page.waitForFunction('window.ready === true || Boolean(window.__ERROR__)', { timeout: 10000 })
        const pageErr = await page.evaluate(() => window.__ERROR__ || null)
        if (pageErr) throw new Error(`storyboard error: ${pageErr}`)

        const h = await page.evaluate(() => document.getElementById('wrap').offsetHeight)
        const clip = { x: 0, y: 0, width: 1280, height: Math.min(h + (h % 2), 900) }
        tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-'))
        const times = []
        for (let t = -300; t <= total + 500; t += 1000 / fps) times.push(t)
        for (let i = 0; i < times.length; i++) {
          await page.evaluate((t) => window.seek(t), times[i])
          await page.screenshot({ path: path.join(tmpDir, `f${String(i).padStart(4, '0')}.png`), clip })
        }
        const keys = [-300, ...[.2, .5, .8].map((p) => Math.round(total * p)), total + 400]
        for (let i = 0; i < keys.length; i++) {
          await page.evaluate((t) => window.seek(t), keys[i])
          await page.screenshot({ path: path.join(tmpDir, `k${i}.png`), clip })
        }
        const ff = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a])
        const hold = Math.round(fps * 0.8)
        ff('-framerate', String(fps), '-i', path.join(tmpDir, 'f%04d.png'), '-vf', `tpad=stop_mode=clone:stop=${hold},scale=1280:-2`, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(out, `${id}.mp4`))
        ff(...keys.flatMap((_, i) => ['-i', path.join(tmpDir, `k${i}.png`)]), '-filter_complex', keys.map((_, i) => `[${i}]scale=640:-2,pad=iw+6:ih:0:0:white[s${i}]`).join(';') + ';' + keys.map((_, i) => `[s${i}]`).join('') + `hstack=inputs=${keys.length}`, '-frames:v', '1', '-update', '1', path.join(out, `${id}-strip.png`))

        const where = {}; for (const a of S.actors || []) where[a.id] = a.at
        const title = (z) => (L.zones[z] && (L.zones[z].title || L.zones[z].label)) || (Array.isArray(z) ? `(${z})` : z)
        const rows = [...(S.steps || [])].sort((a, b) => a.t - b.t).map((s) => {
          let fromTo = ''
          if (s.do === 'move') { fromTo = `${title(where[s.actor])} → ${title(s.to)}`; where[s.actor] = s.to }
          const who = (S.actors || []).find((a) => a.id === s.actor)
          return `| ${sec(s.t)}–${sec(s.t + (s.dur || 0))} s | ${who ? who.label || who.id : title(s.actor)} | ${s.do} | ${fromTo} | ${s.note || ''} |`
        })
        fs.writeFileSync(path.join(out, `${id}.md`), [
          `### ${id} ${S.name}`, '', `**Kind:** ${S.kind || derivedKind} (derived: ${derivedKind})`,
          `**Shows:** ${S.intent || ''}`, `**Plays when:** ${S.trigger || ''} (${S.frequency || '?'}). **Length:** ${sec(total)} s${S.maxMs ? `, at most ${sec(S.maxMs)} s` : ''}.`,
          `**Starts:** ${(S.actors || []).map((a) => `${a.label || a.id} at ${title(a.at)}`).join('; ')}.`, `**Ends:** ${S.end || ''}`, '',
          '| When | What | Does | From → to | In words |', '|---|---|---|---|---|', ...rows, '',
          (S.sound || []).length ? `**Sounds:** ${S.sound.map((c) => `${c.cue} at ${sec(c.t)} s`).join(', ')}.` : '**Sounds:** none marked.',
          S.speed ? `**Speed setting:** fast ×${S.speed.fast ?? 0.5}; instant: ${S.speed.instant || 'jump to the end state'}.` : '', '',
        ].join('\n'))
        if (warn.length) bad++
        console.log(`${id}: ${sec(total)} s, ${times.length} frames [${derivedKind}]${warn.length ? ' | WARN ' + warn.join('; ') : ''}`)
      } catch (e) {
        console.error(`${id}: FAILED recording — ${e.message}`)
        bad++
      } finally {
        if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true })
        await context.close()
      }
    }
  } finally {
    await browser.close()
  }
  process.exit(bad ? 3 : 0)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main()
}
