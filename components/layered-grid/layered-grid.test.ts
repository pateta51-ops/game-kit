import { readFileSync } from "node:fs";
import ts from "typescript";
import { expect, it } from "vitest";
import * as grid from "./index.ts";
import {
  add,
  cellsOf,
  connected,
  createGrid,
  move,
  over,
  placements,
  remove,
  topAt,
  touches,
  under,
  visible,
  type Piece,
} from "./index.ts";

const at = (x: number, y: number, rot = 0) => ({ x, y, rot });
const rectangle = (width: number, height: number) =>
  Array.from({ length: width * height }, (_, i) => ({
    dx: i % width,
    dy: Math.floor(i / width),
    payload: i,
  }));
const tall = rectangle(2, 3);
const wide = rectangle(3, 2);
const elbow = [tall[0]!, tall[1]!, tall[2]!];
const piece = (
  id: string,
  footprint: typeof tall,
  x = 0,
  y = 0,
  rot = 0,
): Piece<number> => ({ id, footprint, at: at(x, y, rot) });
const base = piece("a", tall);
const rotations = [0, 90, 180, 270];

it("finds all edge-adjacent nonoverlapping poses of a 2×3 rectangle", () => {
  const board = add(createGrid(), base);
  const poses = placements(
    board,
    tall,
    (cells, pose) =>
      cells.every((cell) => !cell.stack.length) &&
      touches(add(board, { id: "b", footprint: tall, at: pose }), "a", "b"),
  );
  expect(poses).toContainEqual(at(0, -3));
  // Each tall pose has 2×3 horizontal and 2×5 vertical offsets; each wide pose has 2×4 of each.
  expect(poses).toHaveLength(64);
});

it("turns clockwise and returns to the original offsets and payloads after four turns", () => {
  let shape = elbow;
  for (let i = 0; i < 4; i++) {
    shape = cellsOf(piece("b", shape, 0, 0, 90)).map(({ x, y, payload }) => ({
      dx: x,
      dy: y,
      payload,
    }));
    if (i === 0)
      expect(shape.map(({ dx, dy }) => [dx, dy])).toEqual([
        [1, 0],
        [1, 1],
        [0, 0],
      ]);
  }
  expect(shape).toEqual(elbow);
  expect(cellsOf(piece("b", elbow, 0, 0, -90))).toEqual(
    cellsOf(piece("b", elbow, 0, 0, 270)),
  );
});

it("counts a corner only in edgeOrCorner mode", () => {
  const board = add(add(createGrid(), base), piece("b", wide, 2, 3));
  expect(touches(board, "a", "b", "edge")).toBe(false);
  expect(touches(board, "a", "b", "edgeOrCorner")).toBe(true);
});

it("checks bounded fits and full support using the covered stacks", () => {
  const board = add(
    createGrid<number>({ x: 0, y: 0, width: 3, height: 3 }),
    base,
  );
  expect(placements(board, tall, () => true)).toHaveLength(8);
  expect(
    placements(board, wide, (cells) =>
      cells.every(({ stack }) => stack.length > 0),
    ),
  ).toEqual([at(0, 0, 90), at(0, 0, 270)]);
  expect(() => add(board, piece("b", wide, 1))).toThrow();
  expect(() => move(board, "a", at(-1, 0), "top")).toThrow();
  expect(placements(createGrid(), tall, () => true)).toEqual(
    rotations.map((rot) => at(0, 0, rot)),
  );
});

it("moves between the ends of the stack and removes without mutating JSON state", () => {
  const board = add(
    add(add(createGrid(), base), piece("b", wide)),
    piece("c", elbow),
  );
  const before: unknown = JSON.parse(JSON.stringify(board));
  const bottom = move(board, "c", at(0, 0), "under");
  expect(under(bottom, "b").map(({ id }) => id)).toEqual(["c", "a"]);
  expect(over(bottom, "c").map(({ id }) => id)).toEqual(["a", "b"]);
  const lifted = move(bottom, "c", at(1, 0, 90), "top");
  expect(topAt(lifted, at(1, 0))?.id).toBe("c");
  expect(topAt(remove(lifted, "c"), at(1, 0))?.id).toBe("b");
  expect(board).toEqual(before);
  expect(() => add(board, base)).toThrow();
});

it.each([at(0, 0, 45), at(Infinity, 0), at(0, 0.5)])(
  "rejects invalid poses on unbounded grids (%j)",
  (pose) => {
    const board = add(createGrid(), base);
    expect
      .soft(() => add(board, { ...base, id: "b", at: pose }))
      .toThrow(RangeError);
    expect(() => move(board, "a", pose, "top")).toThrow(RangeError);
  },
);

it("returns the original grid when moving an unknown id", () => {
  const board = add(createGrid(), base);
  expect(move(board, "unknown", at(1, 1), "top")).toBe(board);
});

it.each([[], ["a", "unknown"]].map((ids) => ({ ids })))(
  "rejects connectivity for $ids",
  ({ ids }) => {
    expect(connected(add(createGrid(), base), ids)).toBe(false);
  },
);

it("rejects a placement window beyond safe integer coordinates", () => {
  const board = add(
    createGrid(),
    piece("a", tall, Number.MAX_SAFE_INTEGER - 1),
  );
  expect(() =>
    placements(board, tall, () => {
      throw new Error("Predicate called for an unsafe window");
    }),
  ).toThrow(RangeError);
});

