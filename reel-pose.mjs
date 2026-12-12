export const SLOTS = 16;
export const STEP = 360 / SLOTS;
const clamp = t => Math.max(0, Math.min(1, t));

export function reelScene(expansion) {
  const t = clamp(expansion);
  return {
    radius: 460 + 1340 * t,
    tilt: -22 * (1 - t),
    roll: -20 * (1 - t),
    perspective: 1000 - 550 * t,
    scale: .52 + 1.78 * t,
  };
}

// Angles are in degrees. Rotation is unbounded so crossing a turn is continuous.
export function reelPose(angle, formation, scene) {
  const offset = ((angle + 180) % 360 + 360) % 360;
  const start = .7 * Math.min(1, offset / (360 - STEP));
  const t = formation >= 1 ? 1 : clamp((formation - start) / .3);
  const yaw = angle - offset * (1 - t) ** 3;
  const a = yaw * Math.PI / 180;
  const x = -Math.sin(a) * scene.radius;
  const z = -Math.cos(a) * scene.radius;
  return {
    x, y: 0, z, yaw, scale: scene.scale,
    appear: offset === 0 ? 1 : clamp(t * 5),
    behindCamera: z * Math.cos(scene.tilt * Math.PI / 180) >= scene.perspective,
  };
}
