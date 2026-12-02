// Neon Harbor Sprint — car physics, shared by the player and the rivals.
// Arcade model: a velocity vector, engine force along the nose, steering that turns
// the nose, and grip that kills sideways slide — loose grip while drifting, so a
// hard turn at speed leaves the tail out and throws sparks.

import { JUMP, PLAYER, RIVAL } from './config.js';
import { isJumpSample, lateralOffset, nearestSample } from './track.js';

/** A car on the track: position, nose direction, velocity, and drift state. */
export function createCar(spec, x, y, angle, tuning) {
  return {
    spec,
    x,
    y,
    angle,
    vx: 0,
    vy: 0,
    speed: 0,
    drifting: false,
    airborne: 0,
    airHeight: 0,
    offTrack: false,
    brakeLight: false,
    steer: 0,
    throttle: 0,
    tuning,
    sampleIndex: 0,
    progress: 0,
    lap: 0,
  };
}

/** Forward speed along the nose, and sideways speed across it. */
function splitVelocity(car) {
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const forward = car.vx * fx + car.vy * fy;
  const lateral = -car.vx * fy + car.vy * fx;
  return { fx, fy, forward, lateral };
}

/**
 * One physics step. `control` is { steer (-1..1), throttle (0..1), brake (0..1),
 * drift (bool) }. `onRoad` says whether the car is on asphalt. Returns true while
 * the car is sliding sideways hard enough to throw sparks.
 */
export function stepCar(car, control, dt, onRoad, jumpHere) {
  const t = car.tuning;
  const { fx, fy, forward, lateral } = splitVelocity(car);

  // Airborne over the dock: the nose holds its line, no grip, no steering.
  if (car.airborne > 0) {
    car.airborne -= dt;
    car.airHeight = Math.sin((1 - car.airborne / JUMP.airTime) * Math.PI) * 46;
    if (car.airborne <= 0) car.airHeight = 0;
    car.x += car.vx * dt;
    car.y += car.vy * dt;
    car.speed = Math.hypot(car.vx, car.vy);
    return false;
  }

  // Steering: sharper at low speed, and sharper still while drifting.
  const speedFactor = Math.min(1, Math.abs(forward) / 240 + 0.25);
  const steerAuthority = t.steerRate * speedFactor * (control.drift ? t.driftSteer : 1);
  const turn = control.steer * steerAuthority * dt * Math.sign(forward || 1);
  car.angle += turn;
  car.steer = control.steer;

  // Engine and brake along the nose.
  let accel = control.throttle * t.engine;
  if (control.brake > 0) accel -= control.brake * t.brake;
  // Rolling drag grows with speed; off-road drag is much stronger.
  const drag = 0.25 + Math.abs(forward) * 0.00045 + (onRoad ? 0 : t.offRoadDrag);
  accel -= forward * drag;
  let newForward = forward + accel * dt;

  // Top speed, and the off-road cap that makes cutting the grass cost time.
  const cap = onRoad ? t.maxSpeed : Math.min(t.maxSpeed, t.offRoadMax);
  if (newForward > cap) newForward = cap;
  if (newForward < -t.reverseMax) newForward = -t.reverseMax;

  // Grip: sideways speed decays toward zero, slowly while drifting.
  const grip = control.drift && Math.abs(forward) > 180 ? t.driftGrip : t.grip;
  const newLateral = lateral * Math.max(0, 1 - grip * dt);

  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  car.vx = nfx * newForward - nfy * newLateral;
  car.vy = nfy * newForward + nfx * newLateral;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);
  car.brakeLight = control.brake > 0 || control.throttle === 0;
  car.drifting = control.drift && Math.abs(newLateral) > 60 && Math.abs(newForward) > 200;
  car.offTrack = !onRoad;

  // The dock jump: fast enough across the gap and the car takes off.
  if (jumpHere && newForward > JUMP.minSpeed) {
    car.airborne = JUMP.airTime;
    car.airHeight = 0;
  }
  return car.drifting;
}

/** Keep two cars from overlapping: push them apart along the line between them. */
export function separateCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const min = 44;
  const d2 = dx * dx + dy * dy;
  if (d2 >= min * min || d2 === 0) return;
  const d = Math.sqrt(d2);
  const push = (min - d) / 2;
  const nx = dx / d;
  const ny = dy / d;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  // A nudge trades a little speed between them.
  const swap = (a.speed + b.speed) * 0.02;
  a.speed = Math.max(0, a.speed - swap);
  b.speed = Math.max(0, b.speed - swap);
}

/** Tuning for the player car, and for a rival of the given skill (1.0 fastest). */
export function playerTuning() {
  return { ...PLAYER };
}

export function rivalTuning(skill) {
  return {
    ...RIVAL,
    engine: RIVAL.engine * skill,
    maxSpeed: RIVAL.maxSpeed * skill,
    steerRate: RIVAL.steerRate * (0.9 + skill * 0.1),
  };
}

/** Re-exports used by the race module to read a car's place on the track. */
export { isJumpSample, lateralOffset, nearestSample };
