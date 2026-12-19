// hud.js — lit cockpit instruments over the chase view: speed and
// altitude tapes, compass strip, artificial horizon, fuel/hull/throttle
// gauges, radar minimap, mission banner, warnings, plus the title,
// pause and end screens. Everything is drawn, nothing is DOM.

import {
  VIEW, PALETTE, LEGS, CONTROLS_HELP, clamp, TAU,
  headingDegrees, formatClock, formatScore, wrapAngle,
} from './config.js';
import { currentLeg, guidance, relaySummary } from './missions.js';
import { knots, feet } from './physics.js';
import { projectPoint } from './render-sky.js';
import { drawPlane } from './render-plane.js';

const FONT = '"Trebuchet MS", "Segoe UI", Verdana, sans-serif';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.save();
  ctx.fillStyle = PALETTE.hudPanel;
  ctx.strokeStyle = 'rgba(140,255,205,0.35)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function label(ctx, text, x, y, size = 12, colour = PALETTE.hudDim, align = 'center', weight = 700) {
  ctx.save();
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
  ctx.restore();
}

// ------------------------------------------------------------- tapes ---
// Vertical scrolling tape (speed left, altitude right) with a lit
// readout box in the middle — the classic glass-cockpit arrangement.
function drawTape(ctx, opts) {
  const { x, y, w, h, value, step, pxPerUnit, title, unit, dangerBelow, colour } = opts;
  panel(ctx, x, y, w, h, 14);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.clip();
  const cy = y + h / 2;
  const firstTick = Math.floor((value - h / 2 / pxPerUnit) / step) * step;
  for (let v = firstTick; v < value + h / 2 / pxPerUnit + step; v += step) {
    if (v < 0) continue;
    const ty = cy - (v - value) * pxPerUnit;
    const major = Math.round(v / step) % 2 === 0;
    ctx.strokeStyle = dangerBelow !== undefined && v < dangerBelow
      ? 'rgba(255,83,71,0.8)' : 'rgba(190,255,220,0.55)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x + w - (major ? 22 : 13), ty);
    ctx.lineTo(x + w - 4, ty);
    ctx.stroke();
    if (major) {
      label(ctx, String(Math.round(v)), x + w - 30, ty, 13,
        dangerBelow !== undefined && v < dangerBelow ? '#ff8a7a' : PALETTE.hudInk, 'right');
    }
  }
  // Danger band shading (stall region on the speed tape).
  if (dangerBelow !== undefined && value - h / 2 / pxPerUnit < dangerBelow) {
    const bandTop = cy - (dangerBelow - value) * pxPerUnit;
    ctx.fillStyle = 'rgba(255,83,71,0.16)';
    ctx.fillRect(x, Math.max(y, bandTop), w, y + h - Math.max(y, bandTop));
  }
  ctx.restore();
  // Centre readout.
  ctx.save();
  ctx.fillStyle = 'rgba(6,30,38,0.92)';
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x + 6, cy - 21, w - 12, 42, 9);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 24px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(Math.round(value)), x + w / 2, cy - 4);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = `700 10px ${FONT}`;
  ctx.fillText(unit, x + w / 2, cy + 13);
  ctx.restore();
  label(ctx, title, x + w / 2, y - 13, 12, colour);
}

