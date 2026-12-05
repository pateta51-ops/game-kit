import { Component, type ReactNode, type RefObject } from 'react';

interface Pose { x: number; y: number; angle: number }
interface Snapshot { width: number; poses: Map<HTMLElement, Pose> }
interface Props {
  root: RefObject<HTMLDivElement | null>;
  keyList: string;
  duration: number;
  children: ReactNode;
}

const cards = (root: HTMLElement) =>
  root.querySelectorAll<HTMLElement>(':scope > [data-part="fan"] > [data-part="card"]');
const faceOf = (card: HTMLElement) =>
  card.querySelector<HTMLElement>(':scope > [data-part="face"]');

function fanPose(card: HTMLElement): Pose {
  const style = getComputedStyle(card);
  return {
    x: parseFloat(style.left),
    y: parseFloat(style.width) * parseFloat(style.getPropertyValue('--drop')),
    angle: parseFloat(style.getPropertyValue('--rot')),
  };
}

function rotated(x: number, y: number, angle: number) {
  const radians = angle * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}

export class FanRefan extends Component<Props, unknown, Snapshot | null> {
  private readonly animations = new Map<HTMLElement, Animation>();

  // React calls this before changing any DOM, including a width change in an ancestor.
  override getSnapshotBeforeUpdate(previous: Props): Snapshot | null {
    const { root, keyList, duration } = this.props;
    if (duration === 0 || keyList === previous.keyList || root.current === null) return null;
    const poses = new Map<HTMLElement, Pose>();
    for (const card of cards(root.current)) {
      const pose = fanPose(card);
      const face = faceOf(card);
      if (face !== null && this.animations.has(face)) {
        const style = getComputedStyle(face);
        const [x, y] = style.translate.split(' ').map(parseFloat);
        const offset = rotated(x || 0, y || 0, pose.angle);
        pose.x += offset.x;
        pose.y += offset.y;
        pose.angle += parseFloat(style.rotate) || 0;
      }
      poses.set(card, pose);
    }
    return { width: root.current.getBoundingClientRect().width, poses };
  }

  override componentDidUpdate(_previous: Props, _state: unknown, before: Snapshot | null): void {
    const { root, duration } = this.props;
    if (before === null && duration > 0) return;
    this.stop();
    if (before === null || root.current === null || before.width !== root.current.getBoundingClientRect().width) return;
    for (const card of cards(root.current)) {
      const from = before.poses.get(card);
      const face = faceOf(card);
      if (from === undefined || face === null || typeof face.animate !== 'function') continue;
      const to = fanPose(card);
      const offset = rotated(from.x - to.x, from.y - to.y, -to.angle);
      const angle = from.angle - to.angle;
      if (![offset.x, offset.y, angle].every(Number.isFinite) || (offset.x === 0 && offset.y === 0 && angle === 0)) continue;
      // Translate in the card's coordinates. The face's transform still handles lift and slide.
      this.animations.set(face, face.animate([
        { translate: `${String(offset.x)}px ${String(offset.y)}px`, rotate: `${String(angle)}deg`, pointerEvents: 'none' },
        { translate: '0px 0px', rotate: '0deg', pointerEvents: 'none' },
      ], { duration, easing: 'ease-out', fill: 'backwards' }));
    }
  }

  override componentWillUnmount(): void {
    this.stop();
  }

  private stop(): void {
    for (const animation of this.animations.values()) animation.cancel();
    this.animations.clear();
  }

  override render(): ReactNode {
    return this.props.children;
  }
}
