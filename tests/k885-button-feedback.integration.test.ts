// @vitest-environment jsdom
// K885: button-feedback on a real kit Toggle (controls) and an open Modal (modal-dialog, a portal), with a real silent sound-player.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import {
  bindPressFeedback,
  checkFeedback,
} from "../components/button-feedback/index.ts";
import { Toggle } from "../components/controls/ui.ts";
import { Modal } from "../components/modal-dialog/ui.tsx";
import { createSoundPlayer } from "../components/sound-player/index.ts";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

it("K885: bound on document.body it covers a kit Modal (portal) and a kit Toggle, and plays through sound-player", () => {
  const player = createSoundPlayer({
    table: { cues: { "ui-click": { files: [], tier: "quiet" } } },
    silent: true,
  });
  const play = vi.spyOn(player, "play");
  const un = bindPressFeedback(document.body, { player });
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  act(() =>
    root.render(
      createElement(
        "div",
        null,
        createElement(Toggle, {
          checked: false,
          onChange: () => undefined,
          children: "Sound",
        }),
        createElement(Modal, {
          open: true,
          onClose: () => undefined,
          title: "T",
          actions: createElement("button", null, "Ok"),
          children: "Body",
        }),
      ),
    ),
  );
  const toggle = el.querySelector('[data-part="toggle"]') as HTMLElement;
  const ok = [...document.querySelectorAll('[role="dialog"] button')].find(
    (b) => b.textContent === "Ok",
  ) as HTMLElement;
  expect(el.contains(ok)).toBe(false);
  expect(checkFeedback(document.body)).toEqual({ unbound: [], exempt: [] });
  ok.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, button: 0 }),
  );
  expect(ok.hasAttribute("data-pressed")).toBe(true);
  for (const b of [ok, toggle])
    act(() => void b.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  expect(ok.hasAttribute("data-flash")).toBe(true);
  expect(toggle.hasAttribute("data-flash")).toBe(true);
  expect(play).toHaveBeenCalledTimes(2);
  expect(play).toHaveBeenCalledWith("ui-click");
  un();
  act(() => root.unmount());
  el.remove();
});
