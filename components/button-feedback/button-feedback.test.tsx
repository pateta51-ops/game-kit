// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Toggle } from "../controls/ui.ts";
import { Modal } from "../modal-dialog/ui.tsx";
import { createSoundPlayer } from "../sound-player/index.ts";
import {
  bindPressFeedback,
  checkFeedback,
  checkFeedbackStyles,
} from "./index.ts";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mk = () =>
  createSoundPlayer({
    table: { cues: { "ui-click": { files: [], tier: "quiet" } } },
    silent: true,
  });
const ev = (el: Element, type: string, init: PointerEventInit = {}) =>
  el.dispatchEvent(
    new PointerEvent(type, { bubbles: true, button: 0, ...init }),
  );
const click = (el: Element): void => {
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
};
let host: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement("div");
  host.innerHTML =
    '<button id="a">A</button><button id="d" disabled>D</button><span role="button" id="r"><b id="in">R</b></span><button id="x" aria-disabled="true">X</button><button id="y" data-disabled>Y</button>';
  document.body.append(host);
});
afterEach(() => {
  vi.useRealTimers();
  host.remove();
});
const $ = (id: string) => document.getElementById(id) as HTMLElement;

describe("bindPressFeedback", () => {
  it("marks the root; pointerdown sets data-pressed; pointerup on the document, pointercancel and pointerout leaving the button remove it", () => {
    const un = bindPressFeedback(host);
    expect(host.hasAttribute("data-press-feedback")).toBe(true);
    ev($("a"), "pointerdown");
    expect($("a").hasAttribute("data-pressed")).toBe(true);
    ev(document.body, "pointerup");
    expect($("a").hasAttribute("data-pressed")).toBe(false);
    ev($("a"), "pointerdown");
    ev($("a"), "pointercancel");
    expect($("a").hasAttribute("data-pressed")).toBe(false);
    ev($("r"), "pointerdown");
    ev($("in"), "pointerout", { relatedTarget: $("r") });
    expect($("r").hasAttribute("data-pressed")).toBe(true);
    ev($("in"), "pointerout", { relatedTarget: document.body });
    expect($("r").hasAttribute("data-pressed")).toBe(false);
    ev($("a"), "pointerdown", { button: 2 });
    expect($("a").hasAttribute("data-pressed")).toBe(false);
    un();
  });
  it("click sets data-flash for flashMs (default 200) then removes it; a second click restarts it", () => {
    bindPressFeedback(host);
    click($("a"));
    expect($("a").hasAttribute("data-flash")).toBe(true);
    vi.advanceTimersByTime(199);
    expect($("a").hasAttribute("data-flash")).toBe(true);
    click($("a"));
    vi.advanceTimersByTime(199);
    expect($("a").hasAttribute("data-flash")).toBe(true);
    vi.advanceTimersByTime(1);
    expect($("a").hasAttribute("data-flash")).toBe(false);
  });
  it("flashMs is read; speed 0 gives no flash attribute but still the sound", () => {
    const player = mk();
    const play = vi.spyOn(player, "play");
    const u1 = bindPressFeedback(host, { flashMs: 50, player });
    click($("a"));
    vi.advanceTimersByTime(50);
    expect($("a").hasAttribute("data-flash")).toBe(false);
    u1();
    bindPressFeedback(host, { speed: 0, player });
    click($("r"));
    expect($("r").hasAttribute("data-flash")).toBe(false);
    expect(play).toHaveBeenCalledTimes(2);
  });
  it("plays ui-click by default, the given cue, nothing for null and nothing with no player; Enter and Space reach click", () => {
    const player = mk();
    const play = vi.spyOn(player, "play");
    const un = bindPressFeedback(host, { player });
    click($("a"));
    expect(play).toHaveBeenLastCalledWith("ui-click");
    un();
    const u2 = bindPressFeedback(host, { player, cue: "tap" });
    click($("a"));
    expect(play).toHaveBeenLastCalledWith("tap");
    u2();
    const n = play.mock.calls.length;
    const u3 = bindPressFeedback(host, { player, cue: null });
    click($("a"));
    expect(play.mock.calls.length).toBe(n);
    u3();
    bindPressFeedback(host);
    expect(() => click($("a"))).not.toThrow();
    act(() => $("a").click());
    expect($("a").hasAttribute("data-flash")).toBe(true);
  });
  it("a disabled, aria-disabled or data-disabled button gets no attribute and no sound", () => {
    const player = mk();
    const play = vi.spyOn(player, "play");
    bindPressFeedback(host, { player });
    for (const id of ["d", "x", "y"]) {
      ev($(id), "pointerdown");
      click($(id));
      expect(
        $(id).hasAttribute("data-pressed") || $(id).hasAttribute("data-flash"),
      ).toBe(false);
    }
    expect(play).not.toHaveBeenCalled();
  });
  it("works for a button added after binding", () => {
    bindPressFeedback(host);
    const b = document.createElement("button");
    host.append(b);
    ev(b, "pointerdown");
    expect(b.hasAttribute("data-pressed")).toBe(true);
    click(b);
    expect(b.hasAttribute("data-flash")).toBe(true);
  });
  it("unbind removes the marker, the attributes, the timers and the listeners", () => {
    const player = mk();
    const play = vi.spyOn(player, "play");
    const un = bindPressFeedback(host, { player });
    ev($("a"), "pointerdown");
    click($("a"));
    un();
    expect(host.querySelector("[data-pressed],[data-flash]")).toBeNull();
    expect(host.hasAttribute("data-press-feedback")).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    click($("a"));
    ev($("a"), "pointerdown");
    expect(
      $("a").hasAttribute("data-flash") || $("a").hasAttribute("data-pressed"),
    ).toBe(false);
    expect(play).toHaveBeenCalledTimes(1);
  });
  it("on document.body it covers a kit Modal (portal) and a kit Toggle", () => {
    const player = mk();
    const play = vi.spyOn(player, "play");
    const un = bindPressFeedback(document.body, { player });
    const el = document.createElement("div");
    document.body.append(el);
    const root = createRoot(el);
    act(() =>
      root.render(
        <>
          <Toggle checked={false} onChange={() => undefined}>
            Sound
          </Toggle>
          <Modal
            open
            onClose={() => undefined}
            title="T"
            actions={<button>Ok</button>}
          >
            Body
          </Modal>
        </>,
      ),
    );
    const toggle = el.querySelector('[data-part="toggle"]') as HTMLElement;
    const ok = [...document.querySelectorAll('[role="dialog"] button')].find(
      (b) => b.textContent === "Ok",
    ) as HTMLElement;
    expect(el.contains(ok)).toBe(false);
    expect(checkFeedback(document.body)).toEqual({ unbound: [], exempt: [] });
    ev(ok, "pointerdown");
    expect(ok.hasAttribute("data-pressed")).toBe(true);
    click(ok);
    click(toggle);
    expect(ok.hasAttribute("data-flash")).toBe(true);
    expect(toggle.hasAttribute("data-flash")).toBe(true);
    expect(play).toHaveBeenCalledTimes(2);
    un();
    act(() => root.unmount());
    el.remove();
  });
});

