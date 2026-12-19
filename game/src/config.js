// config.js — every tuning knob for SKYWARD RELAY in one place.
// The renderer, physics and mission code all read from here so a balance
// change never has to hunt through drawing code.

export const VIEW = {
  width: 1280,
  height: 720,
  horizonRatio: 0.46,      // where the sea meets the sky, fraction of height
  focal: 620,              // pseudo-3D projection focal length in pixels
  nearPlane: 6,            // metres; closer than this is behind the camera
  farPlane: 2600,          // metres; beyond this we stop drawing detail
};

export const PALETTE = {
  skyTop: '#24104d',
  skyMid: '#6d2a6e',
  skyLow: '#e85d4f',
  skyGlow: '#ffb347',
  sunCore: '#fff3c4',
  sunEdge: '#ff9a3c',
  seaDeep: '#0d3b5c',
  seaMid: '#14607f',
  seaSparkle: '#ffd9a0',
  islandGreen: '#2e7d4f',
  islandDark: '#1d5c3a',
  sand: '#f2d492',
  rock: '#5b4a6e',
  townLight: '#ffd97a',
  runway: '#33333f',
  runwayEdge: '#ffe9a8',
  ringGold: '#ffc93c',
  ringGoldHot: '#fff3b0',
  ringFuel: '#37c8ff',
  ringDone: '#7dff9a',
  hudInk: '#eafff2',
  hudDim: 'rgba(190,255,220,0.55)',
  hudPanel: 'rgba(8,24,32,0.62)',
  hudLine: 'rgba(140,255,205,0.65)',
  warn: '#ff5347',
  amber: '#ffb347',
  good: '#69f0ae',
};

// Flight model constants. Speeds are metres/second, altitudes metres.
export const FLIGHT = {
  startAltitude: 120,
  startSpeed: 52,
  minSpeed: 14,            // below this the wing stops flying: stall
  stallSpeed: 24,
  maxSpeed: 96,
  cruiseThrottle: 0.55,
  throttleRate: 0.55,      // throttle units per second on Shift/Ctrl
  engineAccel: 26,         // m/s^2 at full throttle before drag
  dragQuad: 0.0028,        // quadratic drag coefficient
  gravity: 9.8,
  pitchRate: 0.85,         // rad/s at full stick
  pitchLimit: 0.62,        // rad, nose up/down clamp
  pitchReturn: 0.55,       // how fast the nose settles back to level
  bankRate: 2.4,           // rad/s roll-in
  bankLimit: 1.05,         // rad, ~60 degrees
  bankReturn: 1.6,         // wings level themselves when stick released
  turnRate: 0.62,          // rad/s heading change at full bank, scaled by speed
  liftPerSpeed: 0.16,      // vertical speed from pitch angle * speed
  sinkWhenSlow: 7.5,       // m/s sink at stall, easing out with speed
  airBrakeDrag: 16,        // extra decel while Space (flaps/brake) held
  fuelBurnCruise: 0.3,     // fuel units per second at idle-ish throttle
  fuelBurnBoost: 0.92,     // full boost roughly triples the burn
  seaLevel: 0,
  ceiling: 420,
};

export const DAMAGE = {
  seaSplashSpeed: 30,      // hitting water faster than this is a crash
  hardLandingSink: 9,      // m/s descent that bends the gear
  crashSink: 16,
  ringPostHit: 18,         // hull points for clipping a ring rim
  groundScrape: 10,
  hullMax: 100,
};

