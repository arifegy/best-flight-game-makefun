// physics.js — the flight model. Deliberately arcade-honest: speed, lift,
// stall, banked turns, wind and fuel all interact, so throttle discipline
// matters, but no one needs a pilot's licence to thread a ring.

import { FLIGHT, DAMAGE, clamp, damp, wrapAngle } from './config.js';
import { terrainHeightAt, onRunway } from './world.js';

export function createPlane(start) {
  return {
    x: start.x,
    z: start.z,
    altitude: start.altitude,
    heading: start.heading,
    pitch: 0,               // rad, + nose up
    bank: 0,                // rad, + banked right
    speed: FLIGHT.startSpeed,
    verticalSpeed: 0,       // m/s, + climbing
    throttle: FLIGHT.cruiseThrottle,
    fuel: 100,
    hull: DAMAGE.hullMax,
    stalled: false,
    onGround: false,
    crashed: false,
    crashReason: '',
    propAngle: 0,
    gearDown: true,
    flaps: false,
    boostGlow: 0,
    shake: 0,               // camera shake energy, decays in main
    lastGroundHeight: 0,
    airTime: 0,
  };
}

// Wind for a given moment: a steady base flow plus slow gusts. In the
// storm leg the gusts arrive as proper shoves the pilot must lean against.
export function windAt(time, difficulty, inStorm) {
  const base = difficulty.windBase + (inStorm ? difficulty.stormWind : 0);
  const gustAmp = difficulty.windGust * (inStorm ? 1.9 : 1);
  const gust = Math.sin(time * 0.7) * 0.6 + Math.sin(time * 1.93 + 1.7) * 0.4;
  const cross = Math.sin(time * 0.11 + 0.6) * base + gust * gustAmp;
  const head = Math.cos(time * 0.09) * base * 0.35;
  const vertical = inStorm
    ? Math.sin(time * 2.6) * 2.6 + Math.sin(time * 5.1) * 1.2
    : Math.sin(time * 1.4) * 0.35;
  return { cross, head, vertical, strength: Math.hypot(cross, head) };
}

