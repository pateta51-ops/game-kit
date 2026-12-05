// The settings form drawn from the schema: one fieldset per section (named by its heading), a checkbox per toggle, a
// radio group or a drop-down per choice. Each change writes the store at once. Dev settings show only with `dev`.
import { Fragment, useId, type ReactNode } from 'react';
import type { StoreApi, UseBoundStore } from 'zustand';
import type { SettingDef, SettingsSchema } from './schema.ts';
import type { SettingsState } from './store.ts';
import './settings.css';

type Any = UseBoundStore<StoreApi<SettingsState<Record<string, unknown>>>>;

export interface SettingsPlateProps {
  readonly title: string;
  readonly children: ReactNode;
  /** `kit-set-section` plus the screen's `plateClass`. */
  readonly className: string;
  /** The id the title element must carry (the section is labelled by it). */
  readonly titleId: string;
}

export interface SettingsScreenProps {
  schema: SettingsSchema;
  /** A store from createSettingsStore(schema). */
  store: object;
  dev?: boolean;
  /** `plates`: each toggle or choice option is a button (aria-pressed, class `kit-set-plate-on` when chosen), no radio or checkbox. */
  look?: 'plates';
  /** Plates mode: show the chosen option's `line` under the plates (default off). */
  showLine?: boolean;
  /** Toggle plate labels in plates mode. */
  onOff?: readonly [string, string];
  /** Custom rows by section id: drawn inside that section's fieldset after its settings (a section with only an extra still shows). */
  extra?: Readonly<Record<string, ReactNode>>;
  /** Drawn after the last section. */
  children?: ReactNode;
  className?: string;
  /** Added to every section container. */
  plateClass?: string;
  /** Draws a section container instead of the default fieldset; put `className` on it and `titleId` on the title. */
  renderPlate?: (p: SettingsPlateProps) => ReactNode;
  /** Called when a slider is let go (pointer up or a key up), with its value: the game plays a sample at that level. */
  onRelease?: (key: string, value: number) => void;
}

