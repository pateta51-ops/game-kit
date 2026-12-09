// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BoardViewport, type BoardViewportHandle } from "./ui.ts";

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function board(speed = 0, wheel?: "pan") {
  const ref = createRef<BoardViewportHandle>();
  const click = vi.fn();
  const result = render(
    <BoardViewport ref={ref} bounds={[0, 0, 400, 200]} speed={speed} {...(wheel ? { wheel } : {})}>
      <button onClick={click}>Piece</button>
    </BoardViewport>,
  );
  return {
    ...result,
    ref,
    click,
    piece: result.getByRole("button"),
    root: result.container.firstElementChild!,
  };
}

const focusRect = [100, 50, 100, 50] as const;

it("keeps the exact upright transform and view output without rotate", () => {
  const { ref, root } = board();
  const style = (root.firstElementChild as HTMLElement).style;
  expect(style.transform).toBe("translate(0px, 0px) scale(0.5)");
  act(() => { void ref.current!.focus(focusRect); });
  expect(style.transform).toBe("translate(-200px, -100px) scale(2)");
  expect(JSON.stringify(ref.current!.view)).toBe('{"x":-200,"y":-100,"scale":2}');
});

it.each([0, 1])("rotates immediately with speed %i or reduced motion", async (speed) => {
  if (speed) vi.stubGlobal("matchMedia", () => ({ matches: true }));
  const { ref, root } = board(speed);
  const style = (root.firstElementChild as HTMLElement).style;
  await act(async () => {
    const done = ref.current!.focus(focusRect, { rotate: 90 });
    expect(ref.current!.view.rotate).toBe(90);
    await done;
  });
  expect(style.transform).toBe("translate(200px, -100px) scale(1) rotate(90deg)");
});

it("pans with a screen drag and keeps the rotation through pinch", () => {
  const { ref, piece } = board();
  act(() => { void ref.current!.focus([150, 75, 50, 50], { rotate: 90 }); });
  const before = ref.current!.view;
  const down = { pointerId: 1, button: 0, clientX: 50, clientY: 50 };
  fireEvent.pointerDown(piece, down);
  fireEvent.pointerMove(window, { ...down, clientX: 80, clientY: 40 });
  fireEvent.pointerUp(window, down);
  expect(ref.current!.view).toEqual({ x: before.x + 30, y: before.y - 10, scale: 2, rotate: 90 });
  fireEvent.pointerDown(piece, touchDown(1));
  fireEvent.pointerDown(piece, touchDown(2, 80));
  fireEvent.pointerMove(window, touchDown(2, 65));
  expect(ref.current!.view.scale).toBe(1);
  expect(ref.current!.view.rotate).toBe(90);
});

it.each(["fit", "focus"] as const)("returns upright after a rotate with %s", (reset) => {
  const { ref, root } = board();
  const style = (root.firstElementChild as HTMLElement).style;
  act(() => { void ref.current!.focus(focusRect, { rotate: 270 }); });
  expect(style.transform).toBe("translate(0px, 200px) scale(1) rotate(270deg)");
  act(() => { void (reset === "fit" ? ref.current!.fit() : ref.current!.focus(focusRect)); });
  expect(style.transform).toBe(reset === "fit" ? "translate(0px, 0px) scale(0.5)" : "translate(-200px, -100px) scale(2)");
});

it("holds a rotating focus until released, then eases its angle and keeps it on resize", async () => {
  let resize = () => {};
  vi.stubGlobal("ResizeObserver", class {
    constructor(cb: () => void) { resize = cb; }
    observe() {}
    disconnect() {}
  });
  const frames = animated();
  const { ref } = board(1);
  const release = ref.current!.hold();
  const done = ref.current!.focus(focusRect, { rotate: 90 });
  expect(frames).toHaveLength(0);
  act(() => release());
  act(() => frames.shift()!(275));
  expect(ref.current!.view.rotate).toBe(45);
  act(() => frames.shift()!(450));
  await done;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
  act(() => resize());
  expect(ref.current!.view).toEqual({ x: 250, y: -100, scale: 1, rotate: 90 });
});