function drawCompass(ctx, plane, targetBearing) {
  const w = 430;
  const h = 44;
  const x = VIEW.width / 2 - w / 2;
  const y = 16;
  panel(ctx, x, y, w, h, 14);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.clip();
  const hdg = headingDegrees(plane.heading);
  const pxPerDeg = w / 110;
  for (let d = -70; d <= 70; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const tx = VIEW.width / 2 + (Math.round(hdg / 5) * 5 + d - hdg) * pxPerDeg;
    const major = deg % 30 === 0;
    ctx.strokeStyle = 'rgba(190,255,220,0.6)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(tx, y + h - 6);
    ctx.lineTo(tx, y + h - (major ? 18 : 11));
    ctx.stroke();
    if (major) {
      const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
      label(ctx, names[deg] || String(deg / 10).padStart(2, '0'), tx, y + 15, 14,
        deg === 0 ? '#ffd97a' : PALETTE.hudInk);
    }
  }
  // Objective bug on the compass.
  if (targetBearing !== null && targetBearing !== undefined) {
    const rel = wrapAngle(targetBearing - plane.heading) * 180 / Math.PI;
    if (Math.abs(rel) < 58) {
      const bx = VIEW.width / 2 + rel * pxPerDeg;
      ctx.fillStyle = '#ffc93c';
      ctx.beginPath();
      ctx.moveTo(bx, y + h - 4);
      ctx.lineTo(bx - 8, y + h - 18);
      ctx.lineTo(bx + 8, y + h - 18);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
  // Lubber line + digital heading.
  ctx.save();
  ctx.fillStyle = '#ffd97a';
  ctx.beginPath();
  ctx.moveTo(VIEW.width / 2, y + h + 2);
  ctx.lineTo(VIEW.width / 2 - 9, y + h + 14);
  ctx.lineTo(VIEW.width / 2 + 9, y + h + 14);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  label(ctx, `${String(Math.round(hdg)).padStart(3, '0')}°`, VIEW.width / 2, y + h + 27, 15, '#ffd97a');
}

function drawArtificialHorizon(ctx, plane) {
  const cx = 112;
  const cy = VIEW.height - 104;
  const r = 62;
  panel(ctx, cx - r - 12, cy - r - 12, (r + 12) * 2, (r + 12) * 2, 18);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.bank);
  const pitchPx = plane.pitch * 74;
  const sky = ctx.createLinearGradient(0, -r * 2, 0, 0);
  sky.addColorStop(0, '#2a6ea6');
  sky.addColorStop(1, '#7ec8e8');
  ctx.fillStyle = sky;
  ctx.fillRect(-r * 2, -r * 2 + pitchPx, r * 4, r * 2);
  const gnd = ctx.createLinearGradient(0, 0, 0, r * 2);
  gnd.addColorStop(0, '#8a5a33');
  gnd.addColorStop(1, '#5e3c20');
  ctx.fillStyle = gnd;
  ctx.fillRect(-r * 2, pitchPx, r * 4, r * 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-r * 2, pitchPx);
  ctx.lineTo(r * 2, pitchPx);
  ctx.stroke();
  // Pitch ladder.
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.6;
  for (const deg of [-20, -10, 10, 20]) {
    const ly = pitchPx - deg * 2.1;
    const half = deg % 20 === 0 ? 22 : 14;
    ctx.beginPath();
    ctx.moveTo(-half, ly);
    ctx.lineTo(half, ly);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol + bank pointer.
  ctx.save();
  ctx.strokeStyle = '#ffd93c';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy);
  ctx.lineTo(cx - 10, cy);
  ctx.lineTo(cx, cy + 7);
  ctx.lineTo(cx + 10, cy);
  ctx.lineTo(cx + 34, cy);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.strokeStyle = 'rgba(234,255,242,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.stroke();
  const bankAng = -Math.PI / 2 - plane.bank;
  ctx.fillStyle = '#ffd93c';
  ctx.beginPath();
  ctx.arc(cx + Math.cos(bankAng) * (r - 7), cy + Math.sin(bankAng) * (r - 7), 4.5, 0, TAU);
  ctx.fill();
  ctx.restore();
  label(ctx, 'ATTITUDE', cx, cy + r + 24, 11, PALETTE.hudDim);
}

// ------------------------------------------------------------ gauges ---
function drawGaugeBar(ctx, x, y, w, frac, colour, title, valueText, dangerFrac = 0.22) {
  label(ctx, title, x, y - 2, 11, PALETTE.hudDim, 'left');
  label(ctx, valueText, x + w, y - 2, 12, PALETTE.hudInk, 'right');
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.roundRect(x, y + 6, w, 13, 6);
  ctx.fill();
  const f = clamp(frac, 0, 1);
  const danger = f < dangerFrac;
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, danger ? '#ff5347' : colour);
  grad.addColorStop(1, danger ? '#ff9a3c' : colour);
  ctx.fillStyle = grad;
  if (f > 0.01) {
    ctx.beginPath();
    ctx.roundRect(x, y + 6, Math.max(13, w * f), 13, 6);
    ctx.fill();
  }
  // Segment ticks.
  ctx.fillStyle = 'rgba(8,24,32,0.55)';
  for (let i = 1; i < 10; i++) ctx.fillRect(x + (w / 10) * i - 1, y + 6, 2, 13);
  ctx.restore();
}

