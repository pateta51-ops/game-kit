// K447: Warp's Edge tokens3d scene.ts screen-to-table mapping, for the caller's own camera.
import type { ToWorld } from './flight3d.ts';

export * from './flight3d.ts';
export { endRect, isSoftwareGl } from './dom.ts';

export interface Vector2Like {
  set(x: number, y: number): this;
}

export interface Vector3Like {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  distanceTo(v: Vector3Like): number;
}

export interface CameraLike {
  readonly fov: number;
  readonly position: Vector3Like;
}

export interface RaycasterLike {
  readonly ray: { intersectPlane(plane: unknown, target: Vector3Like): unknown };
  setFromCamera(coords: Vector2Like, camera: CameraLike): void;
}

export interface ThreeMathLike {
  Plane: new (normal: Vector3Like, constant: number) => unknown;
  Raycaster: new () => RaycasterLike;
  Vector2: new () => Vector2Like;
  Vector3: new (x?: number, y?: number, z?: number) => Vector3Like;
}

/** Screen px (in the canvas box `size()`) to the table plane z = 0, scaled 1:1 with px where the camera's view is h px tall. */
export function tableMapper(camera: CameraLike, size: () => { width: number; height: number }, three: ThreeMathLike): ToWorld {
  const ray = new three.Raycaster(), screen = new three.Vector2(), point = new three.Vector3(), plane = new three.Plane(new three.Vector3(0, 0, 1), 0);
  return (x, y, radius) => {
    const { width: w, height: h } = size();
    ray.setFromCamera(screen.set((x / w) * 2 - 1, 1 - (y / h) * 2), camera);
    ray.ray.intersectPlane(plane, point);
    const distance = h / (2 * Math.tan((camera.fov * Math.PI) / 360));
    return { x: point.x, y: point.y, z: 0, scale: (radius * camera.position.distanceTo(point)) / distance };
  };
}