it("allows a short drag to click a piece and suppresses the click after a pan", () => {
  const { ref, piece, click } = board();
  act(() => { void ref.current?.focus([100, 50, 100, 50]); });
  const down = { pointerId: 1, button: 0, clientX: 50, clientY: 50 };
  fireEvent.pointerDown(piece, down);
  fireEvent.pointerMove(piece, { ...down, clientX: 53 });
  fireEvent.pointerUp(piece, down);
  fireEvent.click(piece, { detail: 1 });
  expect(click).toHaveBeenCalledOnce();
  expect(ref.current?.view.x).toBe(-200);

  fireEvent.pointerDown(piece, down);
  fireEvent.pointerMove(window, { ...down, clientX: 80 });
  fireEvent.pointerUp(piece, down);
  fireEvent.click(piece, { detail: 1 });
  expect(click).toHaveBeenCalledOnce();
  expect(ref.current?.view.x).toBe(-170);

  fireEvent.click(piece, { detail: 0 });
  expect(click).toHaveBeenCalledTimes(2);
});

it("zooms with a cancelable non-passive wheel and removes the exact listener on unmount", () => {
  const add = vi.spyOn(HTMLElement.prototype, "addEventListener");
  const { root, ref, unmount } = board();
  const remove = vi.spyOn(root, "removeEventListener");
  const wheel = () =>
    new WheelEvent("wheel", {
      deltaY: -100,
      cancelable: true,
      clientX: 80,
      clientY: 30,
    });
  const event = wheel();
  fireEvent(root, event);
  expect(event.defaultPrevented).toBe(true);
  expect(ref.current!.view.scale).toBeGreaterThan(0.5);
  const listener = add.mock.calls.find(
    ([type, , options]) =>
      type === "wheel" &&
      typeof options === "object" &&
      options.passive === false,
  );
  expect(listener).toBeDefined();
  unmount();
  expect(remove).toHaveBeenCalledWith("wheel", listener![1]);
  const detached = wheel();
  fireEvent(root, detached);
  expect(detached.defaultPrevented).toBe(false);
});

it("animates focus from the current view and fits immediately", () => {
  const frames: FrameRequestCallback[] = [];
  vi.spyOn(window.performance, "now").mockReturnValue(100);
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) =>
    frames.push(callback),
  );
  const { ref } = board(1);
  act(() => { void ref.current?.focus([100, 50, 100, 50]); });
  expect(ref.current?.view.scale).toBe(0.5);
  act(() => frames.shift()!(275));
  expect(ref.current?.view.scale).toBe(1.25);
  act(() => frames.shift()!(450));
  expect(ref.current?.view.scale).toBe(2);
  act(() => { void ref.current?.fit(); });
  expect(ref.current?.view.scale).toBe(0.5);
});

const touchDown = (id: number, x = 50) => ({
  pointerId: id,
  pointerType: 'touch',
  button: 0,
  clientX: x,
  clientY: 50,
});

it('clicks a piece after a mouse release outside left a stale contact', () => {
  const { piece, click } = board();
  const mouse = { pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1 };
  fireEvent.pointerDown(piece, { ...mouse, clientX: 50, clientY: 50 });
  fireEvent.pointerDown(piece, { ...mouse, pointerId: 2, clientX: 50 });
  fireEvent.pointerUp(piece, { ...mouse, pointerId: 2, buttons: 0 });
  fireEvent.click(piece, { detail: 1 });
  expect(click).toHaveBeenCalledOnce();
});

it('clicks a piece after a touch that ended in pointercancel', () => {
  const { piece, click } = board();
  fireEvent.pointerDown(piece, touchDown(1));
  fireEvent.pointerCancel(window, touchDown(1));
  fireEvent.pointerDown(piece, touchDown(2));
  fireEvent.pointerUp(piece, touchDown(2));
  fireEvent.click(piece, { detail: 1 });
  expect(click).toHaveBeenCalledOnce();
});

it('clicks a piece after a two-finger touch with no movement', () => {
  const { piece, click } = board();
  fireEvent.pointerDown(piece, touchDown(1));
  fireEvent.pointerDown(piece, touchDown(2, 80));
  fireEvent.pointerUp(piece, touchDown(2, 80));
  fireEvent.pointerUp(piece, touchDown(1));
  fireEvent.click(piece, { detail: 1 });
  expect(click).toHaveBeenCalledOnce();
});

