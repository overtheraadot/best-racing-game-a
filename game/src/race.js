// Neon Harbor Sprint — the race itself: the grid, the countdown lights, lap
// counting, positions, timing, and the finish. It owns the cars and the clock;
// the renderer only paints what it reports.

import { CARS, FIELD_SIZE, LAPS, LIGHTS, PLAYER, RIVAL_SKILL } from './config.js';
import { createCar, playerTuning, rivalTuning, separateCars, stepCar } from './car.js';
import { createProgressTracker, advanceProgress, isJumpSample, offRoad, pointAhead } from './track.js';
import { createRival, stepRival } from './rivals.js';

export const PHASE_TITLE = 'title';
export const PHASE_LIGHTS = 'lights';
export const PHASE_RACING = 'racing';
export const PHASE_FINISHED = 'finished';

export const EVENT_NONE = 0;
export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_WRONG_WAY = 4;

/** Grid slots: two columns behind the start line, player at the back. */
function gridSlot(track, slot) {
  const row = Math.floor(slot / 2);
  const side = slot % 2 === 0 ? -42 : 42;
  const behind = 60 + row * 70;
  const point = pointAhead(track, 0, -behind, side);
  return { x: point.x, y: point.y, angle: point.angle };
}

/** A fresh race: cars on the grid, clock at zero, lights about to go out. */
export function createRace(track, random) {
  const cars = [];
  const rivals = [];
  const trackers = [];
  for (let i = 0; i < FIELD_SIZE; i += 1) {
    const slot = gridSlot(track, FIELD_SIZE - 1 - i);
    const spec = CARS[i];
    if (i === 0) {
      const car = createCar(spec, slot.x, slot.y, slot.angle, playerTuning());
      cars.push(car);
      trackers.push(createProgressTracker());
    } else {
      const skill = RIVAL_SKILL[i - 1];
      const car = createCar(spec, slot.x, slot.y, slot.angle, rivalTuning(skill));
      cars.push(car);
      trackers.push(createProgressTracker());
      const lane = (random() - 0.5) * 90;
      rivals.push(createRival(car, skill, lane));
    }
  }
  // Shuffle the rivals' grid order so the field mixes up every race.
  return {
    track,
    phase: PHASE_TITLE,
    cars,
    rivals,
    trackers,
    player: cars[0],
    lights: 0,
    lightsTimer: 0,
    clock: 0,
    lap: 1,
    lapStart: 0,
    lapTimes: [],
    bestLap: null,
    position: FIELD_SIZE,
    positions: [],
    finished: false,
    finishTime: 0,
    results: [],
    wrongWay: false,
    wrongWayTimer: 0,
    message: '',
    messageTimer: 0,
    countdown: 3,
    airNotice: false,
  };
}

/** Back to the grid for another race. */
export function resetRace(race) {
  const fresh = createRace(race.track, Math.random);
  Object.assign(race, fresh);
  race.phase = PHASE_LIGHTS;
  race.lightsTimer = 0;
}

/** The countdown has begun: three red lights, then green. */
export function startCountdown(race) {
  race.phase = PHASE_LIGHTS;
  race.lights = 0;
  race.lightsTimer = 0;
  race.clock = 0;
  race.countdown = 3;
}

function showMessage(race, text, seconds) {
  race.message = text;
  race.messageTimer = seconds;
}

/** Rank every car by total race distance; the player's place is positions[0]. */
function rankCars(race) {
  const order = race.cars
    .map((car, i) => ({ car, i, total: race.trackers[i].total }))
    .sort((a, b) => b.total - a.total);
  race.positions = order.map((entry) => entry.i);
  race.position = race.positions.indexOf(0) + 1;
  return order;
}

function finishRace(race) {
  race.phase = PHASE_FINISHED;
  race.finished = true;
  race.finishTime = race.clock;
  const order = rankCars(race);
  const leaderTotal = order[0].total;
  race.results = order.map((entry, place) => ({
    place: place + 1,
    name: entry.car.spec.name,
    color: entry.car.spec.color,
    number: entry.car.spec.number,
    // Seconds behind the leader, from the distance still to cover at race speed.
    gapSeconds: (leaderTotal - entry.total) / Math.max(120, entry.car.speed),
    isPlayer: entry.i === 0,
  }));
}

/**
 * One race step. `control` is the player's { steer, throttle, brake, drift }.
 * Returns an event bitmask (lap crossed, finish, wrong way).
 */
