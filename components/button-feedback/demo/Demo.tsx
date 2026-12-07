import { useRef, useState } from "react";
import { Toggle } from "../../controls/ui.ts";
import { Modal } from "../../modal-dialog/ui.tsx";
import { defaultLook, OptionButton } from "../../prompt-host/ui.ts";
import { MainMenu } from "../../screens/ui.ts";
import { createSoundPlayer } from "../../sound-player/index.ts";
import { checkFeedback, checkFeedbackStyles } from "../index.ts";
import { usePressFeedback } from "../ui.ts";

const q = new URLSearchParams(location.search);
const plays: string[] = [];
const player = createSoundPlayer({
  table: { cues: { "ui-click": { files: [], tier: "quiet" } } },
  silent: true,
});
const real = player.play;
player.play = (cue, o) => {
  plays.push(cue);
  real(cue, o);
};
Object.assign(window, {
  __plays: plays,
  __check: { checkFeedback, checkFeedbackStyles },
});
const opts = { player, flashMs: Number(q.get("flashMs") ?? 200) };
const body = { current: document.body };
const none = { current: null };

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
        <Modal
          open
          onClose={() => undefined}
          title="Dialog"
          actions={
            <>
              <button type="button">Cancel</button>
              <button type="button" disabled>
                Wait
              </button>
              <button type="button">Ok</button>
            </>
          }
        >
          Body
        </Modal>
      </main>
    );
  return (
    <main
      ref={ref}
      style={{
        display: "grid",
        gap: 12,
        padding: 16,
        width: 360,
        font: "16px system-ui",
      }}
    >
      <Toggle checked={on} onChange={setOn}>
        Sound
      </Toggle>
      <MainMenu
        entries={[
          { id: "a", label: "New game" },
          { id: "b", label: "Continue", disabled: true },
        ]}
        onSelect={() => undefined}
      />
      <OptionButton
        option={{ id: "p", enabled: true }}
        prompt={{ kind: "pick", id: 1, options: [], min: 0, max: 1 }}
        look={defaultLook}
        onPick={() => undefined}
      />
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
