// render-plane.js — the courier aeroplane herself, drawn in screen space
// at the chase-camera position: banking, pitching, propeller blur, nav
// lights, contrails and speed lines. Also the falling cargo crate and
// its aiming reticle.

import { VIEW, clamp, TAU } from './config.js';
import { projectPoint } from './render-sky.js';

// Where the plane sits on screen: centre-low, drifting opposite the bank
// and with pitch so the world appears to move around her.
export function planeScreenPos(plane, time) {
  const bob = Math.sin(time * 2.1) * 3 + Math.sin(time * 5.7) * 1.2;
  return {
    x: VIEW.width / 2 - plane.bank * 46,
    y: VIEW.height * 0.66 - plane.pitch * 90 + bob,
  };
}

// Soft shadow on sea/terrain below — the pilot's best height cue.
export function drawPlaneShadow(ctx, cam, plane) {
  const groundAlt = plane.lastGroundHeight || 0;
  const p = projectPoint(cam, plane.x, plane.z, groundAlt);
  if (!p) return;
  const heightAbove = clamp(plane.altitude - groundAlt, 0, 260);
  const fade = clamp(1 - heightAbove / 260, 0.06, 0.55);
  const w = clamp(46 * p.scale * (1 + heightAbove / 300), 8, 150);
  ctx.save();
  ctx.fillStyle = `rgba(6,10,30,${fade})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, w, w * 0.22, 0, 0, TAU);
  ctx.fill();
  // Wing bar inside the blob so it reads as an aeroplane, not a stain.
  ctx.fillStyle = `rgba(6,10,30,${fade * 0.9})`;
  ctx.fillRect(p.x - w * 1.25, p.y - w * 0.07, w * 2.5, w * 0.14);
  ctx.restore();
}

// Contrail puffs + boost streaks, managed as a tiny particle pool that
// main.js steps and this module draws.
export function createParticles() {
  return { list: [] };
}

export function emitContrail(particles, plane, dt) {
  const rate = plane.boostGlow > 0.4 ? 90 : 34;
  particles.acc = (particles.acc || 0) + rate * dt;
  while (particles.acc >= 1) {
    particles.acc -= 1;
    const side = Math.random() < 0.5 ? -1 : 1;
    particles.list.push({
      x: plane.x + Math.cos(plane.heading) * side * 9 - Math.sin(plane.heading) * 6,
      z: plane.z - Math.sin(plane.heading) * side * 9 - Math.cos(plane.heading) * 6,
      alt: plane.altitude - 0.5,
      born: performance.now() / 1000,
      life: 1.5 + Math.random() * 0.8,
      size: 1.6 + Math.random() * 1.8,
      boost: plane.boostGlow > 0.4,
    });
  }
  if (particles.list.length > 420) {
    particles.list.splice(0, particles.list.length - 420);
  }
}

export function drawParticles(ctx, cam, particles, now) {
  ctx.save();
  particles.list = particles.list.filter((pt) => now - pt.born < pt.life);
  for (const pt of particles.list) {
    const age = (now - pt.born) / pt.life;
    const p = projectPoint(cam, pt.x, pt.z, pt.alt);
    if (!p) continue;
    const r = clamp(pt.size * p.scale * (0.6 + age * 2.2), 1, 42);
    ctx.globalAlpha = (1 - age) * (pt.boost ? 0.34 : 0.2);
    ctx.fillStyle = pt.boost ? '#ffd9a0' : '#ffe4ee';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

export function drawSpeedLines(ctx, plane, time) {
  const intensity = clamp((plane.speed - 62) / 34, 0, 1) * 0.5 + plane.boostGlow * 0.4;
  if (intensity <= 0.03) return;
  ctx.save();
  ctx.strokeStyle = `rgba(255,240,220,${0.4 * intensity})`;
  ctx.lineWidth = 2;
  const cx = VIEW.width / 2;
  const cy = VIEW.height * 0.52;
  for (let i = 0; i < 26; i++) {
    const ang = (i / 26) * TAU + Math.sin(i * 7.3) * 0.2;
    const phase = ((time * 2.6 + i * 0.37) % 1);
    const r0 = 190 + phase * 420;
    const len = 40 + phase * 130;
    ctx.globalAlpha = intensity * (1 - phase) * 0.8;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0 * 0.72);
    ctx.lineTo(cx + Math.cos(ang) * (r0 + len), cy + Math.sin(ang) * (r0 + len) * 0.72);
    ctx.stroke();
  }
  ctx.restore();
}

// The hero: a cream-and-coral high-wing courier, seen from behind-above.
// Every part moves with bank/pitch so she feels flown, not pasted.
export function drawPlane(ctx, plane, time, opts = {}) {
  const pos = opts.pos || planeScreenPos(plane, time);
  const scale = opts.scale || 1;
  const bank = plane.bank;
  const pitch = plane.pitch;
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(bank * 0.82);
  ctx.scale(scale, scale * (1 - Math.abs(pitch) * 0.16));
  ctx.translate(0, pitch * 26);

  const fuselage = '#fdf3e0';
  const coral = '#ff6b4a';
  const coralDark = '#d94f30';
  const teal = '#177e89';
  const ink = '#26324e';

  // Tailplane + fin (drawn first, they sit behind the fuselage visually
  // from this angle because they are closest to camera at the bottom).
  ctx.fillStyle = coral;
  ctx.beginPath();
  ctx.moveTo(-58, 44);
  ctx.quadraticCurveTo(-30, 30, -8, 36);
  ctx.lineTo(8, 36);
  ctx.quadraticCurveTo(30, 30, 58, 44);
  ctx.quadraticCurveTo(30, 54, 0, 52);
  ctx.quadraticCurveTo(-30, 54, -58, 44);
  ctx.fill();
  ctx.fillStyle = coralDark;
  ctx.beginPath();
  ctx.moveTo(-7, 52);
  ctx.quadraticCurveTo(-6, 6, 0, -6);
  ctx.quadraticCurveTo(6, 6, 7, 52);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff7e8';
  ctx.font = '800 13px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SR', 0, 34);

  // Main wing: long, slightly dihedral, coral tips. Banking foreshortens
  // the down-going wing via the parent rotation already.
  const wingY = -16 - pitch * 10;
  const wingGrad = ctx.createLinearGradient(-215, 0, 215, 0);
  wingGrad.addColorStop(0, coralDark);
  wingGrad.addColorStop(0.14, fuselage);
  wingGrad.addColorStop(0.5, '#fffaf0');
  wingGrad.addColorStop(0.86, fuselage);
  wingGrad.addColorStop(1, coralDark);
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-218, wingY + 16);
  ctx.quadraticCurveTo(-150, wingY - 8, -40, wingY - 12);
  ctx.lineTo(40, wingY - 12);
  ctx.quadraticCurveTo(150, wingY - 8, 218, wingY + 16);
  ctx.quadraticCurveTo(150, wingY + 26, 40, wingY + 22);
  ctx.lineTo(-40, wingY + 22);
  ctx.quadraticCurveTo(-150, wingY + 26, -218, wingY + 16);
  ctx.fill();
  // Aileron hinge lines + registration stripes.
  ctx.strokeStyle = 'rgba(38,50,78,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-205, wingY + 12);
  ctx.quadraticCurveTo(-120, wingY + 16, -46, wingY + 14);
  ctx.moveTo(205, wingY + 12);
  ctx.quadraticCurveTo(120, wingY + 16, 46, wingY + 14);
  ctx.stroke();
  ctx.fillStyle = teal;
  ctx.fillRect(-176, wingY - 2, 34, 7);
  ctx.fillRect(142, wingY - 2, 34, 7);

  // Fuselage: tapered teardrop from spinner (top) to tail (bottom).
  const bodyGrad = ctx.createLinearGradient(-34, 0, 34, 0);
  bodyGrad.addColorStop(0, '#e8d9bd');
  bodyGrad.addColorStop(0.32, fuselage);
  bodyGrad.addColorStop(0.55, '#fffdf6');
  bodyGrad.addColorStop(1, '#dcc7a4');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(0, -96);
  ctx.bezierCurveTo(26, -88, 34, -52, 32, -14);
  ctx.bezierCurveTo(30, 22, 16, 48, 0, 58);
  ctx.bezierCurveTo(-16, 48, -30, 22, -32, -14);
  ctx.bezierCurveTo(-34, -52, -26, -88, 0, -96);
  ctx.fill();
  // Coral cheatline down the spine.
  ctx.strokeStyle = coral;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(0, -78);
  ctx.quadraticCurveTo(3, -20, 0, 44);
  ctx.stroke();
  ctx.strokeStyle = teal;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, -78);
  ctx.quadraticCurveTo(-3, -20, 0, 44);
  ctx.stroke();

  // Cargo pod under the belly (Leg 3's crate rides here until dropped).
  if (opts.cargoAboard) {
    ctx.fillStyle = '#8a5a33';
    ctx.fillRect(-15, 6, 30, 24);
    ctx.strokeStyle = '#5e3c20';
    ctx.lineWidth = 2;
    ctx.strokeRect(-15, 6, 30, 24);
    ctx.beginPath();
    ctx.moveTo(-15, 6); ctx.lineTo(15, 30);
    ctx.moveTo(15, 6); ctx.lineTo(-15, 30);
    ctx.stroke();
    ctx.fillStyle = '#ffd97a';
    ctx.font = '800 10px Trebuchet MS, sans-serif';
    ctx.fillText('MAIL', 0, 21);
  }

  // Cockpit glass with sunset reflection and a pilot silhouette.
  const glass = ctx.createLinearGradient(0, -72, 0, -26);
  glass.addColorStop(0, '#bfe9ff');
  glass.addColorStop(0.45, '#3d7ea6');
  glass.addColorStop(1, '#173d57');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(0, -48, 21, 27, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = 'rgba(20,26,44,0.85)';
  ctx.beginPath();
  ctx.arc(0, -52, 8.5, 0, TAU);          // helmet
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, -36, 11, 8, 0, 0, TAU); // shoulders
  ctx.fill();
  ctx.fillStyle = coral;
  ctx.beginPath();
  ctx.arc(0, -55, 8.5, Math.PI, TAU);    // helmet cap
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-13, -66);
  ctx.quadraticCurveTo(-6, -52, -11, -38);
  ctx.stroke();

  // Engine cowling + exhausts.
  ctx.fillStyle = teal;
  ctx.beginPath();
  ctx.ellipse(0, -86, 19, 15, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#0f5a63';
  ctx.beginPath();
  ctx.ellipse(-11, -80, 5, 8, 0.4, 0, TAU);
  ctx.ellipse(11, -80, 5, 8, -0.4, 0, TAU);
  ctx.fill();

  // Propeller: translucent blur disc + two blade ghosts + spinner.
  const propY = -98;
  const blur = clamp(0.16 + plane.throttle * 0.3, 0.16, 0.46);
  ctx.fillStyle = `rgba(240,244,255,${blur})`;
  ctx.beginPath();
  ctx.ellipse(0, propY, 66, 13, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = `rgba(255,255,255,${blur + 0.18})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, propY, 66, 13, 0, 0, TAU);
  ctx.stroke();
  for (let i = 0; i < 2; i++) {
    const ang = plane.propAngle + i * Math.PI;
    const bx = Math.cos(ang) * 60;
    const by = Math.sin(ang) * 11;
    ctx.strokeStyle = 'rgba(38,50,78,0.55)';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-bx, propY - by);
    ctx.lineTo(bx, propY + by);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  ctx.fillStyle = coral;
  ctx.beginPath();
  ctx.ellipse(0, propY, 9, 12, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#fff3e0';
  ctx.beginPath();
  ctx.ellipse(-2.5, propY - 4, 3, 4.5, -0.4, 0, TAU);
  ctx.fill();

  // Fixed gear with wheel spats — always down, courier style.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(side * 18, 18);
    ctx.lineTo(side * 34, 44);
    ctx.stroke();
    ctx.fillStyle = coral;
    ctx.beginPath();
    ctx.ellipse(side * 36, 48, 10, 14, side * 0.16, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1c2438';
    ctx.beginPath();
    ctx.ellipse(side * 36, 56, 7, 8, 0, 0, TAU);
    ctx.fill();
  }

  // Navigation lights: red left, green right, white strobe on the tail.
  const blink = Math.sin(time * 6) > 0.55;
  drawNavLight(ctx, -216, wingY + 14, '#ff3b30', blink ? 1 : 0.45);
  drawNavLight(ctx, 216, wingY + 14, '#2ee66b', blink ? 1 : 0.45);
  if (Math.sin(time * 9) > 0.86) drawNavLight(ctx, 0, 54, '#ffffff', 1);

  // Damage smoke when the hull is hurting.
  if (plane.hull < 45 && !opts.hideSmoke) {
    const density = (45 - plane.hull) / 45;
    for (let i = 0; i < 7; i++) {
      const t = ((time * 1.7 + i / 7) % 1);
      ctx.globalAlpha = (1 - t) * 0.4 * density;
      ctx.fillStyle = plane.hull < 22 ? '#3a3a44' : '#8b8fa3';
      ctx.beginPath();
      ctx.arc(Math.sin(i * 5 + time * 3) * 8 * t, -84 + t * 90, 5 + t * 17, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

function drawNavLight(ctx, x, y, colour, strength) {
  ctx.save();
  ctx.globalAlpha = 0.35 * strength;
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x, y, 13, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = strength;
  ctx.beginPath();
  ctx.arc(x, y, 4.6, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x - 1.2, y - 1.2, 1.6, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// Falling cargo crate with a little parachute once it slows.
export function drawCargoCrate(ctx, cam, crate) {
  const p = projectPoint(cam, crate.x, crate.z, crate.alt);
  if (!p) return;
  const s = clamp(p.scale, 0.08, 3.2);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(crate.spin);
  if (crate.chuteOpen) {
    ctx.fillStyle = '#ff8a5c';
    ctx.beginPath();
    ctx.arc(0, -16 * s, 17 * s, Math.PI, TAU);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,244,220,0.85)';
    ctx.lineWidth = Math.max(1, s);
    ctx.beginPath();
    ctx.moveTo(-16 * s, -16 * s); ctx.lineTo(0, 0);
    ctx.moveTo(16 * s, -16 * s); ctx.lineTo(0, 0);
    ctx.moveTo(0, -20 * s); ctx.lineTo(0, 0);
    ctx.stroke();
  }
  ctx.fillStyle = '#8a5a33';
  ctx.fillRect(-8 * s, -6 * s, 16 * s, 14 * s);
  ctx.strokeStyle = '#5e3c20';
  ctx.lineWidth = Math.max(1, 1.6 * s);
  ctx.strokeRect(-8 * s, -6 * s, 16 * s, 14 * s);
  ctx.beginPath();
  ctx.moveTo(-8 * s, -6 * s); ctx.lineTo(8 * s, 8 * s);
  ctx.moveTo(8 * s, -6 * s); ctx.lineTo(-8 * s, 8 * s);
  ctx.stroke();
  ctx.restore();
}

// Predicted-impact reticle on the water during the cargo leg.
export function drawCargoReticle(ctx, cam, predicted, onTarget) {
  const p = projectPoint(cam, predicted.x, predicted.z, 1);
  if (!p) return;
  const r = clamp(26 * p.scale, 12, 90);
  ctx.save();
  ctx.strokeStyle = onTarget ? '#69f0ae' : 'rgba(255,217,122,0.9)';
  ctx.lineWidth = 3;
  ctx.setLineDash([9, 7]);
  ctx.lineDashOffset = -performance.now() / 28;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, r, r * 0.34, 0, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(p.x - r * 0.4, p.y);
  ctx.lineTo(p.x + r * 0.4, p.y);
  ctx.moveTo(p.x, p.y - r * 0.2);
  ctx.lineTo(p.x, p.y + r * 0.2);
  ctx.stroke();
  ctx.fillStyle = onTarget ? '#69f0ae' : '#ffd97a';
  ctx.font = '800 13px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(onTarget ? 'DROP! (X)' : 'IMPACT', p.x, p.y - r * 0.34 - 10);
  ctx.restore();
}
