// render-sky.js — the pseudo-3D chase view: sunset sky, parallax
// mountains and clouds, a sparkling sea, islands with lit towns, ships,
// the home runway and the golden rings. All Canvas 2D, all projected
// from the same world coordinates physics uses.

import { VIEW, PALETTE, clamp, lerp, TAU, wrapAngle } from './config.js';
import { currentObjective } from './missions.js';

// Camera sits behind and slightly above the courier. `bank` rolls the
// whole world a little so turns feel like turns, not camera slides.
export function makeCamera(plane, time, shake = 0) {
  const back = 30;
  const shakeX = shake > 0 ? Math.sin(time * 61) * shake * 9 : 0;
  const shakeY = shake > 0 ? Math.cos(time * 53) * shake * 7 : 0;
  return {
    x: plane.x - Math.sin(plane.heading) * back,
    z: plane.z - Math.cos(plane.heading) * back,
    altitude: plane.altitude + 8.5,
    heading: plane.heading,
    pitch: plane.pitch,
    bank: plane.bank,
    time,
    shakeX,
    shakeY,
    horizon: VIEW.height * VIEW.horizonRatio + plane.pitch * 300 + shakeY,
    cx: VIEW.width / 2 + shakeX,
  };
}

// Project a world point to screen space. Returns null behind the camera.
// `scale` is pixels per metre at that depth — the key to all sizing.
export function projectPoint(cam, x, z, altitude) {
  const dx = x - cam.x;
  const dz = z - cam.z;
  const sin = Math.sin(cam.heading);
  const cos = Math.cos(cam.heading);
  const forward = dx * sin + dz * cos;
  if (forward < VIEW.nearPlane) return null;
  const right = dx * cos - dz * sin;
  const scale = VIEW.focal / forward;
  // Landing-shot staging only: stretch the ground plane vertically so
  // the strip/island read as a surface running toward the horizon
  // instead of a flat band (see stageShot in main.js). Default 1.
  const stretch = altitude <= 20 ? (cam.groundStretch || 1) : 1;
  return {
    x: cam.cx + right * scale,
    y: cam.horizon - (altitude - cam.altitude) * scale * stretch,
    scale,
    forward,
    right,
  };
}