function drawRightGauges(ctx, state) {
  const { plane } = state;
  const x = VIEW.width - 252;
  const y = VIEW.height - 196;
  panel(ctx, x - 16, y - 30, 236, 196, 16);
  drawGaugeBar(ctx, x, y, 204, plane.fuel / 150, '#37c8ff', 'FUEL',
    `${Math.round(plane.fuel)} gal`);
  drawGaugeBar(ctx, x, y + 52, 204, plane.hull / 100,
    plane.hull > 45 ? '#69f0ae' : '#ffb347', 'HULL',
    `${Math.round(plane.hull)}%`);
  drawGaugeBar(ctx, x, y + 104, 204, plane.throttle, '#ffc93c', 'THROTTLE',
    `${Math.round(plane.throttle * 100)}%`, 0);
  // Vertical speed readout under the bars.
  const vs = plane.verticalSpeed;
  const arrow = vs > 0.6 ? '▲' : vs < -0.6 ? '▼' : '■';
  label(ctx, `V/S ${arrow} ${Math.abs(vs).toFixed(1)} m/s`, x, y + 146, 13,
    vs < -7 ? '#ff8a7a' : PALETTE.hudInk, 'left');
  const wind = plane.wind;
  if (wind) {
    const windArrow = wind.cross > 1 ? '→' : wind.cross < -1 ? '←' : '·';
    label(ctx, `WIND ${windArrow} ${wind.strength.toFixed(0)} m/s`, x + 204, y + 146, 13,
      wind.strength > 13 ? '#ffb347' : PALETTE.hudDim, 'right');
  }
}

// ------------------------------------------------------------ minimap ---
function drawMinimap(ctx, state) {
  const { world, plane, mission } = state;
  const cx = VIEW.width - 118;
  const cy = 128;
  const r = 92;
  panel(ctx, cx - r - 10, cy - r - 26, (r + 10) * 2, (r + 10) * 2 + 18, 18);
  label(ctx, 'RELAY RADAR', cx, cy - r - 13, 11, PALETTE.hudDim);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.clip();
  const sea = ctx.createRadialGradient(cx, cy, 8, cx, cy, r);
  sea.addColorStop(0, '#14486b');
  sea.addColorStop(1, '#0a2c44');
  ctx.fillStyle = sea;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  // Range rings + sweep.
  ctx.strokeStyle = 'rgba(140,255,205,0.22)';
  ctx.lineWidth = 1;
  for (const f of [0.33, 0.66, 1]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * f, 0, TAU);
    ctx.stroke();
  }
  const sweep = (state.time * 0.7) % TAU;
  const sweepGrad = ctx.createConicGradient
    ? ctx.createConicGradient(sweep, cx, cy) : null;
  if (sweepGrad) {
    sweepGrad.addColorStop(0, 'rgba(105,240,174,0.20)');
    sweepGrad.addColorStop(0.12, 'rgba(105,240,174,0)');
    sweepGrad.addColorStop(1, 'rgba(105,240,174,0)');
    ctx.fillStyle = sweepGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
  }
  // North-up map, plane centred, ~1.6 km radius.
  const mapScale = r / 1650;
  const toMap = (wx, wz) => ({
    x: cx + (wx - plane.x) * mapScale,
    y: cy - (wz - plane.z) * mapScale,
  });
  // Islands.
  for (const isle of world.islands) {
    const p = toMap(isle.x, isle.z);
    if (Math.hypot(p.x - cx, p.y - cy) > r + 30) continue;
    ctx.fillStyle = 'rgba(74,160,102,0.85)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(2.5, isle.radius * mapScale), 0, TAU);
    ctx.fill();
  }
  // Route guide.
  ctx.strokeStyle = 'rgba(255,217,122,0.4)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  world.objectives.forEach((o, i) => {
    const p = toMap(o.x, o.z);
    if (i === 0) ctx.moveTo(cx, cy);
    ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();
  ctx.setLineDash([]);
  // Objectives.
  world.objectives.forEach((o, i) => {
    const p = toMap(o.x, o.z);
    const isCurrent = i === mission.objectiveIndex;
    ctx.fillStyle = o.done ? '#69f0ae' : o.missed ? '#7a7a8a' : isCurrent ? '#ffc93c' : 'rgba(255,217,122,0.65)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, isCurrent ? 5.5 + Math.sin(state.time * 5) * 1.4 : 3.4, 0, TAU);
    ctx.fill();
    if (isCurrent) {
      ctx.strokeStyle = 'rgba(255,201,60,0.7)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 10 + Math.sin(state.time * 5) * 2.5, 0, TAU);
      ctx.stroke();
    }
  });
  // Runway as a lit strip.
  const rwA = toMap(world.runway.x, world.runway.z - world.runway.length / 2);
  const rwB = toMap(world.runway.x, world.runway.z + world.runway.length / 2);
  ctx.strokeStyle = '#ffe9a8';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(rwA.x, rwA.y);
  ctx.lineTo(rwB.x, rwB.y);
  ctx.stroke();
  // Ships + barge.
  ctx.fillStyle = '#8be9ff';
  for (const ship of world.ships) {
    const p = toMap(ship.x, ship.z);
    ctx.fillRect(p.x - 3, p.y - 2, 6, 4);
  }
  ctx.restore();
  // Plane arrow, heading-up relative to north-up map.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ff6b4a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(7, 8);
  ctx.lineTo(0, 4);
  ctx.lineTo(-7, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  label(ctx, 'N', cx, cy - r + 11, 12, '#ffd97a');
}