function model({ footprint, at: pose }: Piece<number>) {
  const left = Math.min(...footprint.map(({ dx }) => dx));
  const top = Math.min(...footprint.map(({ dy }) => dy));
  const right = Math.max(...footprint.map(({ dx }) => dx));
  const bottom = Math.max(...footprint.map(({ dy }) => dy));
  return footprint.map(({ dx, dy, payload }) => {
    const offsets: [number, number][] = [
      [dx - left, dy - top],
      [bottom - dy, dx - left],
      [right - dx, bottom - dy],
      [dy - top, right - dx],
    ];
    const [x, y] = offsets[pose.rot / 90]!;
    return { x: x + pose.x, y: y + pose.y, payload };
  });
}

function samples() {
  let seed = 544;
  const pick = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 16) % n;
  };
  return Array.from({ length: 40 }, () =>
    [tall, wide, elbow].map((shape, i) =>
      piece(String(i), shape, pick(7) - 3, pick(7) - 3, rotations[pick(4)]),
    ),
  );
}

const key = ({ x, y }: { x: number; y: number }) => `${x},${y}`;
const stackBoard = (pieces: Piece<number>[]) =>
  pieces.reduce(add, createGrid<number>());

it("matches seeded per-cell stack replay for topAt and visible", () => {
  for (const pieces of samples()) {
    const board = stackBoard(pieces);
    const stacks = new Map<
      string,
      { piece: Piece<number>; payload: number }[]
    >();
    for (const p of pieces)
      for (const cell of model(p)) {
        const cellKey = key(cell);
        stacks.set(cellKey, [
          ...(stacks.get(cellKey) ?? []),
          { piece: p, payload: cell.payload },
        ]);
      }
    for (let y = -4; y <= 6; y++)
      for (let x = -4; x <= 6; x++) {
        const top = stacks.get(key({ x, y }))?.at(-1);
        expect(topAt(board, { x, y })).toEqual(top?.piece ?? null);
        expect(visible(board, { x, y })).toBe(top?.payload ?? null);
      }
  }
});

it("matches seeded cell-by-cell contact and connectivity", () => {
  for (const pieces of samples())
    for (const by of ["edge", "edgeOrCorner"] as const) {
      const board = stackBoard(pieces);
      const contact = (a: Piece<number>, b: Piece<number>) =>
        model(a).some((p) =>
          model(b).some((q) => {
            const dx = Math.abs(p.x - q.x);
            const dy = Math.abs(p.y - q.y);
            return by === "edge" ? dx + dy <= 1 : Math.max(dx, dy) <= 1;
          }),
        );
      for (const a of pieces)
        for (const b of pieces)
          expect(touches(board, a.id, b.id, by)).toBe(contact(a, b));
      const [a, b, c] = pieces;
      const links =
        Number(contact(a!, b!)) +
        Number(contact(a!, c!)) +
        Number(contact(b!, c!));
      expect(
        connected(
          board,
          pieces.map(({ id }) => id),
          by,
        ),
      ).toBe(links >= 2);
    }
});

it("matches seeded exhaustive placement and predicate coverage in each window", () => {
  for (const pieces of samples()) {
    const board = stackBoard(pieces);
    const occupied = pieces.flatMap(model);
    const left = Math.min(...occupied.map(({ x }) => x)) - 2;
    const top = Math.min(...occupied.map(({ y }) => y)) - 2;
    const right = Math.max(...occupied.map(({ x }) => x)) + 2;
    const bottom = Math.max(...occupied.map(({ y }) => y)) + 2;
    const expected = [];
    const supported = [];
    for (const rot of rotations)
      for (let y = top - 1; y <= bottom; y++)
        for (let x = left - 1; x <= right; x++) {
          const cells = model(piece("candidate", elbow, x, y, rot));
          if (
            cells.some(
              ({ x, y }) => x >= left && x <= right && y >= top && y <= bottom,
            )
          ) {
            expected.push(at(x, y, rot));
            if (
              cells.some((cell) =>
                occupied.some((other) => key(cell) === key(other)),
              )
            )
              supported.push(at(x, y, rot));
          }
        }
    expect(placements(board, elbow, () => true, 2)).toEqual(expected);
    expect(
      placements(
        board,
        elbow,
        (cells) => cells.some(({ stack }) => stack.length > 0),
        2,
      ),
    ).toEqual(supported);
  }
});

it("executes the README support recipe", () => {
  const readme = readFileSync(new URL("./README.md", import.meta.url), "utf8");
  const code = readme.match(/```ts\r?\n([\s\S]*?)```/)?.[1] ?? "";
  expect(code).not.toBe("");
  const js = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const results: unknown[][] = [];
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const run = new Function("require", "exports", "console", js) as (
    load: (path: string) => typeof grid,
    exports: object,
    console: { log: (...args: unknown[]) => void },
  ) => void;
  run(() => grid, {}, { log: (...args: unknown[]) => results.push(args) });
  expect(results).toEqual([["sample", 4]]);
});

it("refuses bounds that are not whole cells", () => {
  expect(() => grid.createGrid({ x: 0, y: 0, width: 2.5, height: 1 })).toThrow(RangeError);
  expect(() => grid.createGrid({ x: 0.5, y: 0, width: 2, height: 1 })).toThrow(RangeError);
  expect(() => grid.createGrid({ x: 0, y: 0, width: 0, height: 1 })).toThrow(RangeError);
  expect(grid.createGrid({ x: -2, y: 0, width: 2, height: 1 }).bounds).toEqual({ x: -2, y: 0, width: 2, height: 1 });
});
