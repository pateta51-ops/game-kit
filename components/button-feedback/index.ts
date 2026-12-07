export type FeedbackPlayer = { play: (cue: string) => unknown };
export type FeedbackOptions = {
  player?: FeedbackPlayer | undefined;
  cue?: string | null | undefined;
  flashMs?: number | undefined;
  speed?: number | undefined;
};

const BUTTONS = 'button,[role="button"]';
const PRESS = "data-pressed";
const FLASH = "data-flash";
const MARK = "data-press-feedback";

const off = (b: Element) =>
  b.closest("[data-no-feedback]") !== null ||
  b.hasAttribute("disabled") ||
  b.getAttribute("aria-disabled") === "true" ||
  b.hasAttribute("data-disabled");
const buttonOf = (t: EventTarget | null, root: Node): Element | null => {
  const b = t instanceof Element ? t.closest(BUTTONS) : null;
  return b && root.contains(b) ? b : null;
};

export function bindPressFeedback(
  root: Element | Document,
  opts: FeedbackOptions = {},
): () => void {
  const doc = (root.nodeType === 9 ? root : root.ownerDocument) as Document;
  const marked =
    root.nodeType === 9
      ? (root as Document).documentElement
      : (root as Element);
  const { player, flashMs = 200, speed = 1 } = opts;
  const cue = opts.cue === undefined ? "ui-click" : opts.cue;
  let pressed: Element | null = null;
  const timers = new Map<Element, ReturnType<typeof setTimeout>>();
  const release = () => {
    pressed?.removeAttribute(PRESS);
    pressed = null;
  };
  const down = (e: Event) => {
    release();
    const b = buttonOf(e.target, root);
    if (!b || off(b) || ((e as PointerEvent).button ?? 0) > 0) return;
    b.setAttribute(PRESS, "");
    pressed = b;
  };
  const out = (e: Event) => {
    if (
      pressed &&
      buttonOf(e.target, root) === pressed &&
      !pressed.contains((e as PointerEvent).relatedTarget as Node | null)
    )
      release();
  };
  const click = (e: Event) => {
    const b = buttonOf(e.target, root);
    if (!b || off(b)) return;
    if (speed !== 0) {
      clearTimeout(timers.get(b));
      b.setAttribute(FLASH, "");
      timers.set(
        b,
        setTimeout(() => {
          b.removeAttribute(FLASH);
          timers.delete(b);
        }, flashMs),
      );
    }
    if (player && cue !== null) player.play(cue);
  };
  marked.setAttribute(MARK, "");
  root.addEventListener("pointerdown", down);
  root.addEventListener("pointerout", out);
  root.addEventListener("click", click);
  doc.addEventListener("pointerup", release);
  doc.addEventListener("pointercancel", release);
  return () => {
    root.removeEventListener("pointerdown", down);
    root.removeEventListener("pointerout", out);
    root.removeEventListener("click", click);
    doc.removeEventListener("pointerup", release);
    doc.removeEventListener("pointercancel", release);
    release();
    for (const [b, t] of timers) {
      clearTimeout(t);
      b.removeAttribute(FLASH);
    }
    timers.clear();
    marked.removeAttribute(MARK);
  };
}

const pathOf = (el: Element): string => {
  const parts: string[] = [];
  for (
    let n: Element | null = el;
    n && parts.length < 4 && n.nodeName !== "BODY";
    n = n.parentElement
  ) {
    const cls = n.classList[0];
    parts.unshift(
      n.nodeName.toLowerCase() + (n.id ? `#${n.id}` : cls ? `.${cls}` : ""),
    );
    if (n.id) break;
  }
  return parts.join(" > ");
};

const buttonsIn = (root: Element | Document) => [
  ...root.querySelectorAll(BUTTONS),
];

const exemptIn = (root: Element | Document) =>
  buttonsIn(root).filter((b) => b.closest("[data-no-feedback]"));

export const checkFeedback = (
  root: Element | Document,
): { unbound: string[]; exempt: string[] } => ({
  unbound: buttonsIn(root)
    .filter((b) => !b.closest("[data-no-feedback]") && !b.closest(`[${MARK}]`))
    .map(pathOf),
  exempt: exemptIn(root).map(pathOf),
});

const PROPS = [
  "transform",
  "translate",
  "box-shadow",
  "outline",
  "filter",
  "background-color",
  "border-color",
];

export function checkFeedbackStyles(root: Element | Document): {
  unstyled: string[];
  exempt: string[];
} {
  const bad: string[] = [];
  for (const b of buttonsIn(root)) {
    if (off(b) || !(b instanceof HTMLElement)) continue;
    const read = () => {
      const s = getComputedStyle(b);
      return PROPS.map((p) => s.getPropertyValue(p)).join("|");
    };
    const old = b.style.getPropertyValue("transition");
    const oldP = b.style.getPropertyPriority("transition");
    b.style.setProperty("transition", "none", "important");
    const rest = read();
    const changed = (attr: string) => {
      const had = b.getAttribute(attr);
      b.setAttribute(attr, "");
      const v = read();
      if (had === null) b.removeAttribute(attr);
      else b.setAttribute(attr, had);
      return v !== rest;
    };
    const pressed = changed(PRESS);
    const flash = changed(FLASH);
    if (old) b.style.setProperty("transition", old, oldP);
    else b.style.removeProperty("transition");
    if (!pressed || !flash) bad.push(pathOf(b));
  }
  return { unstyled: bad, exempt: exemptIn(root).map(pathOf) };
}