// ------------------------------------------------------- mission info ---
function drawMissionCard(ctx, state) {
  const { mission, plane } = state;
  const leg = currentLeg(mission);
  const guide = guidance(state.world, mission, plane);
  const x = 22;
  const y = 18;
  panel(ctx, x, y, 330, 118, 16);
  label(ctx, leg.name, x + 18, y + 24, 19, '#ffd97a', 'left', 800);
  label(ctx, guide ? guide.hint : 'RELAY COMPLETE', x + 18, y + 50, 13.5, PALETTE.hudInk, 'left');
  if (guide) {
    const distText = guide.dist >= 1000
      ? `${(guide.dist / 1000).toFixed(2)} km` : `${Math.round(guide.dist)} m`;
    label(ctx, `TARGET ${distText}`, x + 18, y + 74, 13, '#8be9ff', 'left');
    // Guidance arrow pointing relative to nose.
    const rel = wrapAngle(guide.bearing - plane.heading);
    ctx.save();
    ctx.translate(x + 292, y + 62);
    ctx.rotate(rel);
    ctx.fillStyle = '#ffc93c';
    ctx.beginPath();
    ctx.moveTo(0, -17);
    ctx.lineTo(10, 10);
    ctx.lineTo(0, 4);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // Leg timer bar: par time draining, amber then red when over.
  const frac = clamp(mission.legTimer / mission.legPar, 0, 1);
  const over = mission.legTimer > mission.legPar;
  label(ctx, over ? `+${formatClock(mission.legTimer - mission.legPar)} OVER PAR`
    : `${formatClock(mission.legPar - mission.legTimer)} TO PAR`,
    x + 18, y + 98, 12, over ? '#ff8a7a' : PALETTE.hudDim, 'left');
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.13)';
  ctx.beginPath();
  ctx.roundRect(x + 150, y + 92, 162, 10, 5);
  ctx.fill();
  ctx.fillStyle = over ? '#ff5347' : frac > 0.75 ? '#ffb347' : '#69f0ae';
  ctx.beginPath();
  ctx.roundRect(x + 150, y + 92, Math.max(10, 162 * (1 - frac)), 10, 5);
  ctx.fill();
  ctx.restore();
  // Leg pips.
  for (let i = 0; i < LEGS.length; i++) {
    ctx.fillStyle = i < mission.legIndex ? '#69f0ae'
      : i === mission.legIndex ? '#ffc93c' : 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.arc(x + 22 + i * 22, y + 134, 6, 0, TAU);
    ctx.fill();
  }
  label(ctx, `LEG ${mission.legIndex + 1} OF ${LEGS.length}`, x + 140, y + 134, 11, PALETTE.hudDim, 'left');
}