function Setting({ def, store, id, plates, onOff, showLine, onRelease }: { def: SettingDef; store: Any; id: string; plates: boolean; showLine: boolean; onOff: readonly [string, string]; onRelease: ((key: string, value: number) => void) | undefined }) {
  const value = store((s) => s.values[def.key]);
  const set = store((s) => s.set);
  const hint = def.hint === undefined ? null : <span className="kit-set-hint">{def.hint}</span>;
  if (def.kind === 'range') {
    const up = (e: { currentTarget: HTMLInputElement }) => { onRelease?.(def.key, Number(e.currentTarget.value)); };
    return (
      <label className="kit-set-row">
        <span>
          <span className="kit-set-label">{def.label}</span>
          {hint}
        </span>
        <input type="range" min={def.min} max={def.max} step={def.step ?? 1} value={Number(value)} data-testid={`setting-${def.key}`} onChange={(e) => { set(def.key, Number(e.target.value)); }} onPointerUp={up} onKeyUp={(e) => { if (/^(Arrow(Left|Right|Up|Down)|Home|End|Page(Up|Down))$/.test(e.key)) up(e); }} />
      </label>
    );
  }
  const plate = (on: boolean, text: string, tid: string, go: () => void) => (
    <button type="button" key={tid} className={on ? 'kit-set-plate kit-set-plate-on' : 'kit-set-plate'} aria-pressed={on} data-testid={tid} onClick={go}>
      {text}
    </button>
  );
  if (plates && def.kind === 'toggle')
    return (
      <div className="kit-set-choice" role="group" aria-labelledby={`${id}-l`} data-testid={`setting-${def.key}`}>
        <span className="kit-set-label" id={`${id}-l`}>
          {def.label}
        </span>
        {hint}
        <div className="kit-set-plates">
          {plate(value === true, onOff[0], `setting-${def.key}-on`, () => { set(def.key, true); })}
          {plate(value !== true, onOff[1], `setting-${def.key}-off`, () => { set(def.key, false); })}
        </div>
      </div>
    );
  if (def.kind === 'toggle')
    return (
      <label className="kit-set-row">
        <input
          type="checkbox"
          checked={value === true}
          data-testid={`setting-${def.key}`}
          onChange={(e) => {
            set(def.key, e.target.checked);
          }}
        />
        <span>
          <span className="kit-set-label">{def.label}</span>
          {hint}
        </span>
      </label>
    );
  const pick = (raw: string) => {
    const o = def.options.find((x) => String(x.value) === raw);
    if (o) set(def.key, o.value);
  };
  if (plates && def.select !== true)
    return (
      <div className="kit-set-choice" role="group" aria-labelledby={`${id}-l`} data-testid={`setting-${def.key}`}>
        <span className="kit-set-label" id={`${id}-l`}>
          {def.label}
        </span>
        {hint}
        <div className="kit-set-plates">
          {def.options.map((o) => plate(value === o.value, o.label, `setting-${def.key}-${String(o.value)}`, () => { pick(String(o.value)); }))}
        </div>
        {showLine && def.options.map((o) => o.line !== undefined && value === o.value && (
          <p key={String(o.value)} className="kit-set-line" data-testid={`setting-${def.key}-line`}>{o.line}</p>
        ))}
      </div>
    );
  if (def.select === true)
    return (
      <label className="kit-set-row">
        <span>
          <span className="kit-set-label">{def.label}</span>
          {hint}
        </span>
        <select
          value={String(value)}
          data-testid={`setting-${def.key}`}
          onChange={(e) => {
            pick(e.target.value);
          }}
        >
          {def.options.map((o) => (
            <option key={String(o.value)} value={String(o.value)}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    );
  return (
    <div className="kit-set-choice" role="radiogroup" aria-labelledby={`${id}-l`} data-testid={`setting-${def.key}`}>
      <span className="kit-set-label" id={`${id}-l`}>
        {def.label}
      </span>
      {hint}
      {def.options.map((o) => (
        <label key={String(o.value)} className="kit-set-row">
          <input
            type="radio"
            name={id}
            value={String(o.value)}
            checked={value === o.value}
            data-testid={`setting-${def.key}-${String(o.value)}`}
            onChange={() => {
              pick(String(o.value));
            }}
          />
          <span>
            <span className="kit-set-option">{o.label}</span>
            {o.line === undefined ? null : <span className="kit-set-hint">{o.line}</span>}
          </span>
        </label>
      ))}
    </div>
  );
}

export function SettingsScreen({ schema, store, dev = false, look, showLine = false, onOff = ['On', 'Off'], extra, children, className, plateClass, renderPlate, onRelease }: SettingsScreenProps) {
  const id = useId();
  return (
    <div data-part="settings" className={className === undefined ? 'kit-set' : `kit-set ${className}`}>
      {schema.sections.map((sec) => {
        const shown = sec.settings.filter((d) => dev || d.dev !== true);
        const more = extra?.[sec.id];
        if (shown.length === 0 && (more === undefined || more === null)) return null;
        const body = (
          <>
            {shown.map((d) => (
              <Setting key={d.key} def={d} store={store as Any} id={`${id}-${d.key}`} plates={look === 'plates'} showLine={showLine} onOff={onOff} onRelease={onRelease} />
            ))}
            {more}
          </>
        );
        const cls = plateClass === undefined ? 'kit-set-section' : `kit-set-section ${plateClass}`;
        if (renderPlate) return <Fragment key={sec.id}>{renderPlate({ title: sec.title, children: body, className: cls, titleId: `${id}-${sec.id}` })}</Fragment>;
        return (
          <fieldset key={sec.id} className={cls} aria-labelledby={`${id}-${sec.id}`}>
            <h2 className="kit-set-title" id={`${id}-${sec.id}`}>
              {sec.title}
            </h2>
            {body}
          </fieldset>
        );
      })}
      {children}
    </div>
  );
}
