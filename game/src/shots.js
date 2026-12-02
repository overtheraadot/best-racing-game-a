// Neon Harbor Sprint — the screenshot scenes behind ?shot=start|race|drift|finish.
// Each one plays the real race forward from a fresh grid with a simple autopilot
// (steer at a point ahead on the racing line, brake for the bend coming up), so the
// frame is what a real race looks like and the same seed always gives the same frame.

import { STEP } from './config.js';
import { pointAhead } from './track.js';
import { PHASE_FINISHED, PHASE_LIGHTS, PHASE_RACING, startCountdown, stepRace } from './race.js';
import { spawnConfetti, spawnSparks } from './particles.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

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
 * The autopilot: steer at a point ahead, brake for corners, drift the hairpins.
 * `pace` scales the target speed (1.0 is flat out). Returns a driving control.
 */
export function autopilotControl(race, pace = 1) {
  const car = race.player;
  const track = race.track;
  const lookAhead = 150 + car.speed * 0.45;
  const target = pointAhead(track, car.sampleIndex, lookAhead, 0);
  const want = Math.atan2(target.y - car.y, target.x - car.x);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));
  const bend = Math.abs(bendAhead(track, car.sampleIndex, 260));
  const cornerSpeed = 620 - bend * 620;
  const targetSpeed = Math.min(car.tuning.maxSpeed * pace, Math.max(200, cornerSpeed));
  return {
    steer,
    throttle: car.speed < targetSpeed ? 1 : 0,
    brake: car.speed > targetSpeed + 30 ? 1 : 0,
    drift: bend > 0.55 && car.speed > 300,
  };
}

/** Step the race forward `seconds` with the autopilot driving the player. */
function raceForward(race, particles, seconds, pace = 1) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const control = autopilotControl(race, pace);
    stepRace(race, control, STEP);
    if (race.phase === PHASE_FINISHED) break;
    if (race.player.drifting) {
      spawnSparks(particles, race.player.x, race.player.y, race.player.angle, 3);
    }
  }
}

/** Run the countdown through to green. */
function runLights(race) {
  let guard = 0;
  while (race.phase === PHASE_LIGHTS && guard < 600) {
    stepRace(race, { steer: 0, throttle: 0, brake: 0, drift: false }, STEP);
    guard += 1;
  }
}

/**
 * Set `race` to the named scene and return the screen to draw over it.
 * start: the grid under the lights. race: mid-race, lap 2, in the pack.
 * drift: the player sliding through the east hairpin, sparks flying.
 * finish: the chequered flag, confetti, the results panel.
 */
export function stageShot(name, race, particles) {
  if (name === 'start') {
    race.phase = PHASE_LIGHTS;
    race.lights = 2;
    race.lightsTimer = 1.7;
    return { screen: SCREEN_PLAY, race };
  }
  // Every scene after the grid runs a real race: lights first, then green.
  startCountdown(race);
  runLights(race);
  if (name === 'drift') {
    // Race up to the east hairpin at full pace, then hold a drift through it.
    let guard = 0;
    while (guard < 60 / STEP) {
      const control = autopilotControl(race, 1.0);
      stepRace(race, control, STEP);
      const s = race.track.samples[race.player.sampleIndex];
      if (s.x > 3000 && s.y < 2050) break;
      guard += 1;
    }
    for (let i = 0; i < Math.round(0.5 / STEP); i += 1) {
      const control = autopilotControl(race, 1.0);
      control.drift = true;
      stepRace(race, control, STEP);
      spawnSparks(particles, race.player.x, race.player.y, race.player.angle, 8);
    }
    return { screen: SCREEN_PLAY, race };
  }
  if (name === 'finish') {
    // Race the whole distance on autopilot, then celebrate at the line.
    let guard = 0;
    while (race.phase !== PHASE_FINISHED && guard < 600 / STEP) {
      const control = autopilotControl(race, 0.98);
      stepRace(race, control, STEP);
      guard += 1;
    }
    const line = race.track.samples[0];
    spawnConfetti(particles, line.x, line.y - 40, 90);
    return { screen: SCREEN_OVER, race };
  }
  // race: into lap 2, in the middle of the pack, at speed — stop part-way
  // through the second lap so the cover is a race in progress, not a finish.
  let guard = 0;
  while (guard < 400 / STEP) {
    const control = autopilotControl(race, 0.94);
    stepRace(race, control, STEP);
    if (race.phase === PHASE_FINISHED) break;
    if (race.player.drifting) spawnSparks(particles, race.player.x, race.player.y, race.player.angle, 3);
    if (race.lap >= 2 && race.player.progress > race.track.length * 0.45) break;
    guard += 1;
  }
  return { screen: SCREEN_PLAY, race };
}
