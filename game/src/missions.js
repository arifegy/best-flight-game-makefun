// missions.js — the relay itself: five legs, objective checking, scoring,
// combo multiplier, cargo ballistics and the final grade. Rendering reads
// this state; physics feeds it positions; neither owns the rules.

import { LEGS, SCORE, clamp } from './config.js';
import { distanceTo } from './world.js';
import { gradeTouchdown } from './physics.js';

export function createMissionState(world, difficulty) {
  return {
    legIndex: 0,
    objectiveIndex: 0,          // index into world.objectives
    score: 0,
    combo: 1,
    comboChain: 0,
    bestCombo: 1,
    legTimer: 0,
    legPar: LEGS[0].parSeconds,
    totalTime: 0,
    ringsHit: 0,
    ringsTotal: world.objectives.filter((o) => o.kind === 'ring').length,
    centreHits: 0,
    nearMisses: 0,
    cargoDropped: false,
    cargoResult: null,
    landingResult: null,
    finished: false,
    banner: null,               // { title, sub, until }
    popups: [],                 // floating score text { text, x, z, alt, born, colour }
    legScores: LEGS.map(() => 0),
    difficulty,
    nearMissCooldown: 0,
  };
}

export function currentObjective(world, mission) {
  return world.objectives[mission.objectiveIndex] || null;
}

export function currentLeg(mission) {
  return LEGS[mission.legIndex] || LEGS[LEGS.length - 1];
}

export function inStormLeg(mission) {
  return Boolean(currentLeg(mission).storm);
}

export function showBanner(mission, title, sub, now, seconds = 3.4) {
  mission.banner = { title, sub, born: now, until: now + seconds };
}

function addScore(mission, base, label, plane, now, colour = '#ffd97a') {
  const scaled = Math.round(base * mission.combo * mission.difficulty.scoreScale);
  mission.score += scaled;
  mission.legScores[mission.legIndex] += scaled;
  mission.popups.push({
    text: `${label} +${scaled.toLocaleString('en-US')}`,
    x: plane.x, z: plane.z + 30, alt: plane.altitude + 8,
    born: now, colour,
  });
  return scaled;
}

function bumpCombo(mission) {
  mission.comboChain += 1;
  mission.combo = clamp(1 + mission.comboChain * SCORE.comboStep, 1, SCORE.comboMax);
  mission.bestCombo = Math.max(mission.bestCombo, mission.combo);
}

export function breakCombo(mission, reason) {
  if (mission.comboChain > 0) {
    mission.comboChain = 0;
    mission.combo = 1;
    return reason || 'Combo lost';
  }
  return null;
}

// Advance to the next objective, rolling into the next leg (with its time
// bonus and banner) or finishing the relay.
function advanceObjective(world, mission, plane, now, events) {
  const finishedLeg = mission.legIndex;
  mission.objectiveIndex += 1;
  const next = currentObjective(world, mission);
  if (!next) {
    mission.finished = true;
    events.push('relay-complete');
    return;
  }
  if (next.legIndex !== finishedLeg) {
    const leg = LEGS[finishedLeg];
    const timeLeft = Math.max(0, leg.parSeconds - mission.legTimer);
    const bonus = SCORE.legClear + Math.round(timeLeft) * SCORE.timeBonusPerSecond;
    addScore(mission, bonus, `${leg.name} CLEAR`, plane, now, '#69f0ae');
    mission.legIndex = next.legIndex;
    mission.legTimer = 0;
    mission.legPar = LEGS[next.legIndex].parSeconds;
    showBanner(mission, LEGS[next.legIndex].name, LEGS[next.legIndex].brief, now, 4);
    events.push('leg-clear');
  }
}

// Did the plane just thread a ring? We test the segment flown this frame
// against the ring plane (z = ring.z, facing north) so a fast pass can
// never tunnel through undetected, and score by distance from centre.
function checkRingCrossing(obj, prev, plane) {
  const crossed = (prev.z - obj.z) * (plane.z - obj.z) <= 0 && prev.z !== plane.z;
  if (!crossed) return null;
  const t = (obj.z - prev.z) / (plane.z - prev.z);
  const xAt = prev.x + (plane.x - prev.x) * t;
  const altAt = prev.altitude + (plane.altitude - prev.altitude) * t;
  const radial = Math.hypot(xAt - obj.x, altAt - obj.altitude);
  return { radial, xAt, altAt };
}

