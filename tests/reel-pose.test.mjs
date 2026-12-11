import test from "node:test";
import assert from "node:assert/strict";
import {
  COUNT, SCENE_START, SCENE_END, DEAL_WINDOW, NEAR_PLANE,
  normalizeAngle, slotAngle, sceneAt, dealProgress, easeOutCubic, reelPose,
} from "../reel-pose.mjs";

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} is not within ${eps} of ${b}`);
const done = 1, start = sceneAt(0), end = sceneAt(1);

test("angles normalize into (-180, 180]", () => {
  assert.equal(normalizeAngle(0), 0);
  assert.equal(normalizeAngle(180), 180);
  assert.equal(normalizeAngle(-180), 180);
  assert.equal(normalizeAngle(540), 180);
  assert.equal(normalizeAngle(190), -170);
  assert.equal(normalizeAngle(-190), 170);
  assert.equal(normalizeAngle(720 + 45), 45);
});

test("16 slots sit 22.5 degrees apart, slot 8 nearest the camera", () => {
  assert.equal(slotAngle(0), 0);
  assert.equal(slotAngle(1), 22.5);
  assert.equal(slotAngle(8), 180);
  assert.equal(slotAngle(15), -22.5);
  const all = Array.from({length: COUNT}, (_, i) => slotAngle(i));
  assert.equal(new Set(all).size, COUNT);
});

test("the scene scale sizes the cards", () => {
  near(reelPose(0, done, end).scale, SCENE_END.scale);
  near(reelPose(0, done, sceneAt(0.5)).scale, (SCENE_START.scale + SCENE_END.scale) / 2);
});

test("sceneAt interpolates every ring setting and clamps", () => {
  assert.deepEqual(sceneAt(0), {...SCENE_START});
  assert.deepEqual(sceneAt(1), {...SCENE_END});
  assert.deepEqual(sceneAt(-2), {...SCENE_START});
  assert.deepEqual(sceneAt(3), {...SCENE_END});
  const half = sceneAt(0.5);
  near(half.radius, 1130); near(half.tilt, -11); near(half.roll, -10); near(half.perspective, 725); near(half.scale, 1.41);
});

test("a dealt card sits on the cylinder: x = -sin(a)·r, z = -cos(a)·r, yaw = a", () => {
  for (let i = 0; i < COUNT; i++) {
    const a = slotAngle(i), p = reelPose(a, done, start), r = (a * Math.PI) / 180;
    near(p.x, -Math.sin(r) * SCENE_START.radius, 1e-6);
    near(p.z, -Math.cos(r) * SCENE_START.radius, 1e-6);
    near(Math.hypot(p.x, p.z), SCENE_START.radius, 1e-6);
    assert.equal(p.yaw, a);
    assert.equal(p.y, 0);
    assert.equal(p.appear, 1);
    near(p.scale, SCENE_START.scale);
  }
});

test("0 is the far centre and ±180 the point nearest the camera", () => {
  const far = reelPose(0, done, start), front = reelPose(180, done, start);
  near(far.x, 0, 1e-9); near(far.z, -SCENE_START.radius);
  near(front.x, 0, 1e-9); near(front.z, SCENE_START.radius);
  const left = reelPose(-90, done, start), right = reelPose(90, done, start);
  assert.ok(left.x > 0 && right.x < 0, "positive angles go to the left of the far centre (x = -sin a)");
});

test("before formation every card is on the stack at the front, invisible", () => {
  for (let i = 0; i < COUNT; i++) {
    const p = reelPose(slotAngle(i), 0, start);
    near(p.x, 0, 1e-6);
    near(p.z, SCENE_START.radius, 1e-6);
    assert.equal(p.appear, 0);
    near(p.scale, 0.86 * SCENE_START.scale);
  }
});

test("cards are dealt in angle order, starting just left of the front", () => {
  const order = Array.from({length: COUNT}, (_, i) => slotAngle(i)).sort((a, b) => a - b);
  for (const f of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    const progress = order.map(a => dealProgress(a, f));
    for (let i = 1; i < progress.length; i++) assert.ok(progress[i] <= progress[i - 1], `deal order broken at formation ${f}`);
  }
  assert.ok(dealProgress(-157.5, 0.2) > 0, "the first card is moving early");
  assert.equal(dealProgress(180, 0.2), 0, "the last card waits");
});

test("formation 1 finishes every card, and dealing eases out", () => {
  for (let i = 0; i < COUNT; i++) assert.equal(dealProgress(slotAngle(i), 1), 1);
  near(easeOutCubic(0.5), 0.875);
  assert.ok(easeOutCubic(0.25) > 0.25, "ease-out is ahead of linear");
  // The last card is dealt within the final DEAL_WINDOW of the timeline.
  assert.equal(dealProgress(180, 1 - DEAL_WINDOW), 0);
});

test("a card being dealt travels round the near side, never through the far centre", () => {
  for (const rest of [-112.5, 112.5]) {
    let previous = 180;
    for (let f = 0; f <= 1.0001; f += 0.02) {
      const p = reelPose(rest, f, start);
      near(Math.hypot(p.x, p.z), SCENE_START.radius, 1e-6);
      assert.ok(Math.abs(p.yaw) >= Math.abs(rest) - 1e-9, "stays between the front and its slot");
      assert.ok(Math.abs(p.yaw) <= previous + 1e-9, "moves steadily away from the front");
      previous = Math.abs(p.yaw);
    }
    assert.equal(reelPose(rest, 1, start).yaw, rest);
  }
});

test("appear fades in with dealing", () => {
  const a = slotAngle(3);
  const values = [0, 0.25, 0.5, 0.75, 1].map(f => reelPose(a, f, start).appear);
  for (let i = 1; i < values.length; i++) assert.ok(values[i] >= values[i - 1]);
  assert.equal(values[0], 0);
  assert.equal(values.at(-1), 1);
});

test("before expansion no card is behind the camera", () => {
  for (let i = 0; i < COUNT; i++) assert.equal(reelPose(slotAngle(i), done, start).behindCamera, false);
});

test("after expansion the near half of the wall is behind the camera and the far side stays visible", () => {
  assert.equal(reelPose(180, done, end).behindCamera, true);
  assert.equal(reelPose(90, done, end).behindCamera, false);
  assert.equal(reelPose(0, done, end).behindCamera, false);
  // The cut-off is where the card's distance reaches the camera plane.
  const limit = (SCENE_END.perspective - NEAR_PLANE) / SCENE_END.radius; // -cos(a) at the cut-off
  const cutoff = (Math.acos(-limit) * 180) / Math.PI;
  assert.equal(reelPose(cutoff - 1, done, end).behindCamera, false);
  assert.equal(reelPose(cutoff + 1, done, end).behindCamera, true);
});

test("spinning the ring moves cards continuously across the ±180 seam", () => {
  const a = reelPose(179.5, done, end), b = reelPose(-179.5, done, end);
  near(a.z, b.z, 1e-9);
  near(a.x, -b.x, 1e-9);
  assert.ok(Math.abs(a.x) < 20);
});
