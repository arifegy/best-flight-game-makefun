// world.js — the archipelago itself: seeded generation of islands, towns,
// ships, golden rings, fuel pickups and the home runway, plus the terrain
// queries physics and rendering share. Everything is deterministic per seed
// so screenshot staging (?seed=7) renders the same relay every time.

import { LEGS, clamp, lerp } from './config.js';

// Mulberry32: tiny, fast, good enough for scattering islands.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rngRange(rng, lo, hi) {
  return lo + rng() * (hi - lo);
}

export function rngPick(rng, list) {
  return list[Math.floor(rng() * list.length) % list.length];
}

const ISLAND_NAMES = [
  'Kala', 'Sinta', 'Rimba', 'Tala', 'Mira', 'Ondine', 'Pilar', 'Seroja',
  'Banyu', 'Lintang', 'Cakra', 'Nusa', 'Arunika', 'Samudra', 'Kirana',
];

// One island: a flattened cone with a sandy rim, optional town lights and
// palms. `peak` is its summit height in metres; the route weaves between
// these, so peaks stay below typical cruise altitude except a few sentinels.
function makeIsland(rng, x, z, radius, peak, opts = {}) {
  const town = opts.town ?? rng() < 0.45;
  const houses = [];
  if (town) {
    const n = 6 + Math.floor(rng() * 14);
    for (let i = 0; i < n; i++) {
      const ang = rng() * Math.PI * 2;
      const rr = radius * rngRange(rng, 0.15, 0.62);
      houses.push({
        dx: Math.cos(ang) * rr,
        dz: Math.sin(ang) * rr,
        warm: rng(),
        size: rngRange(rng, 5, 11),
      });
    }
  }
  const palms = [];
  const palmCount = Math.floor(radius / 26);
  for (let i = 0; i < palmCount; i++) {
    const ang = rng() * Math.PI * 2;
    const rr = radius * rngRange(rng, 0.55, 0.9);
    palms.push({ dx: Math.cos(ang) * rr, dz: Math.sin(ang) * rr, lean: rngRange(rng, -0.4, 0.4) });
  }
  return {
    x, z, radius, peak,
    name: opts.name || rngPick(rng, ISLAND_NAMES),
    hueShift: rngRange(rng, -14, 14),
    town, houses, palms,
    lighthouse: Boolean(opts.lighthouse),
    seedPhase: rng() * Math.PI * 2,
  };
}

// Height of the ground at a world point: sea is 0, islands rise as smooth
// cones with a flattened top so a forced landing is at least conceivable.
export function terrainHeightAt(world, x, z) {
  let best = 0;
  for (const isle of world.islands) {
    const dx = x - isle.x;
    const dz = z - isle.z;
    const d2 = dx * dx + dz * dz;
    const r = isle.radius;
    if (d2 > r * r) continue;
    const t = 1 - Math.sqrt(d2) / r;          // 1 at centre, 0 at shore
    const shaped = Math.pow(t, 1.35);
    const h = isle.peak * shaped;
    if (h > best) best = h;
  }
  // The runway island is graded flat near the strip.
  const rw = world.runway;
  if (rw) {
    const dx = Math.abs(x - rw.x);
    const dz = Math.abs(z - rw.z);
    if (dx < rw.width * 1.6 && dz < rw.length * 0.72) {
      best = Math.min(best, rw.altitude);
    }
  }
  return best;
}

export function islandAt(world, x, z) {
  let found = null;
  let bestT = 0;
  for (const isle of world.islands) {
    const dx = x - isle.x;
    const dz = z - isle.z;
    const d = Math.hypot(dx, dz);
    if (d < isle.radius) {
      const t = 1 - d / isle.radius;
      if (t > bestT) { bestT = t; found = isle; }
    }
  }
  return found;
}

// A golden objective ring floating over the strait. `facing` is the heading
// the courier should be on while threading it (the route runs north).
function makeRing(x, z, altitude, radius, legIndex, label) {
  return {
    kind: 'ring', x, z, altitude, radius, legIndex, label,
    facing: 0, done: false, missed: false, pulse: Math.random() * 6,
  };
}

function makeFuelRing(x, z, altitude) {
  return {
    kind: 'fuel', x, z, altitude, radius: 15, legIndex: -1,
    label: 'FUEL', facing: 0, done: false, missed: false, pulse: 0,
  };
}

