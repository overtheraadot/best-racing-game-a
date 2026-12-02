// Neon Harbor Sprint — sound, synthesised live with WebAudio: no audio files.
// An engine hum that follows speed, a skid hiss while drifting, beeps for the
// countdown, a chime on each lap and a little fanfare at the finish.

export function createAudio() {
  return {
    ctx: null,
    engineOsc: null,
    engineGain: null,
    skidSrc: null,
    skidGain: null,
    muted: false,
    started: false,
  };
}

/** Build the audio graph on the first user gesture (browsers demand one). */
export function ensureAudio(audio) {
  if (audio.started) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    audio.ctx = ctx;

    // Engine: two detuned sawtooths through a low-pass filter.
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 60;
    const osc2 = ctx.createOscillator();
    osc2.type = 'square';
    osc2.frequency.value = 30;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc2.start();
    audio.engineOsc = osc;
    audio.engineOsc2 = osc2;
    audio.engineFilter = filter;
    audio.engineGain = gain;

    // Skid: looped white noise through a band-pass.
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 900;
    band.Q.value = 1.2;
    const skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    noise.connect(band);
    band.connect(skidGain);
    skidGain.connect(ctx.destination);
    noise.start();
    audio.skidGain = skidGain;

    audio.started = true;
  } catch {
    // No audio on this machine: the game stays silent and playable.
    audio.started = false;
  }
}

/** Engine pitch and skid volume follow the car every frame. */
export function updateEngineSound(audio, speedRatio, drifting, racing) {
  if (!audio.started || audio.muted) {
    if (audio.engineGain) audio.engineGain.gain.value = 0;
    if (audio.skidGain) audio.skidGain.gain.value = 0;
    return;
  }
  const t = audio.ctx.currentTime;
  const target = racing ? 0.05 + speedRatio * 0.06 : 0;
  audio.engineGain.gain.setTargetAtTime(target, t, 0.08);
  const freq = 55 + speedRatio * 165;
  audio.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
  audio.engineOsc2.frequency.setTargetAtTime(freq * 0.5, t, 0.06);
  audio.engineFilter.frequency.setTargetAtTime(500 + speedRatio * 1400, t, 0.1);
  audio.skidGain.gain.setTargetAtTime(drifting && racing ? 0.05 : 0, t, 0.05);
}

function beep(audio, freq, start, duration, volume) {
  if (!audio.started || audio.muted) return;
  const ctx = audio.ctx;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = freq;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, ctx.currentTime + start);
  gain.gain.linearRampToValueAtTime(volume, ctx.currentTime + start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + start);
  osc.stop(ctx.currentTime + start + duration + 0.05);
}

/** One countdown light: a low beep; the green light is a higher one. */
export function playLightBeep(audio, isGreen) {
  beep(audio, isGreen ? 880 : 440, 0, isGreen ? 0.5 : 0.18, 0.16);
}

/** A lap crossed: a quick two-note chime. */
export function playLapChime(audio) {
  beep(audio, 660, 0, 0.16, 0.14);
  beep(audio, 990, 0.12, 0.24, 0.14);
}

/** The finish: a short rising fanfare. */
export function playFinishFanfare(audio) {
  const notes = [523, 659, 784, 1047];
  notes.forEach((freq, i) => beep(audio, freq, i * 0.14, 0.3, 0.15));
}

export function toggleMute(audio) {
  audio.muted = !audio.muted;
  return audio.muted;
}
