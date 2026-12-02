// Neon Harbor Sprint — the circuit: a closed Catmull-Rom loop through the control
// points, baked into evenly walked centreline samples. Everything about position on
// track (nearest sample, distance along the loop, lap counting, the dock jump) lives here.

import { CONTROL_POINTS, JUMP, ROAD_HALF_WIDTH, SAMPLES_PER_SEGMENT } from './config.js';

/** One baked centreline sample: where the road is and which way it runs. */
function makeSample(x, y, angle) {
  return { x, y, angle, jump: false };
}

/** Catmull-Rom interpolation between p1 and p2, guided by p0 and p3. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    2 * p1 +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

/** Bake the closed loop into samples, then rotate so sample 0 is the start line
 *  (the south straight, near x = 900) and mark the dock-jump samples. */
function bakeSamples() {
  const points = CONTROL_POINTS;
  const count = points.length;
  const raw = [];
  for (let i = 0; i < count; i += 1) {
    const p0 = points[(i - 1 + count) % count];
    const p1 = points[i];
    const p2 = points[(i + 1) % count];
    const p3 = points[(i + 2) % count];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s += 1) {
      const t = s / SAMPLES_PER_SEGMENT;
      raw.push(makeSample(
        catmullRom(p0[0], p1[0], p2[0], p3[0], t),
        catmullRom(p0[1], p1[1], p2[1], p3[1], t),
        0,
      ));
    }
  }
  for (let i = 0; i < raw.length; i += 1) {
    const next = raw[(i + 1) % raw.length];
    raw[i].angle = Math.atan2(next.y - raw[i].y, next.x - raw[i].x);
  }
  // Start line: the sample closest to the south straight at x = 900.
  let start = 0;
  let best = Infinity;
  for (let i = 0; i < raw.length; i += 1) {
    const d = Math.hypot(raw[i].x - 900, raw[i].y - 2080);
    if (d < best) {
      best = d;
      start = i;
    }
  }
  const samples = raw.slice(start).concat(raw.slice(0, start));
  for (const sample of samples) {
    if (sample.y > 2000 && sample.x >= JUMP.xMin && sample.x <= JUMP.xMax) sample.jump = true;
  }
  return samples;
}

/**
 * The baked circuit. `samples` runs from the start line around the loop and back;
 * `length` is the loop's length in world units; `cumulative[i]` is the distance
 * along the loop to sample i.
 */
export function createTrack() {
  const samples = bakeSamples();
  const cumulative = new Float64Array(samples.length + 1);
  for (let i = 0; i < samples.length; i += 1) {
    const next = samples[(i + 1) % samples.length];
    cumulative[i + 1] = cumulative[i] + Math.hypot(next.x - samples[i].x, next.y - samples[i].y);
  }
  const length = cumulative[samples.length];
  return { samples, cumulative, length, count: samples.length };
}

/** Index of the centreline sample nearest to (x, y), searching from a hint index.
 *  A car moves only a sample or two per step, so a window around the hint is
 *  enough; a full scan runs only when the window finds nothing close (a fresh
 *  grid placement, or a car that cut a corner hard). */
export function nearestSample(track, x, y, hint) {
  const { samples, count } = track;
  const WINDOW = 40;
  let bestIndex = hint;
  let bestDist = Infinity;
  for (let k = -WINDOW; k <= WINDOW; k += 1) {
    const i = (hint + k + count) % count;
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestDist) {
      bestDist = d;
      bestIndex = i;
    }
  }
  if (bestDist > 300 * 300) {
    // Nothing close in the window: fall back to the full loop.
    for (let i = 0; i < count; i += 1) {
      const dx = samples[i].x - x;
      const dy = samples[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        bestIndex = i;
      }
    }
  }
  return { index: bestIndex, distance: Math.sqrt(bestDist) };
}

/** Signed distance from the centreline: negative is left of the direction of travel. */
export function lateralOffset(track, index, x, y) {
  const s = track.samples[index];
  const dx = x - s.x;
  const dy = y - s.y;
  return -Math.sin(s.angle) * dx + Math.cos(s.angle) * dy;
}

/** Distance along the loop to a sample index. */
export function distanceAlong(track, index) {
  return track.cumulative[index];
}

/**
 * Advance a car's tracked progress. `tracker` keeps its last sample index and its
 * total distance travelled; a step that jumps more than half the loop is read as
 * going backwards, not teleporting. Returns the lap count (0 before the first
 * crossing) and how far into the current lap the car is.
 */
export function advanceProgress(track, tracker, x, y) {
  const { index } = nearestSample(track, x, y, tracker.index);
  let delta = index - tracker.index;
  if (delta > track.count / 2) delta -= track.count;
  if (delta < -track.count / 2) delta += track.count;
  tracker.index = index;
  // Only forward motion counts toward the lap; reversing unwinds it.
  const step = (delta / track.count) * track.length;
  tracker.total += step;
  const lap = Math.floor(tracker.total / track.length);
  const intoLap = tracker.total - lap * track.length;
  return { lap, intoLap, index, step };
}

/** A fresh progress tracker, sitting on the start line. */
export function createProgressTracker() {
  return { index: 0, total: 0 };
}

/** Is this centreline sample part of the dock jump? */
export function isJumpSample(track, index) {
  return track.samples[index].jump;
}

/** Is the car off the road? (Beyond the asphalt, not counting the jump gap.) */
export function offRoad(track, x, y, hint) {
  const { distance } = nearestSample(track, x, y, hint);
  return distance > ROAD_HALF_WIDTH;
}

/** The point `ahead` world units along the loop from sample `index`, plus a
 *  sideways offset (for the racing line and the rivals' spread). */
export function pointAhead(track, index, ahead, offset) {
  const target = track.cumulative[index] + ahead;
  const wrapped = ((target % track.length) + track.length) % track.length;
  let lo = 0;
  let hi = track.count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.cumulative[mid] < wrapped) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.max(0, lo - 1);
  const s = track.samples[i];
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  return { x: s.x + nx * offset, y: s.y + ny * offset, angle: s.angle };
}