export function stepRace(race, control, dt) {
  let events = EVENT_NONE;
  if (race.messageTimer > 0) race.messageTimer -= dt;

  if (race.phase === PHASE_LIGHTS) {
    race.lightsTimer += dt;
    const lit = Math.min(3, Math.floor(race.lightsTimer / LIGHTS.step) + 1);
    if (lit !== race.lights) {
      race.lights = lit;
      race.countdown = 3 - lit;
    }
    if (race.lightsTimer >= LIGHTS.step * 3 + LIGHTS.hold) {
      race.phase = PHASE_RACING;
      race.clock = 0;
      race.lapStart = 0;
      showMessage(race, 'GO!', 1.2);
    }
    return events;
  }
  if (race.phase !== PHASE_RACING) return events;

  race.clock += dt;
  const player = race.player;

  // Player.
  const pTracker = race.trackers[0];
  const pOnRoad = !offRoad(race.track, player.x, player.y, player.sampleIndex);
  const pJump = isJumpSample(race.track, player.sampleIndex);
  const wasAirborne = player.airborne > 0;
  stepCar(player, control, dt, pOnRoad, pJump);
  if (player.airborne > 0 && !wasAirborne) showMessage(race, 'AIRBORNE!', 0.9);
  const pProgress = advanceProgress(race.track, pTracker, player.x, player.y);
  player.sampleIndex = pProgress.index;
  player.progress = pProgress.intoLap;
  player.lap = pProgress.lap;

  // Wrong way: the player is unwinding distance for a while.
  if (pProgress.step < -2) {
    race.wrongWayTimer += dt;
    if (race.wrongWayTimer > 1.2 && !race.wrongWay) {
      race.wrongWay = true;
      events |= EVENT_WRONG_WAY;
      showMessage(race, 'WRONG WAY!', 2);
    }
  } else {
    race.wrongWayTimer = 0;
    race.wrongWay = false;
  }

  // Lap line crossed.
  if (pProgress.lap + 1 > race.lap) {
    const lapTime = race.clock - race.lapStart;
    race.lapTimes.push(lapTime);
    if (race.bestLap === null || lapTime < race.bestLap) race.bestLap = lapTime;
    race.lapStart = race.clock;
    race.lap = pProgress.lap + 1;
    if (race.lap > LAPS) {
      finishRace(race);
      return EVENT_FINISH;
    }
    events |= EVENT_LAP;
    showMessage(race, race.lap === LAPS ? 'FINAL LAP' : `LAP ${race.lap}/${LAPS}`, 1.6);
  }

  // Rivals.
  for (const rival of race.rivals) {
    const car = rival.car;
    const i = race.cars.indexOf(car);
    const tracker = race.trackers[i];
    const onRoad = !offRoad(race.track, car.x, car.y, car.sampleIndex);
    const jump = isJumpSample(race.track, car.sampleIndex);
    const gap = tracker.total - race.trackers[0].total;
    const rivalControl = stepRival(rival, race.track, dt, gap);
    stepCar(car, rivalControl, dt, onRoad, jump);
    const progress = advanceProgress(race.track, tracker, car.x, car.y);
    car.sampleIndex = progress.index;
    car.progress = progress.intoLap;
    car.lap = progress.lap;
  }

  // Car-to-car contact.
  for (let i = 0; i < race.cars.length; i += 1) {
    for (let j = i + 1; j < race.cars.length; j += 1) {
      separateCars(race.cars[i], race.cars[j]);
    }
  }

  rankCars(race);
  return events;
}

/** The player's speed in km/h, for the HUD. */
export function playerSpeedKmh(race) {
  return Math.round((race.player.speed / PLAYER.maxSpeed) * 312);
}

/** Seconds behind the leader, for the HUD gap readout. */
export function gapToLeader(race) {
  if (race.position === 1 || race.positions.length === 0) return 0;
  const leader = race.cars[race.positions[0]];
  const leaderTotal = race.trackers[race.positions[0]].total;
  const mine = race.trackers[0].total;
  const distance = leaderTotal - mine;
  const speed = Math.max(120, leader.speed);
  return distance / speed;
}

/** Format a time as M:SS.mmm. */
export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.---';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  const whole = Math.floor(rest);
  const millis = Math.floor((rest - whole) * 1000);
  return `${minutes}:${String(whole).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}