function drawScoreCard(ctx, state) {
  const { mission } = state;
  const x = VIEW.width / 2 - 150;
  const y = 106;
  panel(ctx, x, y, 300, 58, 14);
  label(ctx, 'SCORE', x + 24, y + 18, 11, PALETTE.hudDim, 'left');
  label(ctx, formatScore(mission.score), x + 24, y + 40, 27, '#ffffff', 'left', 800);
  const comboColour = mission.combo >= 2 ? '#ff9de2' : mission.combo > 1 ? '#ffd97a' : PALETTE.hudDim;
  label(ctx, `COMBO ×${mission.combo.toFixed(2).replace(/0$/, '')}`, x + 276, y + 22, 16, comboColour, 'right', 800);
  label(ctx, `RINGS ${mission.ringsHit}/${mission.ringsTotal}`, x + 276, y + 42, 12.5, PALETTE.hudDim, 'right');
}

// Flight-path marker + crosshair: where the velocity vector points.
function drawFlightPathMarker(ctx, state) {
  const { plane } = state;
  const cx = VIEW.width / 2 + Math.sin(plane.bank) * 30;
  const cy = VIEW.height * 0.44 - plane.pitch * 210 +
    clamp(-plane.verticalSpeed * 4.2, -70, 90);
  ctx.save();
  ctx.strokeStyle = 'rgba(140,255,205,0.9)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(cx, cy, 13, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 26, cy); ctx.lineTo(cx - 13, cy);
  ctx.moveTo(cx + 13, cy); ctx.lineTo(cx + 26, cy);
  ctx.moveTo(cx, cy - 13); ctx.lineTo(cx, cy - 22);
  ctx.stroke();
  ctx.fillStyle = '#8cffcd';
  ctx.beginPath();
  ctx.arc(cx, cy, 2.6, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawWarnings(ctx, state) {
  const { plane, mission, time } = state;
  const warnings = [];
  if (plane.stalled) warnings.push({ text: '⚠ STALL — NOSE DOWN, THROTTLE UP', colour: '#ff5347' });
  if (plane.fuel <= 0) warnings.push({ text: '⚠ ENGINE OUT — GLIDE TO A RING OR THE STRIP', colour: '#ff5347' });
  else if (plane.fuel < 16) warnings.push({ text: 'LOW FUEL — BLUE RING REFUELS', colour: '#ffb347' });
  if (plane.hull < 30) warnings.push({ text: 'HULL CRITICAL — BLUE RING REPAIRS', colour: '#ff8a7a' });
  const groundClearance = plane.altitude - (plane.lastGroundHeight || 0);
  if (groundClearance < 22 && plane.verticalSpeed < -6 && mission.legIndex !== 4) {
    warnings.push({ text: '⚠ SINK RATE — PULL UP', colour: '#ff5347' });
  }
  if (state.stormAmount > 0.55) {
    warnings.push({ text: '⛈ SQUALL — GUSTS PUSHING YOU OFF LINE', colour: '#c8b8ff' });
  }
  warnings.slice(0, 2).forEach((w, i) => {
    const blink = 0.72 + 0.28 * Math.sin(time * 7);
    ctx.save();
    ctx.globalAlpha = blink;
    const y = 188 + i * 40;
    panel(ctx, VIEW.width / 2 - 270, y - 17, 540, 34, 10);
    label(ctx, w.text, VIEW.width / 2, y, 16.5, w.colour, 'center', 800);
    ctx.restore();
  });
}

function drawBanner(ctx, state) {
  // Screenshot staging (?shot=) never shows the leg banner: mid-fade it
  // ghosts across the cover and hides the runway on the landing shot.
  if (state.shotMode) return;
  const { mission, time } = state;
  const banner = mission.banner;
  if (!banner || time > banner.until) return;
  const age = time - banner.born;
  const alpha = clamp(Math.min(age / 0.35, (banner.until - time) / 0.5), 0, 1);
  const slide = (1 - clamp(age / 0.35, 0, 1)) * -26;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(0, slide);
  const y = 304;
  const grad = ctx.createLinearGradient(VIEW.width / 2 - 380, 0, VIEW.width / 2 + 380, 0);
  grad.addColorStop(0, 'rgba(20,12,44,0)');
  grad.addColorStop(0.18, 'rgba(20,12,44,0.78)');
  grad.addColorStop(0.82, 'rgba(20,12,44,0.78)');
  grad.addColorStop(1, 'rgba(20,12,44,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(VIEW.width / 2 - 400, y - 46, 800, 96);
  ctx.fillStyle = '#ffc93c';
  ctx.fillRect(VIEW.width / 2 - 300, y - 46, 600, 2.5);
  ctx.fillRect(VIEW.width / 2 - 300, y + 47, 600, 2.5);
  label(ctx, banner.title, VIEW.width / 2, y - 12, 34, '#fff3d6', 'center', 800);
  label(ctx, banner.sub, VIEW.width / 2, y + 24, 16.5, '#c8f4e2', 'center', 600);
  ctx.restore();
}

export function drawPopups(ctx, state) {
  const { mission, camera, time } = state;
  if (!camera) return;
  ctx.save();
  for (const popup of mission.popups) {
    const age = time - popup.born;
    const p = projectPoint(camera, popup.x, popup.z, popup.alt + age * 14);
    if (!p) continue;
    ctx.globalAlpha = clamp(1 - age / 2.4, 0, 1);
    ctx.font = `800 ${clamp(19 * p.scale + 13, 15, 30)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(16,8,36,0.8)';
    ctx.strokeText(popup.text, p.x, p.y);
    ctx.fillStyle = popup.colour;
    ctx.fillText(popup.text, p.x, p.y);
  }
  ctx.restore();
}

// Glidepath cue on final: two rows of PAPI-style lights + sink hint.
function drawLandingCue(ctx, state) {
  const { mission, plane, world } = state;
  if (mission.legIndex !== 4) return;
  const rw = world.runway;
  const distToThreshold = (rw.z - rw.length * 0.32) - plane.z;
  if (distToThreshold < -80 || distToThreshold > 2600) return;
  const ideal = rw.altitude + Math.max(0, distToThreshold) * Math.tan(0.061);
  const error = plane.altitude - ideal;
  const x = VIEW.width / 2;
  const y = VIEW.height - 118;
  panel(ctx, x - 210, y - 34, 420, 72, 14);
  label(ctx, 'GLIDEPATH', x, y - 18, 11, PALETTE.hudDim);
  // Four PAPI lights: 2 white + 2 red = on path.
  const whites = error > 26 ? 4 : error > 9 ? 3 : error > -9 ? 2 : error > -26 ? 1 : 0;
  for (let i = 0; i < 4; i++) {
    const lx = x - 66 + i * 44;
    const isWhite = i < whites;
    ctx.save();
    ctx.fillStyle = isWhite ? 'rgba(255,255,255,0.35)' : 'rgba(255,60,50,0.35)';
    ctx.beginPath(); ctx.arc(lx, y + 8, 15, 0, TAU); ctx.fill();
    ctx.fillStyle = isWhite ? '#ffffff' : '#ff3c32';
    ctx.beginPath(); ctx.arc(lx, y + 8, 8.5, 0, TAU); ctx.fill();
    ctx.restore();
  }
  const hint = error > 9 ? 'HIGH — EASE POWER OFF'
    : error < -9 ? 'LOW — ADD POWER' : 'ON PATH — GENTLE SINK';
  label(ctx, hint, x, y + 28, 13.5, Math.abs(error) <= 9 ? '#69f0ae' : '#ffb347', 'center', 800);
}

// ------------------------------------------------------------ master ---
export function drawHUD(ctx, state) {
  const { plane, mission } = state;
  const guide = guidance(state.world, mission, plane);
  drawCompass(ctx, plane, guide ? guide.bearing : null);
  drawMissionCard(ctx, state);
  drawScoreCard(ctx, state);
  drawMinimap(ctx, state);
  drawTape(ctx, {
    x: 26, y: 196, w: 104, h: 300,
    value: knots(plane.speed), step: 10, pxPerUnit: 2.5,
    title: 'AIRSPEED', unit: 'KNOTS', dangerBelow: 47, colour: '#8be9ff',
  });
  drawTape(ctx, {
    x: VIEW.width - 130, y: 250, w: 104, h: 232,
    value: feet(plane.altitude), step: 100, pxPerUnit: 0.42,
    title: 'ALTITUDE', unit: 'FEET', colour: '#ffd97a',
  });
  drawArtificialHorizon(ctx, plane);
  drawRightGauges(ctx, state);
  drawFlightPathMarker(ctx, state);
  drawWarnings(ctx, state);
  drawBanner(ctx, state);
  drawLandingCue(ctx, state);
  // Small print: controls reminder + mute state, bottom centre.
  label(ctx, '↑↓ pitch · ←→ bank · SHIFT/CTRL throttle · SPACE brake · X drop · P pause · M mute',
    VIEW.width / 2, VIEW.height - 18, 12.5, 'rgba(234,255,242,0.55)');
  if (state.muted) label(ctx, 'MUTED', VIEW.width - 52, VIEW.height - 18, 12, '#ffb347', 'right', 800);
}

// ------------------------------------------------------- title screen ---
export function drawTitle(ctx, state) {
  const { time, difficultyIndex, difficulties } = state;
  // Legibility scrim on the left where the text lives.
  const scrim = ctx.createLinearGradient(0, 0, VIEW.width * 0.72, 0);
  scrim.addColorStop(0, 'rgba(14,6,36,0.72)');
  scrim.addColorStop(1, 'rgba(14,6,36,0)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  ctx.save();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffc93c';
  ctx.font = `700 17px ${FONT}`;
  ctx.fillText('✦  ARCHIPELAGO COURIER GUILD  ✦', 64, 92);
  const titleGrad = ctx.createLinearGradient(0, 110, 0, 250);
  titleGrad.addColorStop(0, '#fff7e0');
  titleGrad.addColorStop(0.55, '#ffd97a');
  titleGrad.addColorStop(1, '#ff8a5c');
  ctx.fillStyle = titleGrad;
  ctx.font = `900 92px ${FONT}`;
  ctx.shadowColor = 'rgba(255,120,60,0.55)';
  ctx.shadowBlur = 26;
  ctx.fillText('SKYWARD', 60, 196);
  ctx.fillText('RELAY', 60, 288);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#c8f4e2';
  ctx.font = `600 20px ${FONT}`;
  ctx.fillText('Thread the rings. Skim the mail ship. Drop the cargo.', 64, 332);
  ctx.fillText('Brave the squall. Land her home before the light goes.', 64, 360);
  ctx.restore();

  // Difficulty selector cards.
  const cardY = 398;
  difficulties.forEach((diff, i) => {
    const x = 64 + i * 212;
    const selected = i === difficultyIndex;
    ctx.save();
    ctx.fillStyle = selected ? 'rgba(255,180,80,0.24)' : 'rgba(10,24,40,0.62)';
    ctx.strokeStyle = selected ? '#ffc93c' : 'rgba(140,255,205,0.35)';
    ctx.lineWidth = selected ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.roundRect(x, cardY, 196, 86, 14);
    ctx.fill();
    ctx.stroke();
    label(ctx, `${i + 1} · ${diff.name}`, x + 98, cardY + 26, 19,
      selected ? '#ffd97a' : PALETTE.hudInk, 'center', 800);
    label(ctx, diff.tagline, x + 98, cardY + 52, 11.5, PALETTE.hudDim, 'center', 600);
    label(ctx, `score ×${diff.scoreScale}`, x + 98, cardY + 71, 11.5, '#8be9ff', 'center', 700);
    ctx.restore();
  });

  // Controls card.
  const ctrlY = 510;
  panel(ctx, 64, ctrlY, 620, 168, 16);
  label(ctx, 'CONTROLS', 88, ctrlY + 26, 13, '#ffd97a', 'left', 800);
  CONTROLS_HELP.slice(0, 5).forEach((row, i) => {
    const y = ctrlY + 56 + i * 23;
    label(ctx, row[0], 88, y, 13.5, '#8be9ff', 'left', 800);
    label(ctx, row[1], 268, y, 13.5, PALETTE.hudInk, 'left', 600);
  });
  CONTROLS_HELP.slice(5).forEach((row, i) => {
    const y = ctrlY + 56 + i * 23;
    label(ctx, row[0], 452, y, 13.5, '#8be9ff', 'left', 800);
    label(ctx, row[1], 540, y, 13.5, PALETTE.hudInk, 'left', 600);
  });

  // Start prompt, pulsing.
  const pulse = 0.72 + 0.28 * Math.sin(time * 3.4);
  ctx.save();
  ctx.globalAlpha = pulse;
  label(ctx, '▶  PRESS ENTER TO FLY THE RELAY', 64, 700 - 8, 21, '#ffffff', 'left', 800);
  ctx.restore();
  label(ctx, '1 / 2 / 3 choose difficulty · ← → also works',
    470, 692, 13, 'rgba(234,255,242,0.6)', 'left', 600);
}

// --------------------------------------------------------- end screens ---
export function drawEndScreen(ctx, state) {
  const { world, mission, plane, time } = state;
  const summary = relaySummary(world, mission, plane);
  ctx.save();
  ctx.fillStyle = plane.crashed ? 'rgba(24,6,18,0.62)' : 'rgba(10,10,38,0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const cardW = 640;
  const cardH = 560;
  const x = VIEW.width / 2 - cardW / 2;
  const y = VIEW.height / 2 - cardH / 2;
  panel(ctx, x, y, cardW, cardH, 22);
  ctx.strokeStyle = plane.crashed ? 'rgba(255,83,71,0.6)' : 'rgba(255,201,60,0.65)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(x, y, cardW, cardH, 22);
  ctx.stroke();

  label(ctx, plane.crashed ? '✕' : '✦', VIEW.width / 2, y + 52, 34,
    plane.crashed ? '#ff5347' : '#ffc93c', 'center', 900);
  label(ctx, summary.title, VIEW.width / 2, y + 102, 42, '#fff3d6', 'center', 900);
  if (plane.crashed) {
    label(ctx, plane.crashReason, VIEW.width / 2, y + 140, 17, '#ff9a8a', 'center', 600);
  } else if (mission.landingResult) {
    label(ctx, `Landing grade ${mission.landingResult.grade} — ${mission.landingResult.label}`,
      VIEW.width / 2, y + 140, 17, '#c8f4e2', 'center', 600);
  }
  label(ctx, formatScore(summary.score), VIEW.width / 2, y + 196, 58, '#ffffff', 'center', 900);
  label(ctx, `POINTS · ${state.difficulty.name} ×${state.difficulty.scoreScale}`,
    VIEW.width / 2, y + 230, 13, PALETTE.hudDim);

  const rows = [
    ['Relay time', formatClock(summary.time)],
    ['Golden rings', `${summary.rings}  (${summary.centreHits} dead centre)`],
    ['Near misses', String(summary.nearMisses)],
    ['Best combo', `×${summary.bestCombo.toFixed(2).replace(/0$/, '')}`],
    ['Cargo', summary.cargo],
    ['Fuel / hull left', `${summary.fuelLeft} gal / ${summary.hullLeft}%`],
  ];
  rows.forEach((row, i) => {
    const ry = y + 272 + i * 34;
    label(ctx, row[0], x + 70, ry, 16, PALETTE.hudDim, 'left', 600);
    label(ctx, row[1], x + cardW - 70, ry, 16, PALETTE.hudInk, 'right', 800);
  });
  // Per-leg scores.
  label(ctx, LEGS.map((leg, i) => `L${i + 1} ${formatScore(summary.legScores[i])}`).join('   ·   '),
    VIEW.width / 2, y + 272 + rows.length * 34 + 6, 13.5, '#8be9ff', 'center', 700);

  const pulse = 0.72 + 0.28 * Math.sin(time * 3.4);
  ctx.globalAlpha = pulse;
  label(ctx, 'PRESS R OR ENTER TO FLY AGAIN', VIEW.width / 2, y + cardH - 34, 18, '#ffd97a', 'center', 800);
  ctx.restore();
}

export function drawPause(ctx, state) {
  ctx.save();
  ctx.fillStyle = 'rgba(10,6,30,0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  label(ctx, '❚❚ PAUSED', VIEW.width / 2, VIEW.height / 2 - 40, 52, '#fff3d6', 'center', 900);
  label(ctx, 'The sunset waits for no courier — but it will wait for you.',
    VIEW.width / 2, VIEW.height / 2 + 4, 17, '#c8f4e2', 'center', 600);
  label(ctx, 'P resume · R restart · M mute', VIEW.width / 2, VIEW.height / 2 + 44, 15,
    PALETTE.hudDim, 'center', 700);
  void state;
  ctx.restore();
}

// Mini plane for the title composition is drawn by main via drawPlane;
// re-exported here so hud consumers need one import for screens.
export { drawPlane };
