export type DoomStep = { from: string; to: string }
export type Reach = { winnable: string[]; reached: number; doom: DoomStep[] }

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

export function reachability(start: string, next: (key: string) => string[], isGoal: (key: string) => boolean, limit: number): Reach {
  const seen = new Set([start])
  const queue = [start]
  const edges = new Map<string, Set<string>>()
  const back = new Map<string, Set<string>>()
  for (let i = 0; i < queue.length; i++) {
    const s = queue[i]!
    const out = new Set<string>()
    edges.set(s, out)
    for (const n of next(s)) {
      out.add(n)
      let r = back.get(n)
      if (!r) back.set(n, (r = new Set()))
      r.add(s)
      if (!seen.has(n)) {
        if (seen.size >= limit) throw new Error(`reachability: more than ${limit} keys reached (limit ${limit})`)
        seen.add(n)
        queue.push(n)
      }
    }
  }
  const win = new Set([...seen].filter(isGoal))
  const work = [...win]
  for (let i = 0; i < work.length; i++) {
    for (const p of back.get(work[i]!) ?? []) if (!win.has(p)) { win.add(p); work.push(p) }
  }
  const doom: DoomStep[] = []
  for (const s of win) for (const t of edges.get(s) ?? []) if (!win.has(t)) doom.push({ from: s, to: t })
  doom.sort((a, b) => cmp(a.from, b.from) || cmp(a.to, b.to))
  return { winnable: [...win].sort(cmp), reached: seen.size, doom }
}
