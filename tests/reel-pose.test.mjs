import test from 'node:test';
import assert from 'node:assert/strict';
import {reelPose, reelScene, STEP, SLOTS} from '../reel-pose.mjs';

const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-8, a+' ≠ '+b);
const poses = f => Array.from({length:SLOTS}, (_,i) => reelPose(i*STEP, f, reelScene(0)));

test('one visible front card at rest, all sixteen stacked', () => {
  const stack = poses(0);
  assert.equal(stack.filter(p => p.appear).length, 1);
  for (const p of stack) {
    near(p.x, 0);
    near(p.z, 460);
    assert.equal(p.behindCamera, false);
  }
});
test('deal follows angle, with a cubic swing and a hidden waiting stack', () => {
  const halfway = poses(.15 + .7/15);
  near(halfway[9].yaw, 180 + STEP * .875);
  assert.equal(halfway[0].appear, 0);
  for (const [i,p] of poses(1).entries()) {
    near(p.yaw, i*STEP);
    near(Math.hypot(p.x,p.z),460);
    near(p.appear,1);
  }
});
test('expanded camera sees the far centre and excludes the near side', () => {
  const scene = reelScene(1);
  near(scene.scale,2.3);
  const centre = reelPose(0,1,scene);
  near(centre.z,-1800);
  near(centre.y,0);
  assert.equal(centre.behindCamera,false);
  assert.equal(reelPose(180,1,scene).behindCamera,true);
  near(reelPose(90,1,scene).x,-1800);
  near(reelPose(-90,1,scene).x,1800);
});
test('rotation across revolutions keeps the same projection and opacity', () => {
  for (const a of [-721,-360,-.1,0,180,359.9,1080]) {
    const p = reelPose(a,1,reelScene(.5));
    const q = reelPose(a+360,1,reelScene(.5));
    near(p.x,q.x);
    near(p.z,q.z);
    near(p.appear,1);
    near(p.yaw,a);
  }
});