// One physics step. `input` is the normalised control state from input.js:
// pitch/roll in [-1,1], throttleDelta in [-1,1], brake boolean.
// Returns a list of event strings ('stall-start', 'splash', ...) for
// audio, scoring and screen effects in main.js.
export function stepFlight(plane, input, dt, env) {
  const events = [];
  if (plane.crashed) return events;
  const { world, difficulty, time, inStorm } = env;
  const wind = windAt(time, difficulty, inStorm);
  plane.wind = wind;
  plane.airTime += dt;

  // --- throttle & fuel ----------------------------------------------------
  if (input.throttleDelta !== 0) {
    plane.throttle = clamp(
      plane.throttle + input.throttleDelta * FLIGHT.throttleRate * dt, 0, 1);
  }
  const hasFuel = plane.fuel > 0;
  const effectiveThrottle = hasFuel ? plane.throttle : 0;
  if (hasFuel) {
    const burn = FLIGHT.fuelBurnCruise +
      (FLIGHT.fuelBurnBoost - FLIGHT.fuelBurnCruise) * plane.throttle;
    plane.fuel = Math.max(0, plane.fuel - burn * dt);
    if (plane.fuel === 0) events.push('fuel-empty');
  }
  plane.boostGlow = damp(plane.boostGlow, effectiveThrottle > 0.82 ? 1 : 0, 4, dt);
  plane.flaps = Boolean(input.brake);

  // --- pitch ---------------------------------------------------------------
  // Stick up climbs. The nose also settles toward level on its own, and a
  // stalled wing drops the nose whether the pilot likes it or not.
  const wasStalled = plane.stalled;
  plane.stalled = plane.speed < FLIGHT.stallSpeed && !plane.onGround;
  if (plane.stalled && !wasStalled) events.push('stall-start');
  if (!plane.stalled && wasStalled) events.push('stall-end');

  if (input.pitch !== 0) {
    plane.pitch = clamp(
      plane.pitch + input.pitch * FLIGHT.pitchRate * dt,
      -FLIGHT.pitchLimit, FLIGHT.pitchLimit);
  } else {
    plane.pitch = damp(plane.pitch, 0, FLIGHT.pitchReturn, dt);
  }
  if (plane.stalled) {
    plane.pitch = damp(plane.pitch, -0.34, 1.8, dt);
  }
  // Speed bleeds in a climb, builds in a dive — energy is a budget.
  const gravityAlongPath = -Math.sin(plane.pitch) * FLIGHT.gravity;

  // --- bank & turn -----------------------------------------------------------
  if (input.roll !== 0) {
    plane.bank = clamp(
      plane.bank + input.roll * FLIGHT.bankRate * dt,
      -FLIGHT.bankLimit, FLIGHT.bankLimit);
  } else {
    plane.bank = damp(plane.bank, 0, FLIGHT.bankReturn, dt);
  }
  const turnAuthority = clamp(plane.speed / 55, 0.35, 1.25);
  plane.heading = wrapAngle(
    plane.heading + Math.sin(plane.bank) * FLIGHT.turnRate * turnAuthority * dt);

  // --- speed -----------------------------------------------------------------
  const engine = effectiveThrottle * FLIGHT.engineAccel;
  const drag = FLIGHT.dragQuad * plane.speed * plane.speed *
    (input.brake ? 2.6 : 1);
  const brake = input.brake ? FLIGHT.airBrakeDrag * clamp(plane.speed / 60, 0, 1) : 0;
  const turnDrag = Math.abs(Math.sin(plane.bank)) * 3.2;
  plane.speed = clamp(
    plane.speed + (engine - drag - brake - turnDrag + gravityAlongPath) * dt,
    0, FLIGHT.maxSpeed);

  // --- vertical ---------------------------------------------------------------
  // Lift comes from speed and pitch; slow flight sinks, a stall drops.
  const liftFactor = clamp((plane.speed - FLIGHT.minSpeed) /
    (FLIGHT.stallSpeed + 18 - FLIGHT.minSpeed), 0, 1);
  let targetVs = Math.sin(plane.pitch) * plane.speed * FLIGHT.liftPerSpeed * 3.4;
  targetVs *= liftFactor;
  targetVs -= (1 - liftFactor) * FLIGHT.sinkWhenSlow;
  if (input.brake && plane.speed > FLIGHT.stallSpeed) targetVs += 1.6; // flap float
  targetVs += wind.vertical;
  plane.verticalSpeed = damp(plane.verticalSpeed, targetVs, 2.6, dt);
  plane.altitude += plane.verticalSpeed * dt;
  plane.altitude = Math.min(plane.altitude, FLIGHT.ceiling);

  // --- horizontal motion, wind drift included ----------------------------------
  const fwdX = Math.sin(plane.heading);
  const fwdZ = Math.cos(plane.heading);
  const rightX = Math.cos(plane.heading);
  const rightZ = -Math.sin(plane.heading);
  const groundSpeed = Math.max(0, plane.speed - wind.head);
  plane.x += (fwdX * groundSpeed + rightX * wind.cross) * dt;
  plane.z += (fwdZ * groundSpeed + rightZ * wind.cross) * dt;
  // Soft world bounds: the relay is a channel, not an ocean crossing.
  plane.x = clamp(plane.x, -1900, 1900);
  plane.z = clamp(plane.z, -900, 9200);

  plane.propAngle += dt * (6 + effectiveThrottle * 46);

  // --- ground contact -------------------------------------------------------------
  const ground = terrainHeightAt(world, plane.x, plane.z);
  plane.lastGroundHeight = ground;
  const overRunway = onRunway(world, plane.x, plane.z, 4);
  const floor = overRunway ? world.runway.altitude : ground;

  if (plane.altitude <= floor + 1.2 && plane.verticalSpeed <= 2) {
    plane.altitude = floor + 1.2;
    const sink = -plane.verticalSpeed;
    if (overRunway && env.landingArmed) {
      // The mission layer grades the touchdown; physics only reports it.
      events.push('touchdown');
      plane.onGround = true;
      plane.verticalSpeed = 0;
    } else if (ground <= 0.5 && !overRunway) {
      // Water: a gentle skim at low speed is survivable, anything else is not.
      if (plane.speed > DAMAGE.seaSplashSpeed || sink > 6) {
        crash(plane, events, 'Ditched in the strait at speed');
      } else {
        plane.hull -= 22;
        plane.speed *= 0.55;
        plane.altitude = floor + 4;
        plane.verticalSpeed = 3;
        plane.shake = Math.max(plane.shake, 0.7);
        events.push('splash-skim');
        if (plane.hull <= 0) crash(plane, events, 'Hull gave out in the swell');
      }
    } else if (!overRunway) {
      if (sink > DAMAGE.crashSink || plane.speed > 62) {
        crash(plane, events, 'Flew into the island slope');
      } else {
        plane.hull -= DAMAGE.groundScrape + sink * 1.5;
        plane.speed *= 0.6;
        plane.altitude = floor + 5;
        plane.verticalSpeed = 3.5;
        plane.shake = Math.max(plane.shake, 0.8);
        events.push('ground-scrape');
        if (plane.hull <= 0) crash(plane, events, 'Airframe broke up on the hillside');
      }
    } else {
      // On the strip but the landing leg is not armed (e.g. buzzing home
      // early): treat as a bounce so the relay cannot end by accident.
      plane.altitude = floor + 6;
      plane.verticalSpeed = 4;
      events.push('runway-bounce');
    }
  } else if (plane.altitude > floor + 6) {
    plane.onGround = false;
  }

  if (plane.fuel <= 0 && plane.altitude <= floor + 2 && !plane.crashed) {
    crash(plane, events, 'Out of fuel over the archipelago');
  }
  return events;
}

