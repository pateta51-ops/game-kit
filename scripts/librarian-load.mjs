#!/usr/bin/env node
// K914: the kit librarian's load list. Prints the files a librarian session reads in full before it answers a planner, the kit tag they are read at and the part count, so every answer can name the tag it was checked against.
// Usage: node scripts/librarian-load.mjs [<kit checkout>] [--json]
// The count is the catalogue's (what the librarian reads); it exits 1 when the catalogue and the components folder disagree, or a file of the list is missing.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2), json = args.includes('--json')
const top = path.resolve(args.find((a) => !a.startsWith('--')) ?? path.join(import.meta.dirname, '..'))
const LOAD = ['AGENTS.md', 'docs/CATALOG.md', 'docs/recipes/mechanics.md', 'docs/recipes/agent-workflow.md', ...['engine-core', 'card-language', 'card-harness', 'sim-pool'].map((p) => `components/${p}/README.md`)]
const rd = (f) => { try { return fs.readFileSync(path.join(top, f), 'utf8') } catch { return null } }
const files = LOAD.map((f) => ({ file: f, bytes: rd(f) === null ? null : Buffer.byteLength(rd(f)) }))
const parts = (rd('docs/CATALOG.md') ?? '').split(/\r?\n/).filter((l) => /^\| \[`[\w-]+`\]\(#[\w-]+\) \|/.test(l)).length
let folders = 0
try { folders = fs.readdirSync(path.join(top, 'components')).filter((d) => fs.existsSync(path.join(top, 'components', d, 'component.json'))).length } catch { /* no components folder */ }
const g = spawnSync('git', ['-C', top, 'describe', '--tags', '--always'], { encoding: 'utf8' })
const tag = g.status === 0 ? g.stdout.trim() : 'no tag'
const probs = [...files.filter((f) => f.bytes === null).map((f) => `${f.file} is missing`), ...(parts === folders ? [] : [`docs/CATALOG.md lists ${parts} parts, the components folder holds ${folders}: run node scripts/catalog.mjs`])]
if (json) console.log(JSON.stringify({ tag, parts, files, problems: probs }))
else {
  console.log(`Kit librarian load list: kit ${tag}, ${parts} parts`)
  for (const f of files) console.log(`- ${f.file}${f.bytes === null ? '' : ` (${Math.round(f.bytes / 1024)} KB)`}`)
  console.log(`Read all ${files.length} in full (${Math.round(files.reduce((n, f) => n + (f.bytes ?? 0), 0) / 1024)} KB), then answer with the tag above.`)
}
for (const p of probs) console.error('librarian-load: ' + p)
process.exit(probs.length ? 1 : 0)
