import { useState, type ReactNode } from 'react'
import type { ZoneView } from '../card-zones/index.ts'
import { planBoard, type BoardPlanOpts, type Placed, type ZonePlan } from './geometry.ts'
import './player-board.css'

export interface SlotInfo { zone: string; id: string | null; index: number; scale: number; fan: boolean; plan: Placed<unknown> }
export interface PlayerBoardProps extends BoardPlanOpts {
  /** board-layout ZoneLayout: `w`, `h` and `zones[id].r = [x, y, w, h]`, design pixels. */
  layout: { w: number; h: number; zones: Record<string, { r: readonly number[] }> }
  /** Cards per zone id (a card-zones ZoneView). */
  views: Readonly<Record<string, ZoneView | undefined>>
  /** The mat image under the zones. */
  mat?: string
  /** Draw only this band `[fx, fy, fw, fh]` of the mat image (the image's own pixels), scaled to fill the mat. */
  matRect?: readonly [number, number, number, number]
  /** Offset the mat inside the board's box, design pixels. Zones stay relative to the box, not the mat. */
  matInset?: { x: number; y: number }
  /** Rem per design pixel (default 1/32): a table scale grows everything. */
  rem?: number
  /** Zone ids to draw (default: all in the layout). */
  only?: readonly string[]
  /** The game draws the card (or its back for `id === null`) in its slot, sized by the slot. */
  slot: (s: SlotInfo) => ReactNode
  /** Extra content inside a zone (a label, a count). */
  zoneExtra?: (zone: string, plan: ZonePlan) => ReactNode
}

/** A mat with named zones; each zone is a motion anchor (`data-zone`, `data-place`) and holds card slots the game fills. */
export function PlayerBoard(p: PlayerBoardProps) {
  const [nat, setNat] = useState<[number, number] | null>(null)
  const k = p.rem ?? 1 / 32
  const r = (n: number) => `${n * k}rem`
  const ids = (p.only ?? Object.keys(p.layout.zones)).filter((id) => p.layout.zones[id])
  const plan = planBoard(Object.fromEntries(ids.map((id) => [id, p.layout.zones[id]!.r])), Object.fromEntries(ids.map((id) => [id, p.views[id]?.cards])), p)
  const inset = p.matInset ? { inset: 'auto', left: r(p.matInset.x), top: r(p.matInset.y), width: r(p.layout.w), height: r(p.layout.h) } as const : undefined
  return (
    <div data-part="player-board" style={{ position: 'relative', width: r(p.layout.w), height: r(p.layout.h) }}>
      {p.mat && !p.matRect && <img data-part="mat" src={p.mat} alt="" style={inset} />}
      {p.mat && p.matRect && (
        <div data-part="mat" style={{ overflow: 'hidden', ...inset }}>
          <img data-part="mat-band" src={p.mat} alt="" ref={(el) => { if (nat === null && el?.complete === true && el.naturalWidth > 0) setNat([el.naturalWidth, el.naturalHeight]) }} onLoad={(e) => setNat([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])}
            style={{ position: 'absolute', maxWidth: 'none', visibility: nat ? undefined : 'hidden',
              width: nat ? `${nat[0] / p.matRect[2] * 100}%` : undefined, height: nat ? `${nat[1] / p.matRect[3] * 100}%` : undefined,
              left: `${-p.matRect[0] / p.matRect[2] * 100}%`, top: `${-p.matRect[1] / p.matRect[3] * 100}%` }} />
        </div>
      )}
      {ids.map((id) => {
        const z = plan[id]!
        return (
          <div key={id} data-part="zone" data-zone={id} data-place={id} data-count={z.placed.length} data-rows={z.rows} data-fan={z.fan || undefined}
            style={{ position: 'absolute', left: r(z.rect.x), top: r(z.rect.y), width: r(z.rect.w), height: r(z.rect.h) }}>
            {p.zoneExtra?.(id, z)}
            {z.placed.map((c, i) => (
              <div key={c.item.index} data-part="slot" data-index={c.item.index} data-overlap={c.overlap || undefined}
                style={{ position: 'absolute', left: r(c.x - z.rect.x), top: r(c.y - z.rect.y), width: r(c.w), height: r(c.h), zIndex: i }}>
                {p.slot({ zone: id, id: c.item.id, index: c.item.index, scale: z.scale ?? 1, fan: z.fan, plan: c })}
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )
}