// Main per-frame mission update. `prev` is the plane state before physics
// moved it this frame. Returns event strings for audio/effects.
export function updateMissions(world, mission, plane, prev, dt, now) {
  const events = [];
  if (mission.finished || plane.crashed) return events;
  mission.legTimer += dt;
  mission.totalTime += dt;
  mission.nearMissCooldown = Math.max(0, mission.nearMissCooldown - dt);
  mission.popups = mission.popups.filter((p) => now - p.born < 2.4);

  const obj = currentObjective(world, mission);
  if (!obj) return events;

  if (obj.kind === 'ring') {
    const hit = checkRingCrossing(obj, prev, plane);
    if (hit) {
      if (hit.radial <= obj.radius) {
        const centreFrac = 1 - hit.radial / obj.radius;
        const centreBonus = Math.round(SCORE.ringCentreBonus * centreFrac * centreFrac);
        obj.done = true;
        mission.ringsHit += 1;
        if (centreFrac > 0.72) mission.centreHits += 1;
        addScore(mission, SCORE.ringBase + centreBonus,
          centreFrac > 0.72 ? 'DEAD CENTRE' : 'RING', plane, now,
          centreFrac > 0.72 ? '#fff3b0' : '#ffd97a');
        bumpCombo(mission);
        events.push(centreFrac > 0.72 ? 'ring-centre' : 'ring');
        advanceObjective(world, mission, plane, now, events);
      } else if (hit.radial <= obj.radius + 7) {
        // Clipped the rim: sparks, damage, combo gone — but the ring stays
        // live behind you; turning back for it is a real decision.
        events.push('ring-clip');
        breakCombo(mission, 'Clipped the ring');
      }
    }
    // Sailed past it wide (checked every frame, not only on the crossing
    // frame, so a fast wide pass can never leave the relay stuck).
    if (!obj.done && plane.z > obj.z + 260 && prev.z <= obj.z + 260) {
      obj.missed = true;
      breakCombo(mission, 'Ring missed');
      mission.popups.push({
        text: 'RING MISSED', x: plane.x, z: plane.z + 30,
        alt: plane.altitude + 8, born: now, colour: '#ff8a7a',
      });
      events.push('ring-missed');
      advanceObjective(world, mission, plane, now, events);
    }
  } else if (obj.kind === 'lowpass') {
    const dist = distanceTo(plane.x, plane.z, obj.x, obj.z);
    const lowEnough = plane.altitude <= obj.maxAltitude;
    const fastEnough = plane.speed >= obj.minSpeed;
    if (dist < obj.radius && lowEnough && fastEnough) {
      obj.done = true;
      const skimBonus = Math.round(clamp((obj.maxAltitude - plane.altitude) * 9, 0, 320));
      addScore(mission, SCORE.lowPass + skimBonus, 'LOW PASS', plane, now, '#8be9ff');
      bumpCombo(mission);
      events.push('lowpass');
      advanceObjective(world, mission, plane, now, events);
    } else if (plane.z > obj.z + 260 && !obj.warned) {
      obj.warned = true;
      mission.popups.push({
        text: lowEnough ? 'TOO SLOW — THROTTLE UP' : 'TOO HIGH — DIVE BACK',
        x: plane.x, z: plane.z + 30, alt: plane.altitude + 8,
        born: now, colour: '#ffb347',
      });
      events.push('lowpass-warn');
    }
    // Generous mercy: if the pilot is far past and turns back, the gate
    // is still there. Only a huge overshoot forfeits it.
    if (plane.z > obj.z + 1500) {
      obj.missed = true;
      breakCombo(mission);
      events.push('ring-missed');
      advanceObjective(world, mission, plane, now, events);
    }
  } else if (obj.kind === 'cargo') {
    // Completion is driven by the falling crate in main.js calling
    // resolveCargoDrop(); here we only guard against flying away forever.
    if (plane.z > obj.z + 1700 && !mission.cargoDropped) {
      obj.missed = true;
      breakCombo(mission);
      events.push('ring-missed');
      advanceObjective(world, mission, plane, now, events);
    }
  } else if (obj.kind === 'landing') {
    // Touchdown is reported by physics via main.js -> resolveLanding().
  }

  // Fuel pickups work in any leg.
  for (const ring of world.fuelRings) {
    if (ring.done) continue;
    const hit = checkRingCrossing(ring, prev, plane);
    if (hit && hit.radial <= ring.radius + 4) {
      ring.done = true;
      plane.fuel = Math.min(165, plane.fuel + 38);
      plane.hull = Math.min(100, plane.hull + 14);
      addScore(mission, SCORE.fuelPickup, 'FUEL + REPAIR', plane, now, '#37c8ff');
      events.push('fuel');
    }
  }

  // Near-miss thrill: skimming terrain or a ship mast at speed.
  if (mission.nearMissCooldown <= 0 && plane.speed > 44) {
    const clearance = plane.altitude - plane.lastGroundHeight;
    if (clearance > 3 && clearance < 13 && plane.lastGroundHeight > 8) {
      mission.nearMisses += 1;
      mission.nearMissCooldown = 4;
      addScore(mission, SCORE.nearMiss, 'NEAR MISS', plane, now, '#ff9de2');
      events.push('near-miss');
    }
  }
  return events;
}

