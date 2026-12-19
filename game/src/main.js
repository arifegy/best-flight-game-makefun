// main.js — game loop and state machine for SKYWARD RELAY.
// States: title -> flying -> (paused) -> ended. Also owns the falling
// cargo crate, event routing (physics/missions -> audio/effects), ship
// movement, and the deterministic ?shot= staging used for screenshots.

import { VIEW, DIFFICULTIES, LEGS, clamp, damp } from './config.js';
import { generateWorld, distanceTo } from './world.js';
import { createPlane, stepFlight, applyDamage, predictCargoLanding } from './physics.js';
import {
  createMissionState, updateMissions, resolveCargoDrop, resolveLanding,
  currentObjective, inStormLeg, showBanner, breakCombo,
} from './missions.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { drawWorld, drawRain, drawVignette } from './render-sky.js';
import {
  drawPlane, drawPlaneShadow, createParticles, emitContrail,
  drawParticles, drawSpeedLines, drawCargoCrate, drawCargoReticle,
} from './render-plane.js';
import { drawHUD, drawTitle, drawEndScreen, drawPause, drawPopups } from './hud.js';
import { DAMAGE } from './config.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
if (!ctx) {
  document.getElementById('fallback').hidden = false;
  throw new Error('Canvas 2D unavailable');
}
canvas.width = VIEW.width;
canvas.height = VIEW.height;

const params = new URLSearchParams(window.location.search);
const SEED = Number.parseInt(params.get('seed') || '7', 10) || 7;
const SHOT = params.get('shot');

const input = createInput(canvas);
const audio = createAudio();

const state = {
  mode: 'title',            // title | flying | paused | ended
  time: 0,
  seed: SEED,
  difficultyIndex: 1,       // COURIER by default
  difficulty: DIFFICULTIES[1],
  world: null,
  plane: null,
  mission: null,
  camera: null,
  stormAmount: 0,
  cargo: null,              // falling crate, when dropped
  particles: createParticles(),
  endTimer: 0,              // delay before end screen so the moment lands
  warningTimer: 0,
  muted: false,
  shotMode: Boolean(SHOT),
  titleRollLatch: 0,
};

function resetRelay(difficultyIndex) {
  state.difficultyIndex = clamp(difficultyIndex, 0, DIFFICULTIES.length - 1);
  state.difficulty = DIFFICULTIES[state.difficultyIndex];
  state.world = generateWorld(state.seed, state.difficulty);
  state.plane = createPlane(state.world.start);
  state.plane.fuel = state.difficulty.fuel;
  state.mission = createMissionState(state.world, state.difficulty);
  state.cargo = null;
  state.particles = createParticles();
  state.stormAmount = 0;
  state.endTimer = 0;
}

function startRelay() {
  resetRelay(state.difficultyIndex);
  state.mode = 'flying';
  audio.unlock();
  audio.click();
  showBanner(state.mission, LEGS[0].name, LEGS[0].brief, state.time, 4.2);
}

