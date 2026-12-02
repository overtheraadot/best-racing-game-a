// Neon Harbor Sprint — boot and the one loop. Input is read every frame, the race
// advances in fixed 1/60 s steps, and the renderer paints what is there. The game
// moves between four screens: title, lights, racing, paused and finished.
//
// ?shot=start|race|drift|finish stages that scene instead of running the loop,
// paints it twice and sets window.__shotReady for a screenshot.
// ?autodrive=1 lets the autopilot drive the player (for testing, and for anyone
// who wants to watch a race unfold).

import { BEST_KEY, STEP } from './config.js';
import { createTrack } from './track.js';
import { createRace, EVENT_FINISH, EVENT_LAP, PHASE_FINISHED, PHASE_LIGHTS, PHASE_RACING, PHASE_TITLE, resetRace, startCountdown, stepRace } from './race.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput, drivingControl, takeActions } from './input.js';
import { createRenderer, drawFrame, fitCanvas, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createParticles, spawnConfetti, spawnSpeedLine, spawnSparks, stepParticles } from './particles.js';
import { autopilotControl, stageShot } from './shots.js';
import { createAudio, ensureAudio, playFinishFanfare, playLapChime, playLightBeep, toggleMute, updateEngineSound } from './audio.js';

/** The longest frame the loop catches up on; a longer stall is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const autodrive = params.get('autodrive') === '1';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const track = createTrack();
const race = createRace(track, Math.random);
const renderer = createRenderer(canvas, track);
const particles = createParticles();
const audio = createAudio();

function readBest() {
  try {
    const value = Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '');
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

function runShot(name) {
  fitCanvas(renderer);
  const scene = stageShot(name, race, particles);
  let painted = 0;
  function paint() {
    drawFrame(renderer, {
      race,
      screen: scene.screen,
      particles,
      best: readBest(),
      muted: audio.muted,
      time: performance.now() / 1000,
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastLights = 0;
  let speedLineTimer = 0;

  function announce(message) {
    status.textContent = message;
  }

  function beginRace() {
    resetRace(race);
    startCountdown(race);
    screen = SCREEN_PLAY;
    lastLights = 0;
    announce('Neon Harbor Sprint. Three laps. Beat the field.');
  }

  function handleActions() {
    const actions = takeActions(input);
    if (actions & ACTION_MUTE) {
      const muted = toggleMute(audio);
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM && screen === SCREEN_TITLE) {
      ensureAudio(audio);
      beginRace();
    } else if (actions & ACTION_CONFIRM && screen === SCREEN_OVER) {
      beginRace();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY && race.phase === PHASE_RACING) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Racing.');
    }
    if (actions & ACTION_CONFIRM) ensureAudio(audio);
  }

  function step(dt) {
    if (screen === SCREEN_TITLE) return;
    const control = autodrive ? autopilotControl(race, 0.95) : drivingControl(input);
    const events = stepRace(race, control, dt);
    if (race.phase === PHASE_LIGHTS && race.lights !== lastLights) {
      lastLights = race.lights;
      playLightBeep(audio, false);
    }
    if (race.phase === PHASE_RACING && lastLights !== 0) {
      playLightBeep(audio, true);
      lastLights = 0;
    }
    if (events & EVENT_LAP) playLapChime(audio);
    if (events & EVENT_FINISH) {
      playFinishFanfare(audio);
      screen = SCREEN_OVER;
      if (race.bestLap !== null && (best === null || race.bestLap < best)) {
        best = race.bestLap;
        saveBest(best);
      }
      const line = track.samples[0];
      spawnConfetti(particles, line.x, line.y - 40, 120);
      announce(`Finished ${race.position === 1 ? 'first' : `in place ${race.position}`}.`);
    }
    // Drift sparks behind the player's rear wheels.
    if (race.player.drifting && race.phase === PHASE_RACING) {
      spawnSparks(particles, race.player.x, race.player.y, race.player.angle, 2);
    }
    // Speed lines once the player is really moving.
    speedLineTimer -= dt;
    if (race.player.speed > 520 && speedLineTimer <= 0 && race.phase === PHASE_RACING) {
      spawnSpeedLine(particles, race.player.x, race.player.y, race.player.angle);
      speedLineTimer = 0.12;
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(STEP);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    stepParticles(particles, Math.min(0.05, (now - last) / 1000 + STEP));
    const racing = screen === SCREEN_PLAY && race.phase === PHASE_RACING;
    updateEngineSound(audio, race.player.speed / 640, race.player.drifting, racing);
    drawFrame(renderer, {
      race,
      screen,
      particles,
      best,
      muted: audio.muted,
      time: now / 1000,
    });
  }

  // Leaving the tab pauses a running race rather than letting rivals pull away.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY && race.phase === PHASE_RACING) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // A handle for automated play-testing: read the race state, drive the player.
  window.__nhs = {
    race,
    track,
    get screen() { return screen; },
    get phase() { return race.phase; },
    get lap() { return race.lap; },
    get position() { return race.position; },
    start: beginRace,
  };

  fitCanvas(renderer);
  window.addEventListener('resize', () => fitCanvas(renderer));
  announce('Neon Harbor Sprint. Press Enter or click to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
