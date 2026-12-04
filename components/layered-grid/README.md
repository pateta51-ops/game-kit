Layer pieces on integer cells and query coverage, contact, and candidate placements.

<!-- prettier-ignore-start -->

## Use it in 10 lines

```ts
import { add, createGrid, placements, visible } from '../kit/layered-grid/index.ts'
const footprint = [{ dx: 0, dy: 0, payload: 'sample' }]
const grid = add(createGrid(), { id: 'a', footprint, at: { x: 0, y: 0, rot: 0 } })
const supported = placements(grid, footprint, (cells) => cells.every((cell) => cell.stack.length > 0))
console.log(visible(grid, { x: 0, y: 0 }), supported.length) // sample, 4
```

<!-- prettier-ignore-end -->

## Rules for agents

- Store the grid as JSON. Pass the grid first to each call except `createGrid` and `cellsOf`. Keep returned state after each update. Use unique ids and nonempty footprints with distinct integer offsets and JSON payloads.
- `cellsOf` returns absolute coordinates with payloads in footprint order. Set `rot` to clockwise degrees (multiples of 90), with x to the right and y down. The rotated bounding box starts at `at`; offsets are relative to their minima.
- `add` puts a piece on top. `move` puts it on top or, with `'under'`, at the bottom. Duplicate ids, invalid poses, and out-of-bounds updates throw. Coordinates must be finite integers. Removing or moving an unknown id returns the original grid.
- `topAt` and `visible` give the top piece and payload respectively, or null for an empty cell. `under` and `over` list overlapping pieces in bottom-to-top order.
- `touches` and `connected` take ids. Both use whole footprints, including blank cells. For rules based on visible payloads, build the contact graph from `visible`. Contact includes overlap and shared edges, plus corners with `'edgeOrCorner'`. An empty set or an unknown id makes `connected` false.
- `createGrid` accepts optional bounds `{ x, y, width, height }` with exclusive upper edges. `placements` requires every cell to fit inside explicit bounds. On an occupied unbounded grid it requires at least one cell inside the occupied rectangle expanded by `near` cells (default 1). On an empty unbounded grid it tries all rotations at the origin. A search window outside safe integer coordinates throws `RangeError`.
- `placements` returns accepted poses in rotation, y, x order, including symmetric rotations. The predicate receives each candidate cell and its existing `stack` of pieces, bottom to top, plus the candidate pose. Supply support, column restrictions, or any other placement rules in that predicate.
- Model half-width pieces by using a finer grid, for example two cells across for a full-width piece and one for a half-width piece. Use [grid-map](../grid-map/README.md) for square-grid routing, walls or line of sight, and [board-model](../board-model/README.md) for movement on a space graph.