// ---------------------------------------------------------- staging ---
// Deterministic screenshot compositions: ?shot=cover|title|storm|landing
// Each sets a rich, honest game state (real HUD, real world) and freezes
// physics so the frame is stable whenever the shutter fires.
function stageShot(name) {
  resetRelay(1); // COURIER
  const { world, plane, mission } = state;
  state.mode = 'flying';
  state.time = 14.25;
  state.landingShot = name === 'landing';

  const markDoneBefore = (objectiveIndex) => {
    world.objectives.forEach((o, i) => { if (i < objectiveIndex) o.done = true; });
    mission.objectiveIndex = objectiveIndex;
    mission.legIndex = world.objectives[objectiveIndex].legIndex;
    mission.ringsHit = world.objectives
      .slice(0, objectiveIndex).filter((o) => o.kind === 'ring').length;
  };

  if (name === 'title') {
    state.mode = 'title';
    plane.x = -30; plane.z = 150; plane.altitude = 126;
    plane.bank = 0.24; plane.pitch = 0.05; plane.speed = 58;
    plane.throttle = 0.62;
  } else if (name === 'storm') {
    const idx = world.objectives.findIndex((o) => o.legIndex === 3);
    markDoneBefore(idx + 1);
    const ring = world.objectives[idx + 1];
    plane.x = ring.x - 55; plane.z = ring.z - 165; plane.altitude = ring.altitude + 6;
    plane.bank = 0.42; plane.pitch = -0.04; plane.speed = 71;
    plane.throttle = 0.86; plane.fuel = 54; plane.hull = 78;
    mission.score = 12480; mission.combo = 2.25; mission.comboChain = 5;
    mission.legTimer = 31;
    state.stormAmount = 1;
    // No leg banner in any ?shot= frame (see drawBanner in hud.js).
  } else if (name === 'landing') {
    const idx = world.objectives.length - 1;
    markDoneBefore(idx);
    const rw = world.runway;
    // Short final: 250 m from the threshold, 28 m up (on the glidepath
    // cue), slightly left of centreline so the strip sits clear of the
    // fuselage. At true scale a 46 m strip 250 m out is only ~102 px
    // wide and a ~30 px tall band, so the shot exaggerates the strip
    // (visualWidthScale, drawRunway) and the ground plane
    // (cam.groundStretch, render-sky) — the trapezoid then fills the
    // middle of the frame from near the plane toward the horizon,
    // threshold ~305 px wide, numbers painted on the asphalt.
    plane.x = rw.x - 20;
    plane.z = rw.z - rw.length / 2 - 250;
    plane.altitude = 28;
    plane.bank = -0.04; plane.pitch = -0.04; plane.speed = 39;
    plane.throttle = 0.3; plane.fuel = 38; plane.hull = 88;
    plane.verticalSpeed = -2.4;
    mission.score = 16920; mission.combo = 2.5; mission.comboChain = 6;
    mission.legTimer = 44;
    rw.visualWidthScale = 3;
    // Shrink the home island for the shot and switch it to the
    // ground-projected field renderer (patchwork fields, road, trees,
    // buildings) so terrain reads as terrain and sea shows both sides
    // instead of one giant flat green ellipse owning the frame.
    const home = world.islands.find((i) => i.x === rw.x && i.z === rw.z);
    if (home) {
      home.radius = 340; home.peak = 18; home.groundDetail = true;
      home.houses = home.houses.filter((h) => Math.hypot(h.dx, h.dz) < 300);
      home.palms = home.palms.filter((p) => Math.hypot(p.dx, p.dz) < 320);
    }
  } else {
    // cover (default): big golden ring upper-right, green town island
    // lower-left, blue sea between and below, HUD fully lit. Higher and
    // nose-down versus the old framing so the sea band actually shows;
    // the hero island is shrunk for the shot so its sand rim no longer
    // swallows the lower half of the frame.
    const ring = world.objectives[0];
    plane.x = ring.x - 44; plane.z = ring.z - 136; plane.altitude = ring.altitude + 21;
    plane.bank = -0.18; plane.pitch = -0.09; plane.speed = 67;
    plane.throttle = 0.78; plane.fuel = 86; plane.hull = 92;
    mission.score = 4850; mission.combo = 2; mission.comboChain = 4;
    mission.ringsHit = 2;
    mission.legTimer = 23;
    const hero = world.islands.find((i) => i.name === 'Seroja' && i.z === 520);
    if (hero) {
      hero.radius = 215;
      hero.houses = hero.houses.filter((h) => Math.hypot(h.dx, h.dz) < 160);
      hero.palms = hero.palms.filter((p) => Math.hypot(p.dx, p.dz) < 185);
    }
  }
}