export const SCORE = {
  ringBase: 300,
  ringCentreBonus: 350,    // threading the middle pays double-ish
  nearMiss: 90,            // skimming an island peak / ship mast closely
  lowPass: 500,
  cargoBullseye: 900,
  cargoNear: 400,
  fuelPickup: 120,
  legClear: 600,
  timeBonusPerSecond: 12,
  comboStep: 0.25,         // each clean objective adds +25% multiplier
  comboMax: 3,
  landingGrades: [
    { grade: 'S', min: 2400, label: 'Silk — the tower applauds' },
    { grade: 'A', min: 1700, label: 'Smooth courier landing' },
    { grade: 'B', min: 1100, label: 'Firm, but the cargo survived' },
    { grade: 'C', min: 500, label: 'You walked away from it' },
    { grade: 'D', min: 0, label: 'The runway has seen worse. Barely.' },
  ],
};

// Three difficulties. They change weather, ring size, fuel and scoring,
// never the controls — a courier should not relearn the aeroplane.
export const DIFFICULTIES = [
  {
    id: 'calm',
    name: 'CALM',
    tagline: 'Glass sea, wide rings, full tank',
    ringScale: 1.25,
    windBase: 1.5,
    windGust: 2,
    stormWind: 6,
    fuel: 150,
    scoreScale: 1,
    rain: 0.35,
  },
  {
    id: 'courier',
    name: 'COURIER',
    tagline: 'The relay as the guild flies it',
    ringScale: 1.0,
    windBase: 3,
    windGust: 4,
    stormWind: 11,
    fuel: 128,
    scoreScale: 1.5,
    rain: 0.7,
  },
  {
    id: 'tempest',
    name: 'TEMPEST',
    tagline: 'Tight rings, hard gusts, thirsty engine',
    ringScale: 0.78,
    windBase: 5,
    windGust: 7,
    stormWind: 17,
    fuel: 108,
    scoreScale: 2.2,
    rain: 1,
  },
];

// The five relay legs, in order. missions.js turns these into objectives;
// world.js places them along the archipelago route.
export const LEGS = [
  {
    id: 'ring-run',
    name: 'LEG 1 · RING RUN',
    brief: 'Thread 5 golden rings over the sunset strait',
    kind: 'rings',
    count: 5,
    parSeconds: 75,
  },
  {
    id: 'low-pass',
    name: 'LEG 2 · LOW PASS',
    brief: 'Skim the mail ship and the lighthouse isle, low and fast',
    kind: 'lowpass',
    count: 2,
    parSeconds: 55,
  },
  {
    id: 'cargo-drop',
    name: 'LEG 3 · CARGO DROP',
    brief: 'Line up on the glowing barge and drop with X',
    kind: 'cargo',
    count: 1,
    parSeconds: 60,
  },
  {
    id: 'storm-slalom',
    name: 'LEG 4 · STORM SLALOM',
    brief: 'Four rings inside the squall — mind the gusts',
    kind: 'rings',
    count: 4,
    parSeconds: 70,
    storm: true,
  },
  {
    id: 'final-landing',
    name: 'LEG 5 · FINAL LANDING',
    brief: 'Bring her home: gentle sink, lined up, wheels on the numbers',
    kind: 'landing',
    count: 1,
    parSeconds: 80,
  },
];

export const CONTROLS_HELP = [
  ['↑ / ↓  or  W / S', 'Climb / dive (pitch)'],
  ['← / →  or  A / D', 'Bank and turn'],
  ['SHIFT / CTRL', 'Throttle up / down'],
  ['SPACE', 'Air brake + flaps (slow, floaty)'],
  ['X', 'Drop cargo (Leg 3)'],
  ['MOUSE', 'Steer toward pointer (hold)'],
  ['P', 'Pause'],
  ['M', 'Mute'],
  ['R', 'Restart relay'],
  ['ENTER', 'Start / confirm'],
];

// Small numeric helpers shared by every module.
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
export const TAU = Math.PI * 2;

export function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

export function angleLerp(a, b, t) {
  return a + wrapAngle(b - a) * t;
}

// Heading in degrees, 0 = north, clockwise — the way a compass reads.
export function headingDegrees(headingRad) {
  const deg = (headingRad * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function formatScore(n) {
  return Math.round(n).toLocaleString('en-US');
}