// Build the whole relay route. The course runs north (+z) for roughly
// 7.5 km: rings weave left/right and climb/dive so the pilot must work
// throttle and bank together, never just hold one key.
export function generateWorld(seed, difficulty) {
  const rng = makeRng(seed * 2654435761);
  const ringR = 21 * difficulty.ringScale;
  const world = {
    seed,
    islands: [],
    objectives: [],     // ordered mission targets across all five legs
    fuelRings: [],
    ships: [],
    clouds: [],
    mountains: [],      // far silhouettes, drawn as parallax layers
    runway: null,
    cargoBarge: null,
    start: { x: 0, z: -260, altitude: 118, heading: 0 },
    routeLength: 0,
  };

  // --- decorative archipelago -------------------------------------------
  // Two flanking chains plus scattered islets; a clear-ish channel is kept
  // near x=0 where the route flies, with a few sentinel peaks to dodge.
  for (let z = -700; z < 8600; z += rngRange(rng, 340, 560)) {
    const side = rng() < 0.5 ? -1 : 1;
    world.islands.push(makeIsland(
      rng,
      side * rngRange(rng, 420, 1150),
      z + rngRange(rng, -120, 120),
      rngRange(rng, 190, 420),
      rngRange(rng, 34, 96),
    ));
    if (rng() < 0.55) {
      world.islands.push(makeIsland(
        rng,
        -side * rngRange(rng, 520, 1300),
        z + rngRange(rng, -200, 200),
        rngRange(rng, 150, 340),
        rngRange(rng, 26, 78),
      ));
    }
    if (rng() < 0.3) {
      // Small islet near the channel: a near-miss opportunity, not a wall.
      world.islands.push(makeIsland(
        rng,
        rngRange(rng, -330, 330),
        z + rngRange(rng, -80, 80),
        rngRange(rng, 70, 130),
        rngRange(rng, 12, 30),
        { town: false },
      ));
    }
  }
  // A hero island under the first ring so the cover shot has terrain,
  // a town and a shoreline directly below the action.
  world.islands.push(makeIsland(rng, -190, 520, 330, 58, { town: true, name: 'Seroja' }));
  world.islands.push(makeIsland(rng, 330, 980, 260, 44, { town: true, name: 'Lintang' }));

  // --- Leg 1: Ring Run ----------------------------------------------------
  const leg1 = [
    { x: 0, z: 420, alt: 118 },
    { x: -120, z: 900, alt: 138 },
    { x: 110, z: 1380, alt: 96 },
    { x: 190, z: 1860, alt: 150 },
    { x: -40, z: 2340, alt: 122 },
  ];
  leg1.forEach((p, i) => {
    world.objectives.push(makeRing(p.x, p.z, p.alt, ringR, 0, `RING ${i + 1}/5`));
  });

  // --- Leg 2: Low Pass ----------------------------------------------------
  // A mail ship steaming north and a lighthouse isle; both gates sit low,
  // so the pilot trades altitude for speed and feels the sea rush.
  const ship = { x: 60, z: 3050, heading: 0.12, speed: 6, length: 150, name: 'SS ARUNIKA' };
  world.ships.push(ship);
  world.ships.push({ x: -520, z: 4300, heading: -0.4, speed: 4, length: 110, name: 'KM BANYU' });
  world.ships.push({ x: 640, z: 6100, heading: 0.3, speed: 5, length: 130, name: 'SS KIRANA' });
  const lighthouseIsle = makeIsland(rng, -150, 3650, 210, 40, { town: true, lighthouse: true, name: 'Pilar' });
  world.islands.push(lighthouseIsle);
  world.objectives.push({
    kind: 'lowpass', x: ship.x, z: ship.z, altitude: 34, radius: 85,
    legIndex: 1, label: 'LOW PASS · MAIL SHIP', maxAltitude: 58, minSpeed: 40,
    shipLinked: true,
    done: false, missed: false, pulse: 0,
  });
  world.objectives.push({
    kind: 'lowpass', x: lighthouseIsle.x + 40, z: lighthouseIsle.z, altitude: 52, radius: 95,
    legIndex: 1, label: 'LOW PASS · LIGHTHOUSE', maxAltitude: 78, minSpeed: 38,
    done: false, missed: false, pulse: 0,
  });

  // --- Leg 3: Cargo Drop --------------------------------------------------
  const barge = { x: 40, z: 4650, radius: 78, name: 'RELAY BARGE' };
  world.cargoBarge = barge;
  world.islands.push(makeIsland(rng, -420, 4700, 300, 66, { town: true, name: 'Nusa' }));
  world.islands.push(makeIsland(rng, 480, 4550, 240, 48, { town: false, name: 'Tala' }));
  world.objectives.push({
    kind: 'cargo', x: barge.x, z: barge.z, altitude: 0, radius: barge.radius,
    legIndex: 2, label: 'CARGO DROP ZONE', done: false, missed: false, pulse: 0,
  });

  // --- Leg 4: Storm Slalom -------------------------------------------------
  const leg4 = [
    { x: -150, z: 5400, alt: 132 },
    { x: 150, z: 5850, alt: 104 },
    { x: -170, z: 6300, alt: 156 },
    { x: 60, z: 6750, alt: 118 },
  ];
  leg4.forEach((p, i) => {
    world.objectives.push(makeRing(p.x, p.z, p.alt, ringR * 0.92, 3, `STORM RING ${i + 1}/4`));
  });

  // --- Leg 5: Final Landing -------------------------------------------------
  const runway = {
    x: 0, z: 7750, heading: 0, length: 620, width: 46,
    altitude: 14, numbers: '27', name: 'HOME FIELD · SEROJA',
  };
  world.runway = runway;
  world.islands.push(makeIsland(rng, 0, 7750, 520, 30, { town: true, name: 'Seroja Home' }));
  world.islands.push(makeIsland(rng, -620, 7450, 300, 72, { town: true, name: 'Cakra' }));
  world.islands.push(makeIsland(rng, 660, 8050, 340, 58, { town: false, name: 'Mira' }));
  world.objectives.push({
    kind: 'landing', x: runway.x, z: runway.z - runway.length * 0.32,
    altitude: runway.altitude, radius: 60, legIndex: 4,
    label: 'FINAL LANDING', done: false, missed: false, pulse: 0,
  });
  world.routeLength = runway.z + runway.length / 2;

  // --- fuel / repair pickups between legs ----------------------------------
  world.fuelRings.push(makeFuelRing(-60, 2620, 126));
  world.fuelRings.push(makeFuelRing(120, 4150, 110));
  world.fuelRings.push(makeFuelRing(-40, 5080, 140));
  world.fuelRings.push(makeFuelRing(90, 7050, 124));

  // --- clouds: three parallax bands -----------------------------------------
  for (let i = 0; i < 90; i++) {
    world.clouds.push({
      x: rngRange(rng, -2400, 2400),
      z: rngRange(rng, -900, 9000),
      altitude: rngRange(rng, 210, 380),
      scale: rngRange(rng, 90, 320),
      puff: 3 + Math.floor(rng() * 4),
      phase: rng() * Math.PI * 2,
      tint: rng(),
    });
  }

  // --- far mountain silhouettes (drawn relative to heading, endless) -------
  for (let layer = 0; layer < 3; layer++) {
    const peaks = [];
    let x = -1.4;
    while (x < 1.4) {
      const w = rngRange(rng, 0.12, 0.3);
      peaks.push({ x, w, h: rngRange(rng, 0.35, 1) });
      x += w * rngRange(rng, 0.55, 0.9);
    }
    world.mountains.push({ layer, peaks, drift: rngRange(rng, 0.01, 0.03) });
  }

  // Sanity: every leg in config must have its objectives present.
  for (let i = 0; i < LEGS.length; i++) {
    const n = world.objectives.filter((o) => o.legIndex === i).length;
    if (n !== LEGS[i].count) {
      throw new Error(`world generation: leg ${i} has ${n} objectives, expected ${LEGS[i].count}`);
    }
  }
  return world;
}

