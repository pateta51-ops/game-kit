import { createRoot } from "react-dom/client";
import { arrowShape, curveOf, type ArrowHeadOptions } from "../index.ts";
import "../target-arrow.css";

const heads = ["triangle", "barbed", "chisel"] as const;
const sizes = [
  { label: "Default · 22 × 24 px", options: {} },
  { label: "Large · 40 × 38 px", options: { headLength: 40, headWidth: 38 } },
];
const curve = curveOf({ x: 20, y: 62 }, { x: 198, y: 39 });
const theme =
  new URLSearchParams(location.search).get("theme") === "light"
    ? "light"
    : "dark";
document.documentElement.dataset["theme"] = theme;

const css = `
  :root { color: #f5eee3; background: #18232a; --line: #3e4b52; --sample: #202e36; --muted: #b9c5c8; }
  :root[data-theme="light"] { color: #2b2219; background: #f4eddf; --line: #d7c9b4; --sample: #fff8ec; --muted: #665644; }
  body { margin: 0; font: 16px system-ui, sans-serif; }
  main { width: min(760px, calc(100% - 40px)); margin: 40px auto; }
  h1 { margin: 0 0 24px; font: 44px Georgia, serif; }
  h2 { margin: 24px 0 12px; font-size: 15px; font-weight: 600; color: var(--muted); }
  .samples { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
  figure { margin: 0; padding: 14px 12px 9px; border: 1px solid var(--line); border-radius: 8px; background: var(--sample); }
  figcaption { padding-left: 7px; font-weight: 600; text-transform: capitalize; }
  svg { display: block; overflow: visible; }
`;

export function Sample({
  head,
  options,
}: {
  head: (typeof heads)[number];
  options: ArrowHeadOptions;
}) {
  const shape = arrowShape(curve, { ...options, head });
  return (
    <figure>
      <figcaption>{head}</figcaption>
      <svg
        width="218"
        height="90"
        aria-hidden="true"
        data-part="target-arrow"
        data-motion="off"
      >
        <path data-part="target-arrow-glow" d={shape.d} />
        <path data-part="target-arrow-body" d={shape.d} />
        <polygon data-part="target-arrow-head" points={shape.head} />
      </svg>
    </figure>
  );
}

createRoot(document.getElementById("root")!).render(
  <main>
    <style>{css}</style>
    <h1>Target arrowheads</h1>
    {sizes.map(({ label, options }) => (
      <section key={label}>
        <h2>{label}</h2>
        <div className="samples">
          {heads.map((head) => (
            <Sample key={head} head={head} options={options} />
          ))}
        </div>
      </section>
    ))}
  </main>,
);
