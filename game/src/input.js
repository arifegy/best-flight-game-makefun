// input.js — keyboard + mouse steering, normalised into one control state.
// Edge-triggered actions (drop, pause, mute, restart, confirm) are queued
// so main.js consumes each press exactly once per frame.

import { clamp } from './config.js';

const KEYMAP = {
  ArrowUp: 'pitchUp', KeyW: 'pitchUp',
  ArrowDown: 'pitchDown', KeyS: 'pitchDown',
  ArrowLeft: 'rollLeft', KeyA: 'rollLeft',
  ArrowRight: 'rollRight', KeyD: 'rollRight',
  ShiftLeft: 'throttleUp', ShiftRight: 'throttleUp',
  ControlLeft: 'throttleDown', ControlRight: 'throttleDown',
  Space: 'brake',
};

const ACTION_KEYS = {
  KeyX: 'drop',
  KeyP: 'pause',
  KeyM: 'mute',
  KeyR: 'restart',
  Enter: 'confirm',
  NumpadEnter: 'confirm',
  Digit1: 'diff0', Digit2: 'diff1', Digit3: 'diff2',
  Escape: 'pause',
};

export function createInput(canvas) {
  const held = new Set();
  const queue = [];
  const pointer = { active: false, x: 0.5, y: 0.5, down: false };

  function onKeyDown(e) {
    const action = ACTION_KEYS[e.code];
    if (action && !e.repeat) queue.push(action);
    const control = KEYMAP[e.code];
    if (control) {
      held.add(control);
      e.preventDefault();
    }
    if (e.code === 'Space') e.preventDefault();
  }

  function onKeyUp(e) {
    const control = KEYMAP[e.code];
    if (control) held.delete(control);
  }

  function onPointerMove(e) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    pointer.y = clamp((e.clientY - rect.top) / rect.height, 0, 1);
    pointer.active = true;
  }

  function onPointerDown(e) {
    pointer.down = true;
    onPointerMove(e);
  }

  function onPointerUp() {
    pointer.down = false;
  }

  function onBlur() {
    held.clear();
    pointer.down = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);

  return {
    pointer,
    // Normalised flight controls for physics.stepFlight.
    readControls() {
      let pitch = 0;
      let roll = 0;
      if (held.has('pitchUp')) pitch += 1;
      if (held.has('pitchDown')) pitch -= 1;
      if (held.has('rollRight')) roll += 1;
      if (held.has('rollLeft')) roll -= 1;
      // Mouse steering while held: pointer offset from centre is the stick,
      // with a dead zone so resting the hand does not wander the nose.
      if (pointer.down) {
        const dx = (pointer.x - 0.5) * 2;
        const dy = (0.5 - pointer.y) * 2;
        if (Math.abs(dx) > 0.08) roll = clamp(dx * 1.4, -1, 1);
        if (Math.abs(dy) > 0.08) pitch = clamp(dy * 1.2, -1, 1);
      }
      let throttleDelta = 0;
      if (held.has('throttleUp')) throttleDelta += 1;
      if (held.has('throttleDown')) throttleDelta -= 1;
      return {
        pitch,
        roll,
        throttleDelta,
        brake: held.has('brake'),
        anyStick: pitch !== 0 || roll !== 0,
      };
    },
    // Drain queued one-shot actions for this frame.
    drainActions() {
      const out = queue.slice();
      queue.length = 0;
      return out;
    },
    isHeld(name) {
      return held.has(name);
    },
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
    },
  };
}