it('clicks a piece when a stale touch contact is older than the timeout', () => {
  const { piece, click } = board();
  fireEvent.pointerDown(piece, touchDown(1));
  vi.spyOn(Event.prototype, 'timeStamp', 'get').mockReturnValue(99999);
  fireEvent.pointerDown(piece, touchDown(2));
  fireEvent.pointerUp(piece, touchDown(2));
  fireEvent.click(piece, { detail: 1 });
  expect(click).toHaveBeenCalledOnce();
});

it("K709 wheel pan: the wheel moves y and keeps the scale, shift or deltaX moves x, ctrl zooms; default zooms", () => {
  const send = (root: Element, init: WheelEventInit) => {
    const e = new WheelEvent("wheel", { cancelable: true, clientX: 80, clientY: 30, ...init });
    fireEvent(root, e);
    return e;
  };
  const tall = (wheel?: "pan") => {
    const b = board(0, wheel);
    act(() => { void b.ref.current?.focus([0, 0, 200, 200]); });
    act(() => { void b.ref.current?.focus([0, 0, 100, 50]); });
    return b;
  };
  const { root, ref } = tall("pan");
  const before = { ...ref.current!.view };
  const e = send(root, { deltaY: 20 });
  expect(e.defaultPrevented).toBe(true);
  expect(ref.current!.view.scale).toBe(before.scale);
  expect(ref.current!.view.y).toBeLessThan(before.y);
  expect(ref.current!.view.x).toBe(before.x);
  const y1 = ref.current!.view.y;
  send(root, { deltaY: -5 });
  expect(ref.current!.view.y).toBe(y1 + 5);
  send(root, { deltaY: 10, shiftKey: true });
  expect(ref.current!.view.y).toBe(y1 + 5);
  expect(ref.current!.view.x).toBeLessThan(before.x);
  const x1 = ref.current!.view.x;
  send(root, { deltaX: 3 });
  expect(ref.current!.view.x).toBe(x1 - 3);
  send(root, { deltaY: -100, ctrlKey: true });
  expect(ref.current!.view.scale).not.toBe(before.scale);

  cleanup();
  const plain = tall();
  const s0 = plain.ref.current!.view.scale;
  send(plain.root, { deltaY: -100 });
  expect(plain.ref.current!.view.scale).not.toBe(s0);
});

it("K709 wheel pan clamps at each board edge and shift keeps a real deltaX and deltaY", () => {
  const { root, ref } = board(0, "pan");
  act(() => { void ref.current?.focus([0, 0, 100, 50]); });
  const send = (init: WheelEventInit) => fireEvent(root, new WheelEvent("wheel", { cancelable: true, clientX: 80, clientY: 30, ...init }));
  const start = { ...ref.current!.view };
  expect(start.scale).toBe(2);
  send({ deltaY: 100000 });
  expect(ref.current!.view.y).toBe(-300);
  send({ deltaY: -100000 });
  expect(ref.current!.view.y).toBe(0);
  send({ deltaX: 100000 });
  expect(ref.current!.view.x).toBe(-600);
  send({ deltaX: -100000 });
  expect(ref.current!.view.x).toBe(0);
  send({ deltaX: 7, deltaY: 4, shiftKey: true });
  expect(ref.current!.view.x).toBe(-7);
  expect(ref.current!.view.y).toBe(-4);
  expect(ref.current!.view.scale).toBe(2);
});

it("focus resolves when the eased move ends, not before (K813)", async () => {
  vi.useFakeTimers();
  try {
    const { ref } = board(1);
    let done = false;
    const p = ref.current!.focus([100, 50, 100, 50]).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(300);
    await p;
    expect(done).toBe(true);
    expect(ref.current!.view.x).toBe(-200);
  } finally {
    vi.useRealTimers();
  }
});

it("focus resolves at once with speed 0 (K813)", async () => {
  const { ref } = board(0);
  await expect(ref.current!.focus([100, 50, 100, 50])).resolves.toBeUndefined();
});