function seededNoise(n) {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

// ---------------------------------------------------------------- sky ---
export function drawSky(ctx, cam, stormAmount) {
  const { width: W, height: H } = VIEW;
  const grad = ctx.createLinearGradient(0, 0, 0, cam.horizon + 60);
  if (stormAmount > 0.5) {
    grad.addColorStop(0, '#171233');
    grad.addColorStop(0.45, '#3c2758');
    grad.addColorStop(0.8, '#7a4460');
    grad.addColorStop(1, '#c96a52');
  } else {
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(0.38, PALETTE.skyMid);
    grad.addColorStop(0.72, PALETTE.skyLow);
    grad.addColorStop(1, PALETTE.skyGlow);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, cam.horizon + 2);

  drawStars(ctx, cam, stormAmount);
  drawSun(ctx, cam, stormAmount);
  drawMountainLayer(ctx, cam, 0, 'rgba(58,32,86,0.55)', 0.16, 120);
  drawMountainLayer(ctx, cam, 1, 'rgba(44,24,70,0.75)', 0.3, 86);
  drawMountainLayer(ctx, cam, 2, 'rgba(30,18,54,0.92)', 0.5, 54);
}

function drawStars(ctx, cam, stormAmount) {
  const alpha = clamp(0.85 - stormAmount, 0, 0.85);
  if (alpha <= 0.02) return;
  ctx.save();
  for (let i = 0; i < 110; i++) {
    const nx = seededNoise(i * 3 + 1);
    const ny = seededNoise(i * 3 + 2);
    const x = ((nx * VIEW.width - cam.heading * 140) % VIEW.width + VIEW.width) % VIEW.width;
    const y = ny * cam.horizon * 0.52;
    const tw = 0.55 + 0.45 * Math.sin(cam.time * 2 + i * 1.7);
    ctx.globalAlpha = alpha * tw * (1 - ny * 0.7);
    ctx.fillStyle = '#fff6dd';
    const r = seededNoise(i * 7) > 0.85 ? 1.9 : 1.1;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

// The sun hangs low ahead-left of the route; its screen position swings
// with heading so turning away genuinely turns away from the sunset.
function sunScreenPos(cam) {
  const sunBearing = -0.42; // radians west of north
  const rel = wrapAngle(sunBearing - cam.heading);
  return {
    x: cam.cx + Math.tan(clamp(rel, -1.1, 1.1)) * VIEW.focal,
    y: cam.horizon - 46,
    visible: Math.abs(rel) < 1.25,
  };
}

function drawSun(ctx, cam, stormAmount) {
  const sun = sunScreenPos(cam);
  if (!sun.visible) return;
  const dim = 1 - stormAmount * 0.75;
  ctx.save();
  const glow = ctx.createRadialGradient(sun.x, sun.y, 10, sun.x, sun.y, 340);
  glow.addColorStop(0, `rgba(255,214,140,${0.75 * dim})`);
  glow.addColorStop(0.35, `rgba(255,150,80,${0.34 * dim})`);
  glow.addColorStop(1, 'rgba(255,120,70,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sun.x - 360, sun.y - 360, 720, 720);
  const disc = ctx.createLinearGradient(0, sun.y - 58, 0, sun.y + 58);
  disc.addColorStop(0, PALETTE.sunCore);
  disc.addColorStop(1, PALETTE.sunEdge);
  ctx.globalAlpha = 0.55 + 0.45 * dim;
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(sun.x, sun.y, 56, 0, TAU);
  ctx.fill();
  // Retro horizon bands across the lower disc — pure postcard. Painted
  // in sky colours (not erased) so the canvas stays fully opaque.
  for (let i = 0; i < 4; i++) {
    ctx.globalAlpha = 0.22 + i * 0.13;
    ctx.fillStyle = i < 2 ? '#c9544e' : '#a84a5e';
    ctx.fillRect(sun.x - 60, sun.y + 12 + i * 13, 120, 3 + i * 1.6);
  }
  ctx.restore();
}

function drawMountainLayer(ctx, cam, layer, colour, parallax, baseHeight) {
  const { width: W } = VIEW;
  ctx.save();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(-40, cam.horizon + 2);
  const offset = -cam.heading * 320 * parallax - cam.x * parallax * 0.05;
  const steps = 26;
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * (W + 80) - 40;
    const n = seededNoise(layer * 100 + i * 1.37 + Math.floor(offset / 90));
    const n2 = seededNoise(layer * 57 + i * 2.91);
    const peak = baseHeight * (0.35 + n * 0.85) * (0.7 + n2 * 0.5);
    const sway = Math.sin(i * 1.3 + offset * 0.01) * 14;
    ctx.lineTo(x + sway * parallax, cam.horizon - peak);
    ctx.lineTo(x + (W / steps) * 0.5, cam.horizon - peak * 0.42);
  }
  ctx.lineTo(W + 40, cam.horizon + 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- sea ---
export function drawSea(ctx, cam, stormAmount) {
  const { width: W, height: H } = VIEW;
  const grad = ctx.createLinearGradient(0, cam.horizon, 0, H);
  if (stormAmount > 0.5) {
    grad.addColorStop(0, '#274b63');
    grad.addColorStop(0.25, '#173d57');
    grad.addColorStop(1, '#0a2438');
  } else {
    grad.addColorStop(0, '#c96a52');
    grad.addColorStop(0.12, '#7a4a6e');
    grad.addColorStop(0.4, PALETTE.seaMid);
    grad.addColorStop(1, PALETTE.seaDeep);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, cam.horizon, W, H - cam.horizon);

  drawSunReflection(ctx, cam, stormAmount);
  drawSeaGrid(ctx, cam);
  drawSeaSparkle(ctx, cam, stormAmount);
}

// A shimmering column of light under the sun, broken into dashes that
// widen toward the viewer — the single prettiest trick in the scene.
function drawSunReflection(ctx, cam, stormAmount) {
  const sun = sunScreenPos(cam);
  if (!sun.visible) return;
  const dim = 1 - stormAmount * 0.8;
  ctx.save();
  for (let i = 0; i < 46; i++) {
    const t = i / 46;
    const y = cam.horizon + 4 + Math.pow(t, 1.7) * (VIEW.height - cam.horizon);
    const width = lerp(14, 230, t);
    const wobble = Math.sin(cam.time * 2.2 + i * 1.9) * width * 0.16;
    const dashW = width * (0.35 + seededNoise(i * 13 + Math.floor(cam.time * 3)) * 0.6);
    ctx.globalAlpha = (0.5 - t * 0.32) * dim;
    ctx.fillStyle = i % 3 === 0 ? '#ffe9b0' : '#ffb347';
    ctx.fillRect(sun.x + wobble - dashW / 2, y, dashW, 2 + t * 5);
  }
  ctx.restore();
}

// Perspective grid over the water: latitude lines rushing underneath give
// speed its feel even over open sea with no landmarks.
function drawSeaGrid(ctx, cam) {
  ctx.save();
  ctx.strokeStyle = 'rgba(160,230,255,0.13)';
  ctx.lineWidth = 1;
  const spacing = 120;
  const startZ = Math.floor((cam.z - 200) / spacing) * spacing;
  for (let i = 0; i < 22; i++) {
    const z = startZ + i * spacing;
    const a = projectPoint(cam, cam.x - 2600, z, 0);
    const b = projectPoint(cam, cam.x + 2600, z, 0);
    if (!a || !b) continue;
    ctx.globalAlpha = clamp(a.scale * 0.55, 0.04, 0.5);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  const startX = Math.floor((cam.x - 1600) / spacing) * spacing;
  for (let i = 0; i < 28; i++) {
    const x = startX + i * spacing;
    const a = projectPoint(cam, x, cam.z + 40, 0);
    const b = projectPoint(cam, x, cam.z + 2600, 0);
    if (!a || !b) continue;
    ctx.globalAlpha = 0.16;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSeaSparkle(ctx, cam, stormAmount) {
  ctx.save();
  const cell = 90;
  const baseI = Math.floor(cam.x / cell);
  const baseJ = Math.floor(cam.z / cell);
  for (let i = -9; i <= 9; i++) {
    for (let j = 1; j <= 16; j++) {
      const gx = (baseI + i) * cell + seededNoise((baseI + i) * 31 + (baseJ + j)) * cell;
      const gz = (baseJ + j) * cell + seededNoise((baseJ + j) * 17 + (baseI + i)) * cell;
      const p = projectPoint(cam, gx, gz, 0);
      if (!p || p.x < -20 || p.x > VIEW.width + 20 || p.y > VIEW.height) continue;
      const tw = 0.5 + 0.5 * Math.sin(cam.time * 3 + (baseI + i) * 2.1 + (baseJ + j) * 1.3);
      ctx.globalAlpha = tw * clamp(p.scale, 0.05, 0.75) * (1 - stormAmount * 0.5);
      ctx.fillStyle = PALETTE.seaSparkle;
      const w = clamp(p.scale * 7, 1.5, 16);
      ctx.fillRect(p.x - w / 2, p.y, w, Math.max(1, p.scale * 0.7));
    }
  }
  ctx.restore();
}

// ------------------------------------------------------------- islands ---
// Home-field island for the landing shot: the footprint, field patches
// and road are projected ground polygons (not a screen-space ellipse),
// so the terrain converges toward the horizon and sea shows both sides.
function groundPoly(ctx, cam, pts, altitude, fill) {
  const proj = pts.map(([x, z]) => projectPoint(cam, x, z, altitude));
  if (proj.some((p) => !p)) return;
  ctx.fillStyle = fill;
  ctx.beginPath();
  proj.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.fill();
}

function drawHomeField(ctx, cam, isle, stormAmount) {
  const circle = (r) => Array.from({ length: 40 }, (_, i) => {
    const a = (i / 40) * TAU;
    return [isle.x + Math.cos(a) * r, isle.z + Math.sin(a) * r];
  });
  ctx.save();
  groundPoly(ctx, cam, circle(isle.radius * 1.09), 0.5, 'rgba(120,220,210,0.22)');
  groundPoly(ctx, cam, circle(isle.radius), 1.5, PALETTE.sand);
  groundPoly(ctx, cam, circle(isle.radius * 0.94), 2.5,
    `hsl(${138 + isle.hueShift},42%,${26 - stormAmount * 6}%)`);
  // Patchwork fields either side of the runway corridor (|dx| > 100).
  const fieldCols = ['#2e7d4f', '#3f9e57', '#7fb069', '#c9b458', '#8a6d3b', '#256b45'];
  const cell = 76;
  for (let gx = -304; gx < 304; gx += cell) {
    for (let gz = -304; gz < 304; gz += cell) {
      const cxp = gx + cell / 2;
      const czp = gz + cell / 2;
      if (Math.abs(cxp) < 104) continue;
      if (Math.hypot(cxp, czp) > isle.radius - 42) continue;
      const inset = 5;
      groundPoly(ctx, cam, [
        [isle.x + gx + inset, isle.z + gz + inset],
        [isle.x + gx + cell - inset, isle.z + gz + inset],
        [isle.x + gx + cell - inset, isle.z + gz + cell - inset],
        [isle.x + gx + inset, isle.z + gz + cell - inset],
      ], 3.2, fieldCols[Math.floor(seededNoise(gx * 0.37 + gz * 1.91) * fieldCols.length)]);
    }
  }
  // Roads: one alongside the strip, one crossing behind the far end.
  groundPoly(ctx, cam, [
    [isle.x + 98, isle.z - 292], [isle.x + 113, isle.z - 292],
    [isle.x + 113, isle.z + 292], [isle.x + 98, isle.z + 292],
  ], 3.6, '#6b5a4a');
  for (const side of [-1, 1]) {
    groundPoly(ctx, cam, [
      [isle.x + side * 104, isle.z + 196], [isle.x + side * 288, isle.z + 196],
      [isle.x + side * 288, isle.z + 209], [isle.x + side * 104, isle.z + 209],
    ], 3.6, '#6b5a4a');
  }
  // Buildings from the town scatter, kept clear of the strip.
  const houses = isle.houses.filter((h) => Math.abs(h.dx) > 118)
    .sort((a, b) => b.dz - a.dz);
  for (const h of houses) {
    const p = projectPoint(cam, isle.x + h.dx, isle.z + h.dz, 4);
    if (!p) continue;
    const w = clamp(h.size * p.scale * 1.5, 3, 30);
    const bh = w * 0.72;
    ctx.fillStyle = h.warm > 0.3 ? '#f2e3c2' : '#dfe6f2';
    ctx.fillRect(p.x - w / 2, p.y - bh, w, bh);
    ctx.fillStyle = '#c94f38';
    ctx.beginPath();
    ctx.moveTo(p.x - w * 0.62, p.y - bh);
    ctx.lineTo(p.x, p.y - bh - w * 0.42);
    ctx.lineTo(p.x + w * 0.62, p.y - bh);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.townLight;
    const ws = Math.max(1.4, w * 0.16);
    ctx.fillRect(p.x - ws / 2, p.y - bh * 0.62, ws, ws);
  }
  // Trees: the palm scatter plus a seeded extra stand, off the corridor.
  const trees = isle.palms.filter((t) => Math.abs(t.dx) > 96)
    .map((t) => ({ dx: t.dx, dz: t.dz }));
  for (let i = 0; i < 44; i++) {
    const a = seededNoise(i * 3.7 + isle.seedPhase) * TAU;
    const rr = isle.radius * (0.34 + seededNoise(i * 9.1) * 0.56);
    const dx = Math.cos(a) * rr;
    const dz = Math.sin(a) * rr;
    if (Math.abs(dx) > 96) trees.push({ dx, dz });
  }
  trees.sort((a, b) => b.dz - a.dz);
  for (const t of trees) {
    const p = projectPoint(cam, isle.x + t.dx, isle.z + t.dz, 4);
    if (!p) continue;
    const r = clamp(7.5 * p.scale, 2, 15);
    ctx.strokeStyle = 'rgba(60,40,24,0.9)';
    ctx.lineWidth = Math.max(1, p.scale * 1.2);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x, p.y - r * 0.9);
    ctx.stroke();
    ctx.fillStyle = 'rgba(24,92,50,0.95)';
    ctx.beginPath(); ctx.arc(p.x, p.y - r * 1.25, r, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(46,140,74,0.9)';
    ctx.beginPath(); ctx.arc(p.x - r * 0.35, p.y - r * 1.5, r * 0.62, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function drawIsland(ctx, cam, isle, stormAmount) {
  if (isle.groundDetail) { drawHomeField(ctx, cam, isle, stormAmount); return; }
  const base = projectPoint(cam, isle.x, isle.z, 0);
  if (!base || base.forward > VIEW.farPlane) return;
  const rPx = isle.radius * base.scale;
  if (base.x + rPx < -60 || base.x - rPx > VIEW.width + 60) return;
  const peakPx = isle.peak * base.scale;
  const squash = 0.34; // foreshortening of the ground plane

  ctx.save();
  // Sandy rim + shallow-water halo.
  ctx.fillStyle = 'rgba(120,220,210,0.20)';
  ctx.beginPath();
  ctx.ellipse(base.x, base.y, rPx * 1.14, rPx * squash * 1.14, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = PALETTE.sand;
  ctx.beginPath();
  ctx.ellipse(base.x, base.y, rPx, rPx * squash, 0, 0, TAU);
  ctx.fill();
  // Green footprint inset over the sand, so the beach reads as a rim
  // around a green island instead of a flat sand ellipse with a green
  // crescent (worst on low-peak islands like the home field).
  ctx.fillStyle = `hsl(${138 + isle.hueShift},42%,${26 - stormAmount * 6}%)`;
  ctx.beginPath();
  ctx.ellipse(base.x, base.y, rPx * 0.88, rPx * squash * 0.88, 0, 0, TAU);
  ctx.fill();

  // Green cone in three shaded bands, sunset-lit from the left.
  const summitY = base.y - peakPx;
  const bands = [
    { t: 0, colour: `hsl(${138 + isle.hueShift},42%,${26 - stormAmount * 6}%)` },
    { t: 0.45, colour: `hsl(${142 + isle.hueShift},46%,${32 - stormAmount * 6}%)` },
    { t: 0.75, colour: `hsl(${96 + isle.hueShift},44%,${40 - stormAmount * 7}%)` },
  ];
  for (const band of bands) {
    const w = rPx * (1 - band.t * 0.92);
    const yBase = base.y - peakPx * band.t;
    ctx.fillStyle = band.colour;
    ctx.beginPath();
    ctx.moveTo(base.x - w, yBase);
    ctx.quadraticCurveTo(base.x - w * 0.35, yBase - peakPx * 0.34, base.x, summitY + peakPx * band.t * 0.22);
    ctx.quadraticCurveTo(base.x + w * 0.35, yBase - peakPx * 0.34, base.x + w, yBase);
    ctx.ellipse(base.x, yBase, w, w * squash * 0.55, 0, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
  }
  // Warm rim light on the sunward slope.
  ctx.strokeStyle = 'rgba(255,170,90,0.5)';
  ctx.lineWidth = Math.max(1, base.scale * 1.6);
  ctx.beginPath();
  ctx.moveTo(base.x - rPx * 0.94, base.y - peakPx * 0.06);
  ctx.quadraticCurveTo(base.x - rPx * 0.4, base.y - peakPx * 0.62, base.x - rPx * 0.05, summitY + 2);
  ctx.stroke();

  // Town lights twinkling on the slopes.
  if (isle.town && base.forward < 1900) {
    for (let i = 0; i < isle.houses.length; i++) {
      const h = isle.houses[i];
      const hx = base.x + h.dx * base.scale;
      const slope = 1 - Math.hypot(h.dx, h.dz) / isle.radius;
      const hy = base.y + h.dz * base.scale * squash - isle.peak * Math.pow(Math.max(0, slope), 1.35) * base.scale * 0.92;
      const tw = 0.65 + 0.35 * Math.sin(cam.time * 2.4 + i * 2.7 + isle.seedPhase);
      ctx.globalAlpha = tw;
      ctx.fillStyle = h.warm > 0.3 ? PALETTE.townLight : '#bfe9ff';
      const s = clamp(h.size * base.scale * 0.55, 1.2, 7);
      ctx.fillRect(hx - s / 2, hy - s / 2, s, s * 0.8);
    }
    ctx.globalAlpha = 1;
  }

  // Palms near the shore when close enough to read.
  if (base.forward < 950) {
    ctx.strokeStyle = 'rgba(24,74,44,0.9)';
    ctx.lineWidth = Math.max(1, base.scale * 1.1);
    for (const palm of isle.palms) {
      const px = base.x + palm.dx * base.scale;
      const slope = 1 - Math.hypot(palm.dx, palm.dz) / isle.radius;
      const py = base.y + palm.dz * base.scale * squash -
        isle.peak * Math.pow(Math.max(0, slope), 1.35) * base.scale * 0.9;
      const hgt = 15 * base.scale;
      if (hgt < 3) continue;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.quadraticCurveTo(px + palm.lean * hgt * 0.4, py - hgt * 0.6, px + palm.lean * hgt, py - hgt);
      ctx.stroke();
      for (let f = 0; f < 5; f++) {
        const ang = -Math.PI * 0.85 + f * 0.42;
        ctx.beginPath();
        ctx.moveTo(px + palm.lean * hgt, py - hgt);
        ctx.quadraticCurveTo(
          px + palm.lean * hgt + Math.cos(ang) * hgt * 0.45,
          py - hgt + Math.sin(ang) * hgt * 0.3 - hgt * 0.12,
          px + palm.lean * hgt + Math.cos(ang) * hgt * 0.72,
          py - hgt + Math.sin(ang) * hgt * 0.42 + hgt * 0.16);
        ctx.stroke();
      }
    }
  }

  if (isle.lighthouse) drawLighthouse(ctx, cam, base, isle);
  ctx.restore();
}

function drawLighthouse(ctx, cam, base, isle) {
  const topY = base.y - isle.peak * base.scale;
  const hgt = 44 * base.scale;
  const w = Math.max(3, 7 * base.scale);
  ctx.save();
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 ? '#e8452c' : '#fff4e0';
    const y0 = topY - (hgt / 4) * i;
    ctx.fillRect(base.x - w / 2 + i * 0.4, y0 - hgt / 4, w - i * 0.8, hgt / 4);
  }
  ctx.fillStyle = '#2b2140';
  ctx.fillRect(base.x - w * 0.7, topY - hgt - 6 * base.scale, w * 1.4, 6 * base.scale);
  // Rotating beam sweeping the strait.
  const beamAng = cam.time * 0.9;
  const beamLen = 340 * base.scale;
  const grad = ctx.createLinearGradient(base.x, topY - hgt, base.x + Math.cos(beamAng) * beamLen, topY - hgt + Math.sin(beamAng) * beamLen * 0.24);
  grad.addColorStop(0, 'rgba(255,240,180,0.5)');
  grad.addColorStop(1, 'rgba(255,240,180,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(base.x, topY - hgt);
  ctx.lineTo(base.x + Math.cos(beamAng) * beamLen, topY - hgt + Math.sin(beamAng) * beamLen * 0.24 - 16 * base.scale);
  ctx.lineTo(base.x + Math.cos(beamAng) * beamLen, topY - hgt + Math.sin(beamAng) * beamLen * 0.24 + 16 * base.scale);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff7cc';
  ctx.beginPath();
  ctx.arc(base.x, topY - hgt, Math.max(2, 4 * base.scale), 0, TAU);
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- ships ---
function drawShip(ctx, cam, ship) {
  const centre = projectPoint(cam, ship.x, ship.z, 0);
  if (!centre || centre.forward > 2200) return;
  const half = ship.length / 2;
  const bow = projectPoint(cam,
    ship.x + Math.sin(ship.heading) * half,
    ship.z + Math.cos(ship.heading) * half, 7);
  const stern = projectPoint(cam,
    ship.x - Math.sin(ship.heading) * half,
    ship.z - Math.cos(ship.heading) * half, 7);
  if (!bow || !stern) return;
  const s = centre.scale;
  ctx.save();
  // Wake.
  ctx.strokeStyle = 'rgba(220,245,255,0.35)';
  ctx.lineWidth = Math.max(1, s * 2);
  ctx.beginPath();
  ctx.moveTo(stern.x, stern.y + 4 * s);
  ctx.lineTo(stern.x - (bow.x - stern.x) * 0.9, stern.y + 16 * s);
  ctx.stroke();
  // Hull.
  ctx.fillStyle = '#26324e';
  ctx.beginPath();
  ctx.moveTo(stern.x, stern.y);
  ctx.lineTo(bow.x, bow.y);
  ctx.lineTo(bow.x - 6 * s, bow.y + 9 * s);
  ctx.lineTo(stern.x + 4 * s, stern.y + 9 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c94f38';
  ctx.fillRect(Math.min(stern.x, bow.x), Math.max(stern.y, bow.y) + 5 * s,
    Math.abs(bow.x - stern.x), Math.max(1.5, 3.4 * s));
  // Containers + bridge + mast light.
  const cols = ['#2e8b8b', '#d98a3c', '#7a4a8b', '#3c6ed9'];
  for (let i = 0; i < 4; i++) {
    const t = 0.18 + i * 0.17;
    const cxp = lerp(stern.x, bow.x, t);
    const cyp = lerp(stern.y, bow.y, t);
    ctx.fillStyle = cols[i];
    ctx.fillRect(cxp - 9 * s, cyp - 11 * s, 18 * s, 10 * s);
  }
  const bridgeX = lerp(stern.x, bow.x, 0.86);
  const bridgeY = lerp(stern.y, bow.y, 0.86);
  ctx.fillStyle = '#e8ecf4';
  ctx.fillRect(bridgeX - 7 * s, bridgeY - 24 * s, 14 * s, 22 * s);
  ctx.fillStyle = '#ffd97a';
  for (let i = 0; i < 3; i++) ctx.fillRect(bridgeX - 5 * s + i * 4.4 * s, bridgeY - 20 * s, 3 * s, 3 * s);
  ctx.strokeStyle = '#dfe6f2';
  ctx.lineWidth = Math.max(1, s * 1.2);
  ctx.beginPath();
  ctx.moveTo(bridgeX, bridgeY - 24 * s);
  ctx.lineTo(bridgeX, bridgeY - 44 * s);
  ctx.stroke();
  const blink = Math.sin(cam.time * 3.2) > 0.2;
  ctx.fillStyle = blink ? '#ff5347' : 'rgba(255,83,71,0.25)';
  ctx.beginPath();
  ctx.arc(bridgeX, bridgeY - 45 * s, Math.max(1.6, 2.6 * s), 0, TAU);
  ctx.fill();
  if (centre.forward < 900) {
    ctx.fillStyle = 'rgba(255,244,220,0.85)';
    ctx.font = `600 ${clamp(11 * s, 9, 15)}px Trebuchet MS, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(ship.name, centre.x, centre.y - 52 * s);
  }
  ctx.restore();
}

// --------------------------------------------------------------- runway ---
function drawRunway(ctx, cam, world) {
  const rw = world.runway;
  // visualWidthScale is set only by the landing-shot staging; in play
  // the asphalt is exactly the physics strip.
  const wScale = rw.visualWidthScale || 1;
  const hw = (rw.width / 2) * wScale;
  const hl = rw.length / 2;
  const corners = [
    projectPoint(cam, rw.x - hw, rw.z - hl, rw.altitude),
    projectPoint(cam, rw.x + hw, rw.z - hl, rw.altitude),
    projectPoint(cam, rw.x + hw, rw.z + hl, rw.altitude),
    projectPoint(cam, rw.x - hw, rw.z + hl, rw.altitude),
  ];
  if (corners.some((c) => !c)) return;
  const near = corners[0];
  if (near.forward > 2800) return;
  const quad = (x0, z0, x1, z1, fill) => {
    const pts = [
      projectPoint(cam, x0, z0, rw.altitude),
      projectPoint(cam, x1, z0, rw.altitude),
      projectPoint(cam, x1, z1, rw.altitude),
      projectPoint(cam, x0, z1, rw.altitude),
    ];
    if (pts.some((c) => !c)) return;
    ctx.fillStyle = fill;
    ctx.beginPath();
    pts.forEach((c, i) => (i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)));
    ctx.closePath();
    ctx.fill();
  };
  ctx.save();
  // Apron glow, padded past the asphalt so the strip reads as a lit
  // trapezoid from far away at dusk, not a hairline on the island.
  quad(rw.x - hw - 15, rw.z - hl - 20, rw.x + hw + 15, rw.z + hl + 20,
    'rgba(255,190,110,0.16)');
  // Asphalt.
  ctx.fillStyle = PALETTE.runway;
  ctx.beginPath();
  corners.forEach((c, i) => (i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)));
  ctx.closePath();
  ctx.fill();
  // White edge stripes so the trapezoid edges stay crisp on final.
  for (const side of [-1, 1]) {
    quad(rw.x + side * (hw - 2.6), rw.z - hl + 4,
      rw.x + side * (hw - 0.8), rw.z + hl - 4, 'rgba(244,246,255,0.85)');
  }
  // Threshold piano keys, spread with the visual width.
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const cxk = rw.x + i * 5.4 * wScale;
    const khw = 1.6 * Math.max(1, wScale * 0.85);
    quad(cxk - khw, rw.z - hl + 8, cxk + khw, rw.z - hl + 46, '#f4f6ff');
  }
  // Centreline dashes marching away, big enough to read on short final.
  for (let z = rw.z - hl + 122; z < rw.z + hl - 40; z += 78) {
    quad(rw.x - 2.4, z, rw.x + 2.4, z + 46, '#f4f6ff');
  }
  // Edge lights, warm and steady, two clear rows.
  for (let z = rw.z - hl; z <= rw.z + hl; z += 44) {
    for (const side of [-1, 1]) {
      const p = projectPoint(cam, rw.x + side * (hw + 2.5), z, rw.altitude + 1);
      if (!p) continue;
      const r = clamp(p.scale * 2.6, 1.8, 8);
      ctx.fillStyle = 'rgba(255,200,110,0.35)';
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.4, 0, TAU); ctx.fill();
      ctx.fillStyle = PALETTE.runwayEdge;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
    }
  }
  // Threshold green bar + far-end red bar.
  for (const [z, colour] of [[rw.z - hl, '#37e08b'], [rw.z + hl, '#ff5347']]) {
    for (let i = -4; i <= 4; i++) {
      const p = projectPoint(cam, rw.x + (i / 4) * hw, z, rw.altitude + 1);
      if (!p) continue;
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(p.scale * 2.2, 1.6, 7), 0, TAU);
      ctx.fill();
    }
  }
  // Approach light gantry flashing toward the pilot (the "rabbit").
  for (let i = 1; i <= 6; i++) {
    const p = projectPoint(cam, rw.x, rw.z - hl - i * 46, rw.altitude + 2);
    if (!p) continue;
    const phase = (cam.time * 2.2 - i * 0.22) % 1;
    const on = phase > 0 && phase < 0.24;
    ctx.fillStyle = on ? '#ffffff' : 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, clamp(p.scale * (on ? 2.6 : 1.5), 1.4, 7), 0, TAU);
    ctx.fill();
  }
  // Runway numbers painted on the asphalt just past the piano keys:
  // perspective-squashed and capped at 44 px so they sit on the surface
  // instead of floating giant over the threshold.
  const numP = projectPoint(cam, rw.x, rw.z - hl + 84, rw.altitude);
  if (numP && numP.forward < 1500) {
    ctx.save();
    ctx.translate(numP.x, numP.y);
    ctx.scale(1, 0.42);
    ctx.fillStyle = 'rgba(244,246,255,0.92)';
    ctx.font = `800 ${clamp(30 * numP.scale, 10, 44)}px Trebuchet MS, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(rw.numbers, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- rings ---
function drawRing(ctx, cam, ring, isCurrent, isFuel) {
  const p = projectPoint(cam, ring.x, ring.z, ring.altitude);
  if (!p || p.forward > 2400) return;
  const rPx = ring.radius * p.scale;
  if (rPx < 2.5) return;
  const done = ring.done;
  const missed = ring.missed;
  const gold = isFuel ? PALETTE.ringFuel : done ? PALETTE.ringDone : missed ? '#8a7a7a' : PALETTE.ringGold;
  const hot = isFuel ? '#c8f4ff' : PALETTE.ringGoldHot;
  const pulse = 1 + Math.sin(cam.time * 3 + ring.pulse) * (isCurrent ? 0.035 : 0.015);
  const r = rPx * pulse;
  ctx.save();
  ctx.globalAlpha = done || missed ? 0.4 : 1;
  // Halo.
  const halo = ctx.createRadialGradient(p.x, p.y, r * 0.7, p.x, p.y, r * 1.45);
  halo.addColorStop(0, 'rgba(255,200,80,0)');
  halo.addColorStop(0.78, isFuel ? 'rgba(80,200,255,0.20)' : 'rgba(255,190,70,0.24)');
  halo.addColorStop(1, 'rgba(255,190,70,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 1.45, 0, TAU);
  ctx.fill();
  // Torus body: dark rim, gold band, hot inner edge.
  const tube = clamp(r * 0.13, 2, 26);
  ctx.lineWidth = tube * 1.7;
  ctx.strokeStyle = 'rgba(70,40,10,0.85)';
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke();
  ctx.lineWidth = tube;
  ctx.strokeStyle = gold;
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke();
  ctx.lineWidth = Math.max(1.2, tube * 0.34);
  ctx.strokeStyle = hot;
  ctx.beginPath(); ctx.arc(p.x, p.y, r - tube * 0.3, 0, TAU); ctx.stroke();
  // Rotating marker beads so the ring feels alive and its centre is obvious.
  const beads = 12;
  for (let i = 0; i < beads; i++) {
    const ang = (i / beads) * TAU + cam.time * (isCurrent ? 0.9 : 0.4);
    const bx = p.x + Math.cos(ang) * r;
    const by = p.y + Math.sin(ang) * r;
    ctx.fillStyle = i % 3 === 0 ? hot : gold;
    ctx.beginPath();
    ctx.arc(bx, by, clamp(tube * 0.42, 1.4, 8), 0, TAU);
    ctx.fill();
  }
  // Centre sparkle on the active ring: aim here.
  if (isCurrent && !done) {
    const tw = 0.6 + 0.4 * Math.sin(cam.time * 5);
    ctx.strokeStyle = `rgba(255,246,200,${0.75 * tw})`;
    ctx.lineWidth = 2;
    const s = clamp(r * 0.16, 6, 30);
    ctx.beginPath();
    ctx.moveTo(p.x - s, p.y); ctx.lineTo(p.x + s, p.y);
    ctx.moveTo(p.x, p.y - s); ctx.lineTo(p.x, p.y + s);
    ctx.stroke();
    ctx.fillStyle = '#fffbe8';
    ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, TAU); ctx.fill();
  }
  // Light pillar to the sea so rings read from any angle.
  const foot = projectPoint(cam, ring.x, ring.z, 0);
  if (foot && isCurrent) {
    const grad = ctx.createLinearGradient(0, p.y, 0, foot.y);
    grad.addColorStop(0, 'rgba(255,210,110,0.20)');
    grad.addColorStop(1, 'rgba(255,210,110,0)');
    ctx.fillStyle = grad;
    const w = clamp(r * 0.24, 3, 40);
    ctx.fillRect(p.x - w / 2, p.y, w, foot.y - p.y);
  }
  ctx.restore();
}

// Cargo barge target: concentric glowing rings on the water + a beacon.
function drawCargoTarget(ctx, cam, world, isCurrent) {
  const barge = world.cargoBarge;
  const p = projectPoint(cam, barge.x, barge.z, 2);
  if (!p || p.forward > 2400) return;
  const rPx = barge.radius * p.scale;
  ctx.save();
  // Barge hull.
  ctx.fillStyle = '#31435e';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rPx * 1.05, rPx * 0.34, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#42597a';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - 3 * p.scale, rPx * 0.98, rPx * 0.3, 0, 0, TAU);
  ctx.fill();
  const rings = [
    { f: 1, c: 'rgba(255,120,90,0.9)' },
    { f: 0.68, c: 'rgba(255,220,140,0.95)' },
    { f: 0.42, c: 'rgba(105,240,174,0.95)' },
  ];
  for (const ring of rings) {
    ctx.strokeStyle = ring.c;
    ctx.lineWidth = clamp(3.2 * p.scale, 1.6, 9);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - 3 * p.scale, rPx * ring.f, rPx * ring.f * 0.3, 0, 0, TAU);
    ctx.stroke();
  }
  // Pulsing beacon column.
  if (isCurrent) {
    const pulse = 0.5 + 0.5 * Math.sin(cam.time * 4);
    const grad = ctx.createLinearGradient(0, p.y - 260 * p.scale, 0, p.y);
    grad.addColorStop(0, 'rgba(105,240,174,0)');
    grad.addColorStop(1, `rgba(105,240,174,${0.16 + pulse * 0.14})`);
    ctx.fillStyle = grad;
    const w = clamp(rPx * 0.5, 6, 90);
    ctx.fillRect(p.x - w / 2, p.y - 260 * p.scale, w, 260 * p.scale);
  }
  if (p.forward < 1200) {
    ctx.fillStyle = 'rgba(255,244,220,0.9)';
    ctx.font = `700 ${clamp(13 * p.scale, 10, 18)}px Trebuchet MS, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('RELAY BARGE — DROP HERE', p.x, p.y - rPx * 0.42 - 12);
  }
  ctx.restore();
}

function drawLowPassGate(ctx, cam, obj, isCurrent) {
  const p = projectPoint(cam, obj.x, obj.z, obj.altitude);
  if (!p || p.forward > 2000) return;
  const rPx = obj.radius * p.scale;
  ctx.save();
  ctx.strokeStyle = obj.done ? 'rgba(125,255,154,0.7)' : 'rgba(139,233,255,0.85)';
  ctx.lineWidth = clamp(2.6 * p.scale, 1.4, 6);
  ctx.setLineDash([14, 10]);
  ctx.lineDashOffset = -cam.time * 40;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rPx, rPx * 0.42, 0, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  if (isCurrent && p.forward < 1400) {
    ctx.fillStyle = 'rgba(200,244,255,0.95)';
    ctx.font = `700 ${clamp(14 * p.scale, 11, 19)}px Trebuchet MS, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('▼ LOW PASS ▼', p.x, p.y - rPx * 0.42 - 14);
  }
  ctx.restore();
}

function drawClouds(ctx, cam, world, stormAmount) {
  const sorted = world.clouds
    .map((c) => ({ c, p: projectPoint(cam, c.x, c.z, c.altitude) }))
    .filter((e) => e.p && e.p.forward < 2800 && e.p.forward > 60)
    .sort((a, b) => b.p.forward - a.p.forward);
  ctx.save();
  for (const { c, p } of sorted) {
    const w = c.scale * p.scale;
    if (w < 8 || p.x + w < -40 || p.x - w > VIEW.width + 40) continue;
    const drift = Math.sin(cam.time * 0.05 + c.phase) * 8;
    for (let i = 0; i < c.puff; i++) {
      const t = c.puff === 1 ? 0 : i / (c.puff - 1) - 0.5;
      const px = p.x + drift + t * w * 1.15;
      const py = p.y + Math.sin(c.phase + i * 1.9) * w * 0.09;
      const rx = w * (0.34 - Math.abs(t) * 0.12);
      const ry = rx * 0.36;
      const warm = c.tint;
      const base = stormAmount > 0.5
        ? `rgba(52,44,78,0.82)`
        : `rgba(${Math.round(lerp(255, 190, warm))},${Math.round(lerp(176, 130, warm))},${Math.round(lerp(150, 190, warm))},0.78)`;
      ctx.fillStyle = base;
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, 0, 0, TAU);
      ctx.fill();
      // Lit underside from the sunset.
      ctx.fillStyle = stormAmount > 0.5 ? 'rgba(120,90,110,0.35)' : 'rgba(255,150,90,0.4)';
      ctx.beginPath();
      ctx.ellipse(px, py + ry * 0.45, rx * 0.92, ry * 0.5, 0, 0, Math.PI);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ------------------------------------------------------------ weather ---
export function drawRain(ctx, cam, amount, time) {
  if (amount <= 0.02) return;
  ctx.save();
  ctx.strokeStyle = `rgba(190,220,255,${0.34 * amount})`;
  ctx.lineWidth = 1.4;
  const slant = -14;
  const count = Math.floor(220 * amount);
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const speed = 900 + seededNoise(i * 3) * 500;
    const x = ((seededNoise(i * 7 + 1) * (VIEW.width + 200) + time * slant * 8) % (VIEW.width + 200) + VIEW.width + 200) % (VIEW.width + 200) - 100;
    const y = ((seededNoise(i * 7 + 2) * VIEW.height + time * speed) % (VIEW.height + 60)) - 30;
    const len = 16 + seededNoise(i * 11) * 22;
    ctx.moveTo(x, y);
    ctx.lineTo(x + slant * 0.4, y + len);
  }
  ctx.stroke();
  // Occasional lightning wash inside the squall.
  const flashCycle = time % 7.3;
  if (amount > 0.55 && flashCycle < 0.09) {
    ctx.fillStyle = `rgba(220,225,255,${0.22 * amount})`;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  }
  ctx.restore();
}

export function drawVignette(ctx, stormAmount) {
  const grad = ctx.createRadialGradient(
    VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.42,
    VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.95);
  grad.addColorStop(0, 'rgba(10,4,24,0)');
  grad.addColorStop(1, `rgba(10,4,24,${0.34 + stormAmount * 0.22})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
}

// ------------------------------------------------------------- master ---
// Draws everything except the player's plane and HUD (render-plane.js and
// hud.js own those). `state` carries world/plane/mission/time/weather.
export function drawWorld(ctx, state) {
  const { world, mission, time, stormAmount } = state;
  const cam = makeCamera(state.plane, time, state.plane.shake);
  cam.groundStretch = state.landingShot ? 2 : 1;
  state.camera = cam;

  ctx.save();
  // Roll the world opposite the bank, gently — full roll would nauseate.
  ctx.translate(VIEW.width / 2, VIEW.height / 2);
  ctx.rotate(-state.plane.bank * 0.32);
  ctx.translate(-VIEW.width / 2, -VIEW.height / 2);
  // Overscan so rotation never shows the canvas edge.
  ctx.save();
  ctx.translate(VIEW.width / 2, VIEW.height / 2);
  ctx.scale(1.06, 1.06);
  ctx.translate(-VIEW.width / 2, -VIEW.height / 2);

  drawSky(ctx, cam, stormAmount);
  drawClouds(ctx, cam, world, stormAmount);
  drawSea(ctx, cam, stormAmount);

  // Islands far-to-near so overlaps resolve correctly.
  const islands = world.islands
    .map((isle) => ({ isle, d: Math.hypot(isle.x - cam.x, isle.z - cam.z) }))
    .filter((e) => e.d < 3000)
    .sort((a, b) => b.d - a.d);
  for (const { isle } of islands) drawIsland(ctx, cam, isle, stormAmount);

  drawRunway(ctx, cam, world);
  for (const ship of world.ships) drawShip(ctx, cam, ship);

  const current = currentObjective(world, mission);
  drawCargoTarget(ctx, cam, world, current && current.kind === 'cargo');
  for (const obj of world.objectives) {
    if (obj.kind === 'ring') drawRing(ctx, cam, obj, obj === current, false);
    else if (obj.kind === 'lowpass') drawLowPassGate(ctx, cam, obj, obj === current);
  }
  for (const ring of world.fuelRings) {
    if (!ring.done) drawRing(ctx, cam, ring, false, true);
  }

  ctx.restore();
  ctx.restore();
  return cam;
}