// Where is the plane relative to an objective? Used by the HUD guidance
// arrow, the minimap and the mission checker alike.
export function bearingTo(fromX, fromZ, toX, toZ) {
  return Math.atan2(toX - fromX, toZ - fromZ); // 0 = north, matches heading
}

export function distanceTo(fromX, fromZ, toX, toZ) {
  return Math.hypot(toX - fromX, toZ - fromZ);
}

// Is a point inside the runway rectangle (with a little forgiveness)?
export function onRunway(world, x, z, margin = 0) {
  const rw = world.runway;
  if (!rw) return false;
  return Math.abs(x - rw.x) <= rw.width / 2 + margin &&
    Math.abs(z - rw.z) <= rw.length / 2 + margin;
}

// Fraction along the runway from threshold (0) to far end (1).
export function runwayFraction(world, z) {
  const rw = world.runway;
  return clamp((z - (rw.z - rw.length / 2)) / rw.length, 0, 1);
}

// Glidepath ideal altitude on final approach: 3.5 degrees to the numbers.
export function glidepathAltitude(world, z) {
  const rw = world.runway;
  const distToThreshold = Math.max(0, (rw.z - rw.length * 0.32) - z);
  return rw.altitude + distToThreshold * Math.tan(0.061);
}

export function describeObjective(obj) {
  if (!obj) return 'RELAY COMPLETE';
  return obj.label;
}

export function legObjectives(world, legIndex) {
  return world.objectives.filter((o) => o.legIndex === legIndex);
}

// Interpolate a point along the ideal route — used for the dotted guide
// line on the minimap so new pilots can see the relay's shape.
export function routeGuidePoints(world) {
  const pts = [{ x: world.start.x, z: world.start.z }];
  for (const o of world.objectives) pts.push({ x: o.x, z: o.z });
  return pts;
}

export function lerpPoint(a, b, t) {
  return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t) };
}