it("an interrupted focus resolves: newer focus and user wheel (K813)", async () => {
  vi.useFakeTimers();
  try {
    const { ref, root } = board(1);
    let a = false;
    let b = false;
    const first = ref.current!.focus([100, 50, 100, 50]).then(() => (a = true));
    await vi.advanceTimersByTimeAsync(50);
    expect(a).toBe(false);
    const second = ref.current!.focus([0, 0, 100, 50]).then(() => (b = true));
    await first;
    expect(a).toBe(true);
    expect(b).toBe(false);
    fireEvent.wheel(root, { deltaY: -100 });
    await second;
    expect(b).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it("focus resolves on unmount, on fit() mid-move and on a resize refit mid-move (K813)", async () => {
  vi.useFakeTimers();
  try {
    let resize: () => void = () => {};
    vi.stubGlobal("ResizeObserver", class {
      constructor(cb: () => void) { resize = cb; }
      observe() {}
      disconnect() {}
    });
    const mid = async (stop: (b: ReturnType<typeof board>) => void) => {
      const b = board(1);
      let done = false;
      const p = b.ref.current!.focus([100, 50, 100, 50]).then(() => (done = true));
      await vi.advanceTimersByTimeAsync(50);
      expect(done).toBe(false);
      stop(b);
      await p;
      expect(done).toBe(true);
      cleanup();
    };
    await mid((b) => b.unmount());
    await mid((b) => b.ref.current!.fit());
    await mid(() => {
      vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
      resize();
    });
  } finally {
    vi.useRealTimers();
  }
});

it("hold: a focus waits, the last runs on the last release, release counts once (K817)", async () => {
  const { ref } = board();
  const x0 = ref.current!.view.x;
  const a = ref.current!.hold();
  const b = ref.current!.hold();
  void ref.current!.focus([0, 0, 100, 50]);
  const last = ref.current!.focus([100, 50, 100, 50]);
  expect(ref.current!.view.x).toBe(x0);
  a(); a();
  expect(ref.current!.view.x).toBe(x0);
  await act(async () => { b(); await last; });
  expect(ref.current!.view.x).toBe(-200);
});

it("hold survives a re-render and unmount clears it (K817)", async () => {
  const { ref, rerender, unmount } = board();
  const release = ref.current!.hold();
  rerender(<BoardViewport ref={ref} bounds={[0, 0, 400, 200]} speed={0}><b /></BoardViewport>);
  const x0 = ref.current!.view.x;
  void ref.current!.focus([100, 50, 100, 50]);
  expect(ref.current!.view.x).toBe(x0);
  act(() => { release(); });
  expect(ref.current!.view.x).toBe(-200);
  ref.current!.hold();
  const p = ref.current!.focus([0, 0, 100, 50]);
  unmount();
  await p;
});

function animated() {
  const frames: FrameRequestCallback[] = [];
  vi.spyOn(window.performance, "now").mockReturnValue(100);
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => frames.push(cb));
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => { frames.length = 0; });
  return frames;
}

it("hold: a replaced focus resolves, the newest runs on release at speed 1 (K817)", async () => {
  const frames = animated();
  const { ref } = board(1);
  const h = ref.current!;
  const release = h.hold();
  let first = false;
  const p1 = h.focus([0, 0, 100, 50]).then(() => (first = true));
  const p2 = h.focus([100, 50, 100, 50]);
  await p1;
  expect(first).toBe(true);
  expect(frames.length).toBe(0);
  expect(h.view.scale).toBe(0.5);
  act(() => release());
  act(() => frames.shift()!(450));
  await p2;
  expect(h.view.scale).toBe(2);
});

it("hold: fit() waits for the release (K817)", () => {
  const { ref } = board(0);
  const h = ref.current!;
  act(() => { void h.focus([100, 50, 100, 50]); });
  expect(h.view.scale).toBe(2);
  const release = h.hold();
  h.fit();
  expect(h.view.scale).toBe(2);
  act(() => release());
  expect(h.view.scale).toBe(0.5);
});

it("hold: a resize refit waits for the release (K817)", () => {
  let resize: () => void = () => {};
  vi.stubGlobal("ResizeObserver", class {
    constructor(cb: () => void) { resize = cb; }
    observe() {}
    disconnect() {}
  });
  const { ref } = board(0);
  const h = ref.current!;
  act(() => { void h.focus([100, 50, 100, 50]); });
  expect(h.view.x).toBe(-200);
  const release = h.hold();
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
  act(() => resize());
  expect(h.view.x).toBe(-200);
  act(() => release());
  expect(h.view.x).toBe(-150);
});

it("hold: a wheel by the player drops the pending move (K817)", async () => {
  const { ref, root } = board(0);
  const h = ref.current!;
  const release = h.hold();
  const p = h.focus([100, 50, 100, 50]);
  fireEvent.wheel(root, { deltaY: -100 });
  await p;
  const moved = h.view;
  expect(moved.scale).toBeGreaterThan(0.5);
  act(() => release());
  expect(h.view).toEqual(moved);
});

it("hold: once the keepOnInput hold is released and only a plain hold stays, a wheel drops the pending move (K823)", async () => {
  const { ref, root } = board(0);
  const h = ref.current!;
  const plain = h.hold();
  const keep = h.hold({ keepOnInput: true });
  const p = h.focus([100, 50, 100, 50]);
  keep();
  fireEvent.wheel(root, { deltaY: -100 });
  await p;
  const moved = h.view;
  act(() => plain());
  expect(h.view).toEqual(moved);
});

it("hold: a plain click by the player keeps the pending move (K817)", async () => {
  const { ref, piece } = board();
  const release = ref.current!.hold();
  const p = ref.current!.focus([100, 50, 100, 50]);
  const down = { pointerId: 1, button: 0, clientX: 50, clientY: 50 };
  fireEvent.pointerDown(piece, down);
  fireEvent.pointerUp(piece, down);
  await act(async () => { release(); await p; });
  expect(ref.current!.view.x).toBe(-200);
});

it("hold: a board change during a hold keeps the waiting focus (K817)", async () => {
  const ref = createRef<BoardViewportHandle>();
  const v = (w: number) => <BoardViewport ref={ref} bounds={[0, 0, w, 200]} speed={0}><button>Piece</button></BoardViewport>;
  const r = render(v(400));
  const release = ref.current!.hold();
  const p = ref.current!.focus([100, 50, 100, 50]);
  r.rerender(v(800));
  await act(async () => { release(); await p; });
  expect(ref.current!.view.x).toBe(-200);
});

it("hold: opened mid-tween it stops the move (K817)", async () => {
  const frames = animated();
  const { ref } = board(1);
  const h = ref.current!;
  let done = false;
  const p = h.focus([100, 50, 100, 50]).then(() => (done = true));
  act(() => frames.shift()!(275));
  expect(h.view.scale).toBe(1.25);
  const release = h.hold();
  await p;
  expect(done).toBe(true);
  expect(frames.length).toBe(0);
  expect(h.view.scale).toBe(1.25);
  release();
});

it("hold: unmount with a pending move leaves the view alone and resolves it (K817)", async () => {
  const { ref, unmount } = board(0);
  const h = ref.current!;
  h.hold();
  const before = h.view;
  const p = h.focus([100, 50, 100, 50]);
  unmount();
  await p;
  expect(h.view).toEqual(before);
});

it.each(["wheel", "drag", "pinch"] as const)(
  "hold with keepOnInput: %s moves the view and the waiting focus runs after the last release",
  async (input) => {
    const frames = animated();
    const { ref, root, piece } = board(1);
    const h = ref.current!;
    act(() => { void h.focus([100, 50, 100, 50]); });
    act(() => frames.shift()!(450));

    const release = h.hold({ keepOnInput: true });
    const releasePlain = h.hold();
    const done = vi.fn();
    const pending = h.focus([0, 0, 100, 50]).then(done);
    const before = h.view;
    if (input === "wheel") {
      fireEvent.wheel(root, { deltaY: -100 });
    } else if (input === "drag") {
      const down = { pointerId: 1, button: 0, clientX: 50, clientY: 50 };
      fireEvent.pointerDown(piece, down);
      fireEvent.pointerMove(window, { ...down, clientX: 80 });
      fireEvent.pointerUp(piece, down);
    } else {
      fireEvent.pointerDown(piece, touchDown(1));
      fireEvent.pointerDown(piece, touchDown(2, 80));
      fireEvent.pointerMove(window, touchDown(2, 100));
      fireEvent.pointerUp(piece, touchDown(2, 100));
      fireEvent.pointerUp(piece, touchDown(1));
    }
    expect(h.view).not.toEqual(before);
    await Promise.resolve();
    expect(done).not.toHaveBeenCalled();

    release();
    release();
    expect(frames).toHaveLength(0);
    act(() => releasePlain());
    expect(frames).toHaveLength(1);
    act(() => frames.shift()!(275));
    await Promise.resolve();
    expect(done).not.toHaveBeenCalled();
    act(() => frames.shift()!(450));
    await pending;
    expect(done).toHaveBeenCalledOnce();
    expect(h.view).toEqual({ x: 0, y: 0, scale: 2 });
  },
);
