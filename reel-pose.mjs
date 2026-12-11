// Pose maths for the homepage reel: 16 cards on the inside of a cylinder, seen through CSS perspective.
// Pure functions only (no DOM), shared by the browser hero and the unit tests in tests/reel-pose.test.mjs.
//
// Angles are in degrees. A card's angle is its place on the ring as the viewer sees it right now
// (its resting slot plus the ring's spin): 0 is the far centre of the ring, ±180 is nearest the camera.
// Two values, each 0 to 1, drive the whole entrance:
//   formation  the loader deals the cards from a stack at the front out to their places on the ring;
//   expansion  the ring grows around the viewer, from a small tilted ring to a wall that fills the screen.

export const CARD = Object.freeze({width: 270, height: 480});
export const COUNT = 16;

/** Ring before expansion (expansion = 0) and after it (expansion = 1). */
export const SCENE_START = Object.freeze({radius: 460, tilt: -22, roll: -20, perspective: 1000, scale: 0.52});
export const SCENE_END = Object.freeze({radius: 1800, tilt: 0, roll: 0, perspective: 450, scale: 2.3});

/** Share of the formation timeline each card spends being dealt; the rest staggers the start times. */
export const DEAL_WINDOW = 0.34;
/** Cards closer than this to the camera plane (in screen pixels along z) count as behind the camera. */
export const NEAR_PLANE = 24;

const clamp01 = v => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rad = d => (d * Math.PI) / 180;

/** Ease-out cubic: fast start, gentle landing. */
export const easeOutCubic = t => 1 - (1 - clamp01(t)) ** 3;

/** The same angle in (-180, 180]. */
export function normalizeAngle(angle) {
  const a = ((((angle + 180) % 360) + 360) % 360) - 180;
  return a === -180 ? 180 : a;
}

/** Resting angle of a slot: slot * 360 / count, normalized. */
export function slotAngle(slot, count = COUNT) {
  return normalizeAngle((slot * 360) / count);
}

/** Ring settings at an expansion between 0 and 1 (the caller applies the timing curve). */
export function sceneAt(expansion) {
  const t = clamp01(expansion);
  const scene = {};
  for (const key of Object.keys(SCENE_START)) scene[key] = lerp(SCENE_START[key], SCENE_END[key], t);
  return scene;
}

/**
 * Where the loader is in dealing a card that rests at `angle`, from 0 (still on the stack) to 1 (in place).
 * Cards are dealt in angle order, starting next to the front on the left (-180) and going round to +180.
 */
export function dealProgress(angle, formation) {
  const order = (normalizeAngle(angle) + 180) / 360; // 0 just left of the front, → 1 just right of it
  const start = order * (1 - DEAL_WINDOW);
  return easeOutCubic((clamp01(formation) - start) / DEAL_WINDOW);
}

/**
 * Pose of one card.
 * @param {number} angle      the card's angle on the ring now (slot plus spin), degrees
 * @param {number} formation  0 = all cards stacked at the front, 1 = all dealt to their places
 * @param {object} scene      ring settings, usually sceneAt(expansion)
 * @returns {{x:number,y:number,z:number,yaw:number,scale:number,appear:number,behindCamera:boolean}}
 *   x, y, z  position inside the ring in ring units (before the ring's own scale); yaw in degrees;
 *   scale    card scale; appear  opacity 0..1; behindCamera  true when the card should be hidden.
 */
export function reelPose(angle, formation, scene) {
  const rest = normalizeAngle(angle);
  const dealt = dealProgress(rest, formation);
  // Cards leave the stack at the front (±180) and travel round the near side to their place.
  const from = rest >= 0 ? 180 : -180;
  const a = from + (rest - from) * dealt;
  const r = rad(a);
  const x = -Math.sin(r) * scene.radius;
  const z = -Math.cos(r) * scene.radius;
  // A card still on the stack sits slightly smaller, so the stack reads as a deck.
  const scale = lerp(0.86, 1, dealt);
  // Distance from the camera plane in screen pixels: the ring is scaled about its centre at z = 0,
  // and the camera sits `perspective` pixels in front of that centre.
  const screenZ = z * scene.scale;
  const behindCamera = screenZ > scene.perspective - NEAR_PLANE;
  return {x, y: 0, z, yaw: normalizeAngle(a), scale, appear: dealt, behindCamera};
}
