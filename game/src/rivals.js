// Neon Harbor Sprint — the rival drivers. Each one chases a point ahead on the
// racing line, brakes for the hairpins, and rubber-bands gently: a rival that falls
// far behind the player finds a little extra pace, one that pulls far ahead eases
// off, so the field stays close for the whole race.

import { ROAD_HALF_WIDTH } from './config.js';
import { lateralOffset, pointAhead } from './track.js';

/** A rival: its car, its racing-line offset, and its skill. */
export function createRival(car, skill, laneOffset) {
  return { car, skill, laneOffset, targetSpeed: 0, brakeZone: 0 };
}

/** How sharply the road bends `ahead` units in front of sample `index`. */
function bendAhead(track, index, ahead) {
  const here = track.samples[index].angle;
  const there = pointAhead(track, index, ahead, 0).angle;
  let bend = there - here;
  while (bend > Math.PI) bend -= 2 * Math.PI;
  while (bend < -Math.PI) bend += 2 * Math.PI;
  return bend;
}

/**
 * One AI step: steer toward the racing line, brake for corners, and set the
 * throttle. `gap` is the rival's total race distance minus the player's, so a
 * negative gap (behind) adds pace and a positive one takes it away.
 */
export function stepRival(rival, track, dt, gap) {
  const car = rival.car;
  const index = car.sampleIndex;
  const lookAhead = 150 + car.speed * 0.45;
  const target = pointAhead(track, index, lookAhead, rival.laneOffset);

  // Steer toward the target point.
  const want = Math.atan2(target.y - car.y, target.x - car.x);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, diff * 2.2));

  // Brake for the bend coming up: the tighter the corner, the earlier the brake.
  const bend = Math.abs(bendAhead(track, index, 260));
  const cornerSpeed = 620 - bend * 620;
  const base = car.tuning.maxSpeed;
  const rubberBand = Math.max(-70, Math.min(70, -gap * 0.06));
  const targetSpeed = Math.max(200, Math.min(base + rubberBand, cornerSpeed));

  // Ease back toward the racing line instead of hugging the kerb.
  const off = lateralOffset(track, index, car.x, car.y);
  const lineError = off - rival.laneOffset;
  const correcting = Math.abs(lineError) > ROAD_HALF_WIDTH * 0.5;

  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed + 30 ? 1 : 0;
  rival.targetSpeed = targetSpeed;
  rival.brakeZone = bend;
  return {
    steer: correcting ? Math.max(-1, Math.min(1, steer - lineError * 0.004)) : steer,
    throttle,
    brake,
    drift: false,
  };
}