// ------------------------------------------------------------- cargo ---
function dropCargo() {
  const { plane, mission } = state;
  const obj = currentObjective(state.world, mission);
  if (!obj || obj.kind !== 'cargo' || mission.cargoDropped) return;
  mission.cargoDropped = true;
  state.cargo = {
    x: plane.x, z: plane.z, alt: plane.altitude - 3,
    vx: Math.sin(plane.heading) * plane.speed,
    vz: Math.cos(plane.heading) * plane.speed,
    vy: plane.verticalSpeed,
    spin: 0, chuteOpen: false,
  };
  audio.cargoDrop();
}

function stepCargo(dt) {
  const crate = state.cargo;
  if (!crate) return;
  crate.vy -= 9.8 * dt;
  if (crate.vy < -17 && !crate.chuteOpen) crate.chuteOpen = true;
  if (crate.chuteOpen) crate.vy = Math.max(crate.vy, -7.5);
  crate.vx *= 1 - 0.22 * dt;
  crate.vz *= 1 - 0.22 * dt;
  crate.x += crate.vx * dt;
  crate.z += crate.vz * dt;
  crate.alt += crate.vy * dt;
  crate.spin += dt * (crate.chuteOpen ? 0.4 : 2.2);
  if (crate.alt <= 1) {
    const events = resolveCargoDrop(
      state.world, state.mission, state.plane,
      { x: crate.x, z: crate.z }, state.time);
    handleMissionEvents(events);
    state.cargo = null;
  }
}

// ------------------------------------------------------------- events ---
function handleMissionEvents(events) {
  for (const event of events) {
    switch (event) {
      case 'ring': audio.ring(false); break;
      case 'ring-centre': audio.ring(true); break;
      case 'ring-clip': {
        audio.clip();
        const result = applyDamage(state.plane, DAMAGE.ringPostHit, 'Ring rim tore the wing');
        if (result === 'crash') beginEnd();
        break;
      }
      case 'ring-missed': audio.warning(); break;
      case 'lowpass': audio.lowPass(); break;
      case 'lowpass-warn': audio.warning(); break;
      case 'fuel': audio.fuel(); break;
      case 'near-miss': audio.lowPass(); break;
      case 'cargo-bullseye': audio.cargoHit(true); break;
      case 'cargo-hit': audio.cargoHit(false); break;
      case 'cargo-miss': audio.cargoMiss(); break;
      case 'leg-clear': audio.legClear(); break;
      case 'landed': audio.thud(); break;
      case 'relay-complete':
        audio.victory();
        beginEnd();
        break;
      default: break;
    }
  }
}

function handlePhysicsEvents(events, prevVerticalSpeed) {
  const { plane, mission } = state;
  for (const event of events) {
    switch (event) {
      case 'stall-start': audio.warning(); break;
      case 'fuel-empty': audio.warning(); break;
      case 'splash-skim':
        audio.splash();
        breakCombo(mission);
        break;
      case 'ground-scrape':
        audio.clip();
        breakCombo(mission);
        break;
      case 'runway-bounce': audio.thud(); break;
      case 'touchdown': {
        plane.touchdownSink = Math.max(0, -prevVerticalSpeed);
        const sink = plane.touchdownSink;
        if (sink > DAMAGE.crashSink || plane.speed > 64) {
          plane.crashed = true;
          plane.crashReason = sink > DAMAGE.crashSink
            ? 'Slammed into the strip — gear collapsed'
            : 'Touched down far too fast and ran off the end';
          audio.crash();
          beginEnd();
        } else {
          if (sink > DAMAGE.hardLandingSink) {
            applyDamage(plane, 16, 'Hard landing broke the airframe');
          }
          const events2 = resolveLanding(state.world, mission, plane, state.time);
          handleMissionEvents(events2);
          // Roll-out: bleed speed on the strip while the grade sinks in.
          plane.throttle = 0;
        }
        break;
      }
      case 'crash':
        audio.crash();
        beginEnd();
        break;
      default: break;
    }
  }
}

function beginEnd() {
  if (state.mode === 'ended') return;
  state.mode = 'ended';
  state.endTimer = 0;
}