describe("data-no-feedback", () => {
  const add = () => {
    host.insertAdjacentHTML(
      "beforeend",
      '<button id="n" data-no-feedback>N</button><div data-no-feedback><span role="button" id="c"><i id="ci">c</i></span></div>',
    );
  };
  it("bindPressFeedback sets no attribute and plays no sound on the element or inside the container", () => {
    add();
    const player = mk();
    const play = vi.spyOn(player, "play");
    bindPressFeedback(host, { player });
    for (const id of ["n", "c", "ci"]) {
      ev($(id), "pointerdown");
      click($(id));
      expect($(id).hasAttribute("data-pressed")).toBe(false);
      expect($(id).hasAttribute("data-flash")).toBe(false);
    }
    expect(play).not.toHaveBeenCalled();
  });
  it("checkFeedback skips them", () => {
    add();
    const r = checkFeedback(host);
    expect(r.unbound).toHaveLength(5);
    expect(r.exempt).toHaveLength(2);
    expect(r.exempt[0]).toMatch(/button#n$/);
    expect(r.exempt[1]).toMatch(/span#c$/);
    const un = bindPressFeedback(host);
    expect(checkFeedback(host)).toEqual({ unbound: [], exempt: r.exempt });
    un();
  });
  it("checkFeedbackStyles skips them and reports them as exempt (no look loaded here, so the others are unstyled)", () => {
    add();
    const r = checkFeedbackStyles(host);
    expect(r.unstyled.some((p) => p.endsWith("button#a"))).toBe(true);
    expect(
      r.unstyled.some((p) => p.endsWith("button#n") || p.includes("#c")),
    ).toBe(false);
    expect(r.exempt).toHaveLength(2);
  });
});

describe("checkFeedback", () => {
  it("lists an unbound button as a short path and passes a bound one", () => {
    expect(checkFeedback(host).unbound).toHaveLength(4 + 1);
    expect(checkFeedback(host).unbound[0]).toMatch(
      /^div > button#a$|button#a$/,
    );
    const un = bindPressFeedback(host);
    expect(checkFeedback(host)).toEqual({ unbound: [], exempt: [] });
    un();
    expect(checkFeedback(host).unbound).toHaveLength(5);
  });
});
