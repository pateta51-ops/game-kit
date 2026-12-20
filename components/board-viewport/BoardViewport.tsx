import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { clampView, fitRect, tweenView, zoomAbout } from "./index.ts";
import type { Point, Rect, View, ViewLimits } from "./index.ts";
import { fitScale } from "./rotation.ts";

type FocusOptions = { rotate?: number };

export interface BoardViewportHandle {
  readonly view: View;
  fit(): void;
  focus(rect: Rect, opts?: FocusOptions): Promise<void>;
  hold(opts?: { keepOnInput?: boolean }): () => void;
}

export interface BoardViewportProps {
  bounds: Rect;
  minScale?: number;
  maxScale?: number;
  speed?: number;
  wheel?: "zoom" | "pan";
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
  ref?: Ref<BoardViewportHandle>;
}

const initialView: View = { x: 0, y: 0, scale: 1 };
const DRAG_THRESHOLD = 5;
const STALE_MS = 1500;
type Contact = { start: Point; point: Point; time: number };

export function BoardViewport({
  bounds: [x, y, width, height],
  minScale,
  maxScale,
  speed = 1,
  wheel: wheelMode = "zoom",
  className,
  style,
  children,
  ref,
}: BoardViewportProps) {
  const viewport = useRef<HTMLDivElement>(null);
  const current = useRef(initialView);
  const [view, setView] = useState(initialView);
  const camera = useRef<{ fit(): void; focus(rect: Rect, opts?: FocusOptions): Promise<void>; refit(): void; stop(): void }>(null);
  const holds = useRef(new Map<object, boolean>());
  const pending = useRef<{ run(): Promise<void>; end(): void } | null>(null);
  const defer = (run: () => Promise<void>) => {
    pending.current?.end();
    return new Promise<void>((end) => {
      pending.current = { run, end };
    });
  };
  const clearHolds = () => {
    holds.current.clear();
    pending.current?.end();
    pending.current = null;
  };
  useEffect(() => clearHolds, []);

  useImperativeHandle(
    ref,
    () => ({
      get view() {
        return current.current;
      },
      fit: () => {
        if (!holds.current.size) return camera.current?.fit();
        void defer(() => { camera.current?.fit(); return Promise.resolve(); });
      },
      focus: (rect, opts) =>
        holds.current.size
          ? defer(() => camera.current?.focus(rect, opts) ?? Promise.resolve())
          : camera.current?.focus(rect, opts) ?? Promise.resolve(),
      hold: (opts) => {
        const token = {};
        holds.current.set(token, opts?.keepOnInput === true);
        camera.current?.stop();
        return () => {
          if (!holds.current.delete(token) || holds.current.size) return;
          const next = pending.current;
          pending.current = null;
          if (next) void next.run().then(() => next.end());
        };
      },
    }),
    [],
  );

  const motionSpeed = useRef(speed);
  const wheelRef = useRef(wheelMode);
  useLayoutEffect(() => {
    motionSpeed.current = speed;
    wheelRef.current = wheelMode;
  }, [speed, wheelMode]);

  useLayoutEffect(() => {
    const el = viewport.current!;
    const win = el.ownerDocument.defaultView!;
    const bounds: Rect = [x, y, width, height];
    const limits = (rotate = current.current.rotate ?? 0): ViewLimits | undefined => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      const fitted = fitScale(bounds, [w, h], rotate);
      const min = minScale ?? fitted;
      return {
        size: [w, h],
        bounds,
        minScale: min,
        maxScale: Math.max(min, maxScale ?? 8 * fitted),
      };
    };
    let frame = 0;
    let target: Rect = bounds;
    let targetRotation = 0;
    let settle: (() => void) | undefined;
    const stop = () => {
      win.cancelAnimationFrame(frame);
      const done = settle;
      settle = undefined;
      done?.();
    };
    const show = (next: View) => {
      current.current = next;
      setView(next);
    };
    const fit = () => {
      stop();
      const range = limits(0);
      target = bounds;
      targetRotation = 0;
      if (range) show(fitRect(bounds, range));
    };
    const focus = (rect: Rect, { rotate = 0 }: FocusOptions = {}): Promise<void> => {
      stop();
      target = rect;
      targetRotation = rotate;
      const range = limits(rotate);
      if (!range) return Promise.resolve();
      const from = current.current;
      const to = fitRect(rect, range, rotate);
      const speed = win.matchMedia?.("(prefers-reduced-motion: reduce)").matches
        ? 0
        : motionSpeed.current;
      if (speed <= 0) {
        show(to);
        return Promise.resolve();
      }
      const center: Point = [rect[0] + rect[2] / 2, rect[1] + rect[3] / 2];
      const start = win.performance.now();
      function step(now: number) {
        const next = tweenView(from, to, now - start, speed, center);
        const frameRange = (next.rotate ?? 0) === rotate ? range : limits(next.rotate ?? 0);
        show(clampView(next, frameRange ?? range!));
        if (next !== to) frame = win.requestAnimationFrame(step);
        else stop();
      }
      return new Promise<void>((resolve) => {
        settle = resolve;
        frame = win.requestAnimationFrame(step);
      });
    };
    const refit = () => {
      stop();
      const range = limits(targetRotation);
      if (range) show(fitRect(target, range, targetRotation));
    };
    const player = () => {
      for (const keepOnInput of holds.current.values()) if (keepOnInput) return;
      pending.current?.end();
      pending.current = null;
    };
    camera.current = { fit, focus, refit, stop };

    // Convert client coordinates through any scaling applied by the game's stage.
    const local = ([cx, cy]: Point): Point => {
      const box = el.getBoundingClientRect();
      return [
        (cx - box.left) * (box.width ? el.offsetWidth / box.width : 1) -
          el.clientLeft,
        (cy - box.top) * (box.height ? el.offsetHeight / box.height : 1) -
          el.clientTop,
      ];
    };
    const wheel = (event: WheelEvent) => {
      const range = limits();
      if (!range) return;
      event.preventDefault();
      player();
      stop();
      const unit =
        event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? range.size[1] : 1;
      if (wheelRef.current === "pan" && !event.ctrlKey) {
        const swap = event.shiftKey && !event.deltaX;
        const dx = (swap ? event.deltaY : event.deltaX) * unit;
        const dy = (swap ? 0 : event.deltaY) * unit;
        const v = current.current;
        show(clampView({ ...v, x: v.x - dx, y: v.y - dy }, range));
        return;
      }
      show(
        zoomAbout(
          current.current,
          1.0015 ** (-event.deltaY * unit),
          local([event.clientX, event.clientY]),
          range,
        ),
      );
    };

    const contacts = new Map<number, Contact>();
    let dragging = false;
    let suppressClick = false;
    const down = (event: PointerEvent) => {
      if (event.button !== 0) return;
      if (event.pointerType !== "touch") contacts.clear();
      for (const [id, c] of contacts)
        if (event.timeStamp - c.time > STALE_MS) contacts.delete(id);
      if (
        contacts.size === 2 ||
        (contacts.size && event.pointerType !== "touch")
      )
        return;
      stop();
      if (!contacts.size) {
        dragging = false;
        suppressClick = false;
      }
      const point: Point = [event.clientX, event.clientY];
      contacts.set(event.pointerId, {
        start: point,
        point,
        time: event.timeStamp,
      });
    };
    const move = (event: PointerEvent) => {
      const contact = contacts.get(event.pointerId);
      const range = limits();
      if (!contact || !range) return;
      const point: Point = [event.clientX, event.clientY];
      if (
        !dragging &&
        Math.hypot(point[0] - contact.start[0], point[1] - contact.start[1]) <
          DRAG_THRESHOLD
      )
        return;
      dragging = true;
      player();
      stop();
      const [ax, ay] = local(contact.point);
      const [bx, by] = local(point);
      const other = [...contacts.values()].find((entry) => entry !== contact);
      contact.point = point;
      contact.time = event.timeStamp;
      const view = current.current;
      if (other) {
        const [ox, oy] = local(other.point);
        const distance = Math.hypot(ax - ox, ay - oy);
        const center: Point = [(ax + ox) / 2, (ay + oy) / 2];
        // Clamp the scale before translating so a pinch can move away from a board edge.
        const scale = Math.min(
          range.maxScale,
          Math.max(
            range.minScale,
            distance
              ? (view.scale * Math.hypot(bx - ox, by - oy)) / distance
              : view.scale,
          ),
        );
        const ratio = scale / view.scale;
        show(
          clampView(
            {
              ...view,
              x: center[0] - (center[0] - view.x) * ratio + (bx - ax) / 2,
              y: center[1] - (center[1] - view.y) * ratio + (by - ay) / 2,
              scale,
            },
            range,
          ),
        );
        return;
      }
      show(
        clampView({ ...view, x: view.x + bx - ax, y: view.y + by - ay }, range),
      );
    };
    const up = (event: PointerEvent) => {
      const had = contacts.delete(event.pointerId);
      if (
        event.type === "pointercancel" ||
        (event.pointerType !== "touch" && !event.buttons)
      )
        contacts.clear();
      if (had && dragging && event.type !== "pointercancel")
        suppressClick = true;
    };
    const blur = () => contacts.clear();
    const click = (event: MouseEvent) => {
      if (!suppressClick || !event.detail) return;
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
    };

    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("pointerdown", down);
    el.addEventListener("click", click, true);
    win.addEventListener("pointermove", move);
    win.addEventListener("pointerup", up);
    win.addEventListener("pointercancel", up);
    win.addEventListener("blur", blur);
    let previousWidth = el.clientWidth;
    let previousHeight = el.clientHeight;
    const resize = new ResizeObserver(() => {
      if (
        el.clientWidth === previousWidth &&
        el.clientHeight === previousHeight
      )
        return;
      previousWidth = el.clientWidth;
      previousHeight = el.clientHeight;
      if (holds.current.size) {
        pending.current ??= { run: () => { camera.current?.refit(); return Promise.resolve(); }, end() {} };
        return;
      }
      refit();
    });
    resize.observe(el);
    if (holds.current.size) pending.current ??= { run: () => { camera.current?.fit(); return Promise.resolve(); }, end() {} };
    else fit();
    return () => {
      stop();
      resize.disconnect();
      camera.current = null;
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("click", click, true);
      win.removeEventListener("pointermove", move);
      win.removeEventListener("pointerup", up);
      win.removeEventListener("pointercancel", up);
      win.removeEventListener("blur", blur);
    };
  }, [x, y, width, height, minScale, maxScale]);

  return (
    <div
      ref={viewport}
      className={className}
      style={{
        width: "100%",
        height: "100%",
        ...style,
        position: "relative",
        overflow: "hidden",
        touchAction: "none",
        userSelect: "none",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: "max-content",
          transformOrigin: "0 0",
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})${view.rotate ? ` rotate(${view.rotate % 360}deg)` : ""}`,
        }}
      >
        {children}
      </div>
    </div>
  );
}
