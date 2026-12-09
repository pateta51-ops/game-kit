export type Cell = Readonly<{ x: number; y: number }>;
export type Rect = Cell & Readonly<{ width: number; height: number }>;
export type Pose = Cell & Readonly<{ rot: number }>;
export type Footprint<P> = readonly Readonly<{
  dx: number;
  dy: number;
  payload: P;
}>[];
export type Piece<P> = Readonly<{
  id: string;
  footprint: Footprint<P>;
  at: Pose;
}>;
export type Grid<P> = Readonly<{ pieces: readonly Piece<P>[]; bounds?: Rect }>;
export type PlacedCell<P> = Cell & Readonly<{ payload: P }>;
export type CoveredCell<P> = PlacedCell<P> &
  Readonly<{ stack: readonly Piece<P>[] }>;
export type Contact = "edge" | "edgeOrCorner";

const rotations = [0, 90, 180, 270];
const key = ({ x, y }: Cell) => `${x},${y}`;

export function createGrid<P = never>(bounds?: Rect): Grid<P> {
  if (bounds && (![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isSafeInteger) || bounds.width < 1 || bounds.height < 1))
    throw new RangeError("Expected bounds of whole cells");
  return bounds ? { pieces: [], bounds } : { pieces: [] };
}

function extent(cells: readonly Cell[]) {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const { x, y } of cells) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return { left, top, right, bottom };
}

export function cellsOf<P>({ footprint, at }: Piece<P>): PlacedCell<P>[] {
  if (at.rot % 90 !== 0)
    throw new RangeError("Expected a multiple of 90 degrees");
  const turns = ((at.rot % 360) / 90 + 4) % 4;
  let offsets = footprint.map(({ dx, dy, payload }) => ({
    x: dx,
    y: dy,
    payload,
  }));
  for (let turn = 0; turn < turns; turn++) {
    offsets = offsets.map(({ x, y, payload }) => ({ x: -y, y: x, payload }));
  }
  const { left, top } = extent(offsets);
  return offsets.map(({ x, y, payload }) => ({
    x: at.x + (x - left),
    y: at.y + (y - top),
    payload,
  }));
}

function contains(bounds: Rect, { x, y }: Cell): boolean {
  return (
    x >= bounds.x &&
    y >= bounds.y &&
    x < bounds.x + bounds.width &&
    y < bounds.y + bounds.height
  );
}

function checkPlacement<P>(grid: Grid<P>, piece: Piece<P>): void {
  const { x, y, rot } = piece.at;
  if (!Number.isInteger(x) || !Number.isInteger(y) || rot % 90 !== 0)
    throw new RangeError(
      "Expected integer coordinates and a multiple of 90 degrees",
    );
  const bounds = grid.bounds;
  if (bounds && !cellsOf(piece).every((cell) => contains(bounds, cell))) {
    throw new RangeError("Piece is outside the grid bounds");
  }
}

export function add<P>(grid: Grid<P>, piece: Piece<P>): Grid<P> {
  if (grid.pieces.some(({ id }) => id === piece.id))
    throw new Error("Duplicate piece id");
  checkPlacement(grid, piece);
  return { ...grid, pieces: [...grid.pieces, piece] };
}

export function remove<P>(grid: Grid<P>, id: string): Grid<P> {
  const pieces = grid.pieces.filter((piece) => piece.id !== id);
  return pieces.length === grid.pieces.length ? grid : { ...grid, pieces };
}

export function move<P>(
  grid: Grid<P>,
  id: string,
  at: Pose,
  layer: "top" | "under",
): Grid<P> {
  const old = grid.pieces.find((piece) => piece.id === id);
  if (!old) return grid;
  const piece = { ...old, at };
  checkPlacement(grid, piece);
  const { pieces } = remove(grid, id);
  return {
    ...grid,
    pieces: layer === "top" ? [...pieces, piece] : [piece, ...pieces],
  };
}

function top<P>(grid: Grid<P>, { x, y }: Cell) {
  for (let i = grid.pieces.length - 1; i >= 0; i--) {
    const piece = grid.pieces[i]!;
    const cell = cellsOf(piece).find((other) => other.x === x && other.y === y);
    if (cell) return { piece, payload: cell.payload };
  }
  return null;
}

export function topAt<P>(grid: Grid<P>, cell: Cell): Piece<P> | null {
  return top(grid, cell)?.piece ?? null;
}

export function visible<P>(grid: Grid<P>, cell: Cell): P | null {
  return top(grid, cell)?.payload ?? null;
}