// The crate has landed (or splashed). Grade by distance to barge centre.
export function resolveCargoDrop(world, mission, plane, landing, now) {
  const obj = currentObjective(world, mission);
  const events = [];
  if (!obj || obj.kind !== 'cargo') return events;
  const dist = distanceTo(landing.x, landing.z, obj.x, obj.z);
  mission.cargoResult = { dist, x: landing.x, z: landing.z };
  if (dist <= obj.radius * 0.42) {
    obj.done = true;
    addScore(mission, SCORE.cargoBullseye, 'CARGO BULLSEYE', plane, now, '#fff3b0');
    bumpCombo(mission);
    events.push('cargo-bullseye');
  } else if (dist <= obj.radius) {
    obj.done = true;
    addScore(mission, SCORE.cargoNear, 'CARGO DELIVERED', plane, now, '#ffd97a');
    bumpCombo(mission);
    events.push('cargo-hit');
  } else {
    obj.missed = true;
    breakCombo(mission);
    mission.popups.push({
      text: `CARGO LOST · ${Math.round(dist)}m OFF`, x: plane.x, z: plane.z + 30,
      alt: plane.altitude + 8, born: now, colour: '#ff8a7a',
    });
    events.push('cargo-miss');
  }
  const ev = [];
  advanceObjective(world, mission, plane, now, ev);
  return events.concat(ev);
}

// Wheels on the home strip: grade it, add the score, finish the relay.
export function resolveLanding(world, mission, plane, now) {
  const obj = currentObjective(world, mission);
  const events = [];
  if (!obj || obj.kind !== 'landing') return events;
  const graded = gradeTouchdown(plane, world);
  const gradeRow = SCORE.landingGrades.find((g) => graded.score >= g.min) ||
    SCORE.landingGrades[SCORE.landingGrades.length - 1];
  mission.landingResult = { ...graded, grade: gradeRow.grade, label: gradeRow.label };
  obj.done = true;
  addScore(mission, graded.score, `LANDING ${gradeRow.grade}`, plane, now, '#69f0ae');
  bumpCombo(mission);
  events.push('landed');
  const ev = [];
  advanceObjective(world, mission, plane, now, ev);
  return events.concat(ev);
}

// End-of-relay summary for the victory / game-over screens.
export function relaySummary(world, mission, plane) {
  const totalPossibleRings = mission.ringsTotal;
  const accuracy = totalPossibleRings
    ? Math.round((mission.ringsHit / totalPossibleRings) * 100) : 100;
  let title = 'RELAY COMPLETE';
  if (plane.crashed) title = 'RELAY LOST';
  else if (mission.landingResult && mission.landingResult.grade === 'S') {
    title = 'LEGEND OF THE STRAIT';
  } else if (accuracy === 100) title = 'FLAWLESS COURIER';
  return {
    title,
    score: mission.score,
    time: mission.totalTime,
    rings: `${mission.ringsHit}/${totalPossibleRings}`,
    centreHits: mission.centreHits,
    nearMisses: mission.nearMisses,
    bestCombo: mission.bestCombo,
    cargo: mission.cargoResult
      ? `${Math.round(mission.cargoResult.dist)}m from barge centre` : 'not dropped',
    landing: mission.landingResult
      ? `${mission.landingResult.grade} — ${mission.landingResult.label}` : 'no landing',
    legScores: mission.legScores.slice(),
    fuelLeft: Math.round(plane.fuel),
    hullLeft: Math.round(plane.hull),
  };
}

// Guidance for HUD: bearing error and distance to the current objective,
// plus a plain-language hint that changes with the objective kind.
export function guidance(world, mission, plane) {
  const obj = currentObjective(world, mission);
  if (!obj) return null;
  const dist = distanceTo(plane.x, plane.z, obj.x, obj.z);
  const bearing = Math.atan2(obj.x - plane.x, obj.z - plane.z);
  let hint = obj.label;
  if (obj.kind === 'lowpass') {
    hint = plane.altitude > obj.maxAltitude
      ? `${obj.label} · DIVE BELOW ${obj.maxAltitude}m`
      : `${obj.label} · KEEP SPEED UP`;
  } else if (obj.kind === 'cargo') {
    hint = mission.cargoDropped ? 'CARGO AWAY…' : 'CARGO DROP · X OVER THE BARGE';
  } else if (obj.kind === 'landing') {
    hint = 'FINAL LANDING · GENTLE SINK, CENTRELINE';
  }
  return { obj, dist, bearing, hint };
}