// -------------------------------------------------------------- update ---
function updateTitle(dt) {
  const { plane } = state;
  // Gentle scenic orbit behind the title: banked, climbing slowly,
  // resetting before it leaves the pretty part of the strait.
  plane.bank = damp(plane.bank, 0.26, 1.2, dt);
  plane.pitch = damp(plane.pitch, 0.05, 1.2, dt);
  plane.heading += Math.sin(plane.bank) * 0.16 * dt;
  plane.x += Math.sin(plane.heading) * plane.speed * dt;
  plane.z += Math.cos(plane.heading) * plane.speed * dt;
  plane.altitude = 126 + Math.sin(state.time * 0.24) * 9;
  plane.propAngle += dt * 34;
  if (plane.z > 1500 || Math.abs(plane.x) > 900) {
    plane.x = -30; plane.z = 120; plane.heading = 0;
  }
  // Difficulty selection with arrows (edge-latched) or 1/2/3.
  const controls = input.readControls();
  const roll = Math.sign(controls.roll);
  if (roll !== 0 && state.titleRollLatch === 0) {
    state.difficultyIndex = clamp(state.difficultyIndex + roll, 0, DIFFICULTIES.length - 1);
    resetRelay(state.difficultyIndex);
    audio.unlock();
    audio.click();
  }
  state.titleRollLatch = roll;
}

function updateFlying(dt) {
  const { world, plane, mission, difficulty } = state;
  const controls = input.readControls();
  const prev = {
    x: plane.x, z: plane.z, altitude: plane.altitude,
    verticalSpeed: plane.verticalSpeed,
  };
  const storm = inStormLeg(mission);
  state.stormAmount = damp(state.stormAmount, storm ? 1 : 0, 0.55, dt);

  // Ships steam along; the low-pass gate tracks the mail ship.
  for (const ship of world.ships) {
    ship.x += Math.sin(ship.heading) * ship.speed * dt;
    ship.z += Math.cos(ship.heading) * ship.speed * dt;
  }
  const obj = currentObjective(world, mission);
  if (obj && obj.kind === 'lowpass' && obj.shipLinked && !obj.done) {
    const ship = world.ships[0];
    obj.x = ship.x;
    obj.z = ship.z;
  }

  const landed = mission.finished && plane.onGround;
  if (landed) {
    // Roll-out deceleration on the strip.
    plane.speed = Math.max(0, plane.speed - 13 * dt);
    plane.x += Math.sin(plane.heading) * plane.speed * dt;
    plane.z += Math.cos(plane.heading) * plane.speed * dt;
    plane.bank = damp(plane.bank, 0, 3, dt);
    plane.pitch = damp(plane.pitch, 0, 3, dt);
    plane.propAngle += dt * (4 + plane.speed * 0.4);
  } else if (!plane.crashed) {
    const events = stepFlight(plane, controls, dt, {
      world, difficulty, time: state.time, inStorm: storm,
      landingArmed: Boolean(obj && obj.kind === 'landing'),
    });
    handlePhysicsEvents(events, prev.verticalSpeed);
    const missionEvents = updateMissions(world, mission, plane, prev, dt, state.time);
    handleMissionEvents(missionEvents);
  }

  stepCargo(dt);
  emitContrail(state.particles, plane, dt);
  plane.shake = Math.max(0, plane.shake - dt * 1.7);

  // Periodic warning beeps while stalled or dry.
  state.warningTimer -= dt;
  if ((plane.stalled || plane.fuel <= 0) && state.warningTimer <= 0) {
    audio.warning();
    state.warningTimer = 1.15;
  }
  audio.updateFlight(plane, storm);
}

