// Neon Harbor Sprint — keyboard and mouse input. Arrows or WASD drive, Space is
// the handbrake for drifting, P pauses, M mutes, Enter or a click confirms menus.
// Actions are consumed once (confirm/pause), driving keys are read live.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

const CONFIRM_KEYS = new Set(['Enter', ' ', 'Spacebar']);
const PAUSE_KEYS = new Set(['p', 'P', 'Escape']);
const MUTE_KEYS = new Set(['m', 'M']);

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    keys,
    actions: 0,
    mouseX: 0,
    mouseY: 0,
    mouseClicked: false,
  };

  function onKeyDown(event) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) {
      event.preventDefault();
    }
    if (CONFIRM_KEYS.has(event.key) && !event.repeat) state.actions |= ACTION_CONFIRM;
    if (PAUSE_KEYS.has(event.key) && !event.repeat) state.actions |= ACTION_PAUSE;
    if (MUTE_KEYS.has(event.key) && !event.repeat) state.actions |= ACTION_MUTE;
    keys.add(event.key.toLowerCase());
  }

  function onKeyUp(event) {
    keys.delete(event.key.toLowerCase());
  }

  function onMouseMove(event) {
    const rect = canvas.getBoundingClientRect();
    state.mouseX = event.clientX - rect.left;
    state.mouseY = event.clientY - rect.top;
  }

  function onMouseDown(event) {
    onMouseMove(event);
    state.mouseClicked = true;
    state.actions |= ACTION_CONFIRM;
  }

  function onBlur() {
    keys.clear();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);

  return state;
}

/** Take and clear the one-shot actions queued since the last call. */
export function takeActions(input) {
  const actions = input.actions;
  input.actions = 0;
  input.mouseClicked = false;
  return actions;
}

/** The driving control for this frame, from the keys held down now. */
export function drivingControl(input) {
  const keys = input.keys;
  const left = keys.has('arrowleft') || keys.has('a');
  const right = keys.has('arrowright') || keys.has('d');
  const up = keys.has('arrowup') || keys.has('w');
  const down = keys.has('arrowdown') || keys.has('s');
  return {
    steer: (left ? -1 : 0) + (right ? 1 : 0),
    throttle: up ? 1 : 0,
    brake: down ? 1 : 0,
    drift: keys.has(' ') || keys.has('shift'),
  };
}