function crash(plane, events, reason) {
  plane.crashed = true;
  plane.crashReason = reason;
  plane.shake = 1.4;
  events.push('crash');
}

export function applyDamage(plane, amount, reason) {
  plane.hull = Math.max(0, plane.hull - amount);
  plane.shake = Math.max(plane.shake, 0.65);
  if (plane.hull <= 0 && !plane.crashed) {
    plane.crashed = true;
    plane.crashReason = reason || 'Airframe damage became critical';
    return 'crash';
  }
  return 'damaged';
}

// How the touchdown felt, from sink rate, speed, alignment and centreline.
// Returns { score, grade, notes[] } — missions.js adds combo and bonuses.
export function gradeTouchdown(plane, world) {
  const rw = world.runway;
  const sink = Math.max(0, plane.touchdownSink ?? 0);
  const centreOffset = Math.abs(plane.x - rw.x);
  const headingError = Math.abs(wrapAngle(plane.heading - rw.heading));
  const notes = [];
  let score = 2400;
  score -= sink * 190;
  if (sink < 1.6) notes.push('Feather sink');
  else if (sink > 5) notes.push('Heavy arrival');
  score -= Math.max(0, plane.speed - 34) * 26;
  if (plane.speed <= 34) notes.push('Perfect approach speed');
  else if (plane.speed > 52) notes.push('Hot and fast');
  score -= centreOffset * 22;
  if (centreOffset < 4) notes.push('On the centreline');
  else if (centreOffset > 14) notes.push('Off to the edge');
  score -= headingError * 1600;
  if (headingError < 0.05) notes.push('Straight down the strip');
  else if (headingError > 0.22) notes.push('Crabbed sideways');
  const frac = (plane.z - (rw.z - rw.length / 2)) / rw.length;
  if (frac < 0.12) { score -= 500; notes.push('Short of the numbers'); }
  else if (frac > 0.62) { score -= 450; notes.push('Long — runway behind you'); }
  else notes.push('In the touchdown zone');
  score = Math.max(0, Math.round(score));
  return { score, sink, centreOffset, headingError, notes };
}

// Predicted cargo landing spot if dropped now: simple ballistic arc with
// drag, used for the aiming reticle so Leg 3 is skill, not guesswork.
export function predictCargoLanding(plane) {
  let x = plane.x;
  let z = plane.z;
  let alt = plane.altitude;
  let vx = Math.sin(plane.heading) * plane.speed;
  let vz = Math.cos(plane.heading) * plane.speed;
  let vy = plane.verticalSpeed;
  const dt = 1 / 30;
  let chuteOpen = false;
  for (let i = 0; i < 30 * 30 && alt > 0; i++) {
    vy -= FLIGHT.gravity * dt;
    if (vy < -17) chuteOpen = true;
    if (chuteOpen) vy = Math.max(vy, -7.5);
    vx *= 1 - 0.22 * dt;
    vz *= 1 - 0.22 * dt;
    x += vx * dt;
    z += vz * dt;
    alt += vy * dt;
  }
  return { x, z };
}

export function knots(speedMs) {
  return speedMs * 1.944;
}

export function feet(metres) {
  return metres * 3.281;
}