function handleActions(actions) {
  for (const action of actions) {
    if (action === 'mute') {
      state.muted = audio.toggleMute();
      continue;
    }
    if (state.shotMode) continue;
    if (state.mode === 'title') {
      if (action === 'confirm') startRelay();
      else if (action.startsWith('diff')) {
        resetRelay(Number(action.slice(4)));
        audio.unlock();
        audio.click();
      }
    } else if (state.mode === 'flying') {
      if (action === 'pause') state.mode = 'paused';
      else if (action === 'drop') dropCargo();
      else if (action === 'restart') startRelay();
    } else if (state.mode === 'paused') {
      if (action === 'pause' || action === 'confirm') state.mode = 'flying';
      else if (action === 'restart') startRelay();
    } else if (state.mode === 'ended') {
      if ((action === 'restart' || action === 'confirm') && state.endTimer > 0.6) {
        startRelay();
      }
    }
  }
}

// --------------------------------------------------------------- render ---
function render() {
  const { world, plane, mission } = state;
  const cam = drawWorld(ctx, state);
  drawPlaneShadow(ctx, cam, plane);
  drawParticles(ctx, cam, state.particles, performance.now() / 1000);

  // Cargo aiming reticle while the drop leg is live.
  const obj = currentObjective(world, mission);
  if (state.mode === 'flying' && obj && obj.kind === 'cargo' && !mission.cargoDropped) {
    const predicted = predictCargoLanding(plane);
    const onTarget = distanceTo(predicted.x, predicted.z, obj.x, obj.z) <= obj.radius;
    drawCargoReticle(ctx, cam, predicted, onTarget);
  }
  if (state.cargo) drawCargoCrate(ctx, cam, state.cargo);

  drawSpeedLines(ctx, plane, state.time);
  const cargoAboard = mission.legIndex <= 2 && !mission.cargoDropped;
  if (state.mode === 'title') {
    // Hero composition: big plane right of the title text.
    drawPlane(ctx, plane, state.time, {
      pos: { x: VIEW.width * 0.72, y: VIEW.height * 0.58 },
      scale: 1.28, cargoAboard: true,
    });
  } else {
    drawPlane(ctx, plane, state.time, { cargoAboard });
  }

  drawRain(ctx, cam, state.stormAmount * state.difficulty.rain, state.time);
  drawVignette(ctx, state.stormAmount);

  if (state.mode === 'title') {
    drawTitle(ctx, {
      time: state.time,
      difficultyIndex: state.difficultyIndex,
      difficulties: DIFFICULTIES,
    });
  } else {
    drawPopups(ctx, state);
    drawHUD(ctx, state);
    if (state.mode === 'paused') drawPause(ctx, state);
    if (state.mode === 'ended' && state.endTimer > 1.15) drawEndScreen(ctx, state);
  }
}

// ---------------------------------------------------------------- loop ---
let lastTimestamp = performance.now();
function frame(nowMs) {
  const dt = clamp((nowMs - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = nowMs;
  handleActions(input.drainActions());

  if (state.shotMode) {
    // Frozen physics, living frame: prop, pulses, rain and lights move.
    state.time += dt * 0.4;
    state.plane.propAngle += dt * 26;
    emitContrail(state.particles, state.plane, dt * 0.4);
  } else if (state.mode === 'title') {
    state.time += dt;
    updateTitle(dt);
  } else if (state.mode === 'flying') {
    state.time += dt;
    updateFlying(dt);
  } else if (state.mode === 'ended') {
    state.time += dt;
    state.endTimer += dt;
    // Keep the world breathing behind the end card.
    if (!state.plane.crashed) updateFlying(dt);
    else {
      state.plane.propAngle += dt * 2;
      state.plane.shake = Math.max(0, state.plane.shake - dt);
    }
  }
  render();
  requestAnimationFrame(frame);
}

// Clicking anywhere unlocks audio (browser policy) and, on the title,
// starts the relay — mouse-only pilots are welcome.
canvas.addEventListener('pointerdown', () => {
  audio.unlock();
});

if (SHOT) stageShot(SHOT);
else resetRelay(state.difficultyIndex);
render();
requestAnimationFrame(frame);
