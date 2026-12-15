import { useEffect, useRef, type ReactNode } from 'react';
import type { Speed } from '../motion-frame/index.ts';
import { DEFAULT_FINISHES, resolveFinish, type FinishRegistry } from './index.ts';
import { bindShine } from './shine.ts';

export interface ShineSurfaceProps {
  /** a finish id the game registered; unknown or 'none' draws no shine (tilt and light variables still run) */
  finish: string;
  finishes?: FinishRegistry;
  /** the accessible name, already worded by the game */
  label: string;
  idle?: boolean;
  phase?: number;
  maxDeg?: number;
  speed?: Speed | (() => Speed);
  onActivate?: () => void;
  className?: string;
  children: ReactNode;
}

export function ShineSurface({ finish, finishes, label, idle, phase, maxDeg, speed, onActivate, className, children }: ShineSurfaceProps) {
  const ref = useRef<HTMLDivElement>(null);
  const activate = useRef(onActivate);
  useEffect(() => { activate.current = onActivate; });
  const active = onActivate !== undefined;
  const drawn = resolveFinish(finish, finishes ?? DEFAULT_FINISHES) !== null;
  useEffect(() => {
    const b = bindShine(ref.current!, { finish, finishes, idle, phase, maxDeg, speed, onActivate: active ? () => { activate.current?.(); } : undefined });
    return () => { b.destroy(); };
  }, [finish, finishes, idle, phase, maxDeg, speed, active]);
  return (
    <div ref={ref} data-part="shine" role={active ? 'button' : 'group'} tabIndex={0} aria-label={label} className={className}>
      <div data-part="shine-card">
        <div data-part="shine-face">{children}</div>
        {drawn && (
          <div data-part="shine-material" aria-hidden="true">
            <canvas data-part="shine-canvas" />
            <i data-part="shine-etch" />
            <i data-part="shine-sparkle" />
            <i data-part="shine-glare" />
            <i data-part="shine-rim" />
            <i data-part="shine-sweep" />
          </div>
        )}
      </div>
    </div>
  );
}
