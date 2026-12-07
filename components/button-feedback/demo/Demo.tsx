import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { checkFeedback, checkFeedbackStyles } from "../index.ts";
import { usePressFeedback } from "../ui.ts";

const q = new URLSearchParams(location.search);
const plays: string[] = [];
const player = { play: (cue: string) => plays.push(cue) };
Object.assign(window, {
  __plays: plays,
  __check: { checkFeedback, checkFeedbackStyles },
});
const opts = { player, flashMs: Number(q.get("flashMs") ?? 200) };
const body = { current: document.body };
const none = { current: null };
const box = { padding: 8, font: "16px system-ui" };

export function Demo() {
  const ref = useRef<HTMLElement>(null);
  const [on, setOn] = useState(false);
  usePressFeedback(
    q.get("bind") === "0" ? none : q.get("modal") === "1" ? body : ref,
    opts,
  );
  if (q.get("modal") === "1")
    return (
      <main ref={ref}>
        {createPortal(
          <div
            role="dialog"
            aria-modal="true"
            style={{ position: "fixed", inset: 0, ...box }}
          >
            Dialog
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button">Cancel</button>
              <button type="button" disabled>
                Wait
              </button>
              <button type="button">Ok</button>
            </div>
          </div>,
          document.body,
        )}
      </main>
    );
  return (
    <main
      ref={ref}
      style={{ display: "grid", gap: 12, width: 360, ...box, padding: 16 }}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={on}
        onClick={() => setOn(!on)}
      >
        Sound
      </button>
      <button type="button">New game</button>
      <button type="button" disabled>
        Continue
      </button>
      <button type="button" aria-pressed="false">
        p
      </button>
      <button
        type="button"
        data-feedback-clip
        style={{
          width: 160,
          height: 48,
          clipPath: "polygon(0 0, 75% 0, 100% 50%, 75% 100%, 0 100%)",
          background: "#38a",
          color: "#fff",
          border: 0,
        }}
      >
        Arrow
      </button>
      <span
        role="button"
        tabIndex={0}
        data-no-feedback
        id="nofb"
        style={{ padding: 8, background: "#ddd" }}
      >
        Card
      </span>
    </main>
  );
}