function overlapping<P>(grid: Grid<P>, id: string, above: boolean): Piece<P>[] {
  const index = grid.pieces.findIndex((piece) => piece.id === id);
  if (index < 0) return [];
  const cells = new Set(cellsOf(grid.pieces[index]!).map(key));
  const candidates = above
    ? grid.pieces.slice(index + 1)
    : grid.pieces.slice(0, index);
  return candidates.filter((piece) =>
    cellsOf(piece).some((cell) => cells.has(key(cell))),
  );
}

export function under<P>(grid: Grid<P>, id: string): Piece<P>[] {
  return overlapping(grid, id, false);
}

export function over<P>(grid: Grid<P>, id: string): Piece<P>[] {
  return overlapping(grid, id, true);
}

function contact(a: readonly Cell[], b: readonly Cell[], by: Contact): boolean {
  const cells = new Set(b.map(key));
  const offsets = by === "edge" ? edge : edge.concat(corners);
  return a.some(({ x, y }) =>
    offsets.some(([dx, dy]) => cells.has(key({ x: x + dx, y: y + dy }))),
  );
}

const edge: readonly (readonly [number, number])[] = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const corners: readonly (readonly [number, number])[] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export function touches<P>(
  grid: Grid<P>,
  a: string,
  b: string,
  by: Contact = "edge",
): boolean {
  const first = grid.pieces.find(({ id }) => id === a);
  const second = grid.pieces.find(({ id }) => id === b);
  return !!first && !!second && contact(cellsOf(first), cellsOf(second), by);
}

export function connected<P>(
  grid: Grid<P>,
  ids: readonly string[],
  by: Contact = "edge",
): boolean {
  const unique = new Set(ids);
  const remaining = grid.pieces.filter(({ id }) => unique.has(id)).map(cellsOf);
  if (!remaining.length || remaining.length !== unique.size) return false;
  const reached = [remaining.pop()!];
  for (const cells of reached) {
    for (let i = remaining.length - 1; i >= 0; i--) {
      if (contact(cells, remaining[i]!, by))
        reached.push(...remaining.splice(i, 1));
    }
  }
  return remaining.length === 0;
}

export function placements<P>(
  grid: Grid<P>,
  footprint: Footprint<P>,
  predicate: (cells: readonly CoveredCell<P>[], pose: Pose) => boolean,
  near = 1,
): Pose[] {
  if (!footprint.length) return [];
  if (!Number.isSafeInteger(near) || near < 0)
    throw new RangeError("Expected a nonnegative integer margin");
  const stacks = new Map<string, Piece<P>[]>();
  const occupied = grid.pieces.flatMap((piece) => {
    const cells = cellsOf(piece);
    for (const cell of cells) {
      const k = key(cell);
      const stack = stacks.get(k);
      if (stack) stack.push(piece);
      else stacks.set(k, [piece]);
    }
    return cells;
  });
  const bounds = grid.bounds;
  const overlapsWindow = !bounds && occupied.length > 0;
  let window = { left: 0, top: 0, right: 0, bottom: 0 };
  if (bounds) {
    window = {
      left: bounds.x,
      top: bounds.y,
      right: bounds.x + (bounds.width - 1),
      bottom: bounds.y + (bounds.height - 1),
    };
  } else if (overlapsWindow) {
    const { left, top, right, bottom } = extent(occupied);
    window = {
      left: left - near,
      top: top - near,
      right: right + near,
      bottom: bottom + near,
    };
  }
  if (!Object.values(window).every(Number.isSafeInteger))
    throw new RangeError("Placement window exceeds safe integer coordinates");

  const result: Pose[] = [];
  for (const rot of rotations) {
    const offsets = cellsOf({ id: "", footprint, at: { x: 0, y: 0, rot } });
    const { right: dx, bottom: dy } = extent(offsets);
    const left = window.left - (overlapsWindow ? dx : 0);
    const top = window.top - (overlapsWindow ? dy : 0);
    const right = window.right - (bounds ? dx : 0);
    const bottom = window.bottom - (bounds ? dy : 0);
    if (left > right || top > bottom) continue;
    if (![left, top, right + dx, bottom + dy].every(Number.isSafeInteger))
      throw new RangeError("Placement window exceeds safe integer coordinates");
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const pose = { x, y, rot };
        if (
          overlapsWindow &&
          !offsets.some(
            (offset) =>
              x + offset.x >= window.left &&
              x + offset.x <= window.right &&
              y + offset.y >= window.top &&
              y + offset.y <= window.bottom,
          )
        )
          continue;
        const cells = offsets.map((offset) => {
          const cell = {
            x: x + offset.x,
            y: y + offset.y,
            payload: offset.payload,
          };
          return { ...cell, stack: stacks.get(key(cell)) ?? [] };
        });
        if (predicate(cells, pose)) result.push(pose);
      }
    }
  }
  return result;
}
