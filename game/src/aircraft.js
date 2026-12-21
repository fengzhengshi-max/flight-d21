// aircraft.js — the Emberwing herself, drawn in screen space for the chase
// view (cream and ember-orange livery, spinning prop, flexing wings, blinking
// nav lights), her ground shadow, and the lit cockpit for the pilot's view.

import { clamp, lerp, terrainHeight } from './world.js';

const CREAM = '#f3e7cf';
const CREAM_SHADE = '#d9c8a6';
const EMBER = '#e85d26';
const EMBER_DARK = '#b83f14';
const INK = '#26303e';

function poly(ctx, pts, fill) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

// Soft blob shadow on the ground: your best altimeter on final approach.
export function drawPlaneShadow(renderer, plane) {
  const groundY = Math.max(terrainHeight(plane.x, plane.z), 0);
  const heightAbove = plane.y - groundY;
  if (heightAbove > 420) return;
  const p = renderer.project(plane.x, groundY + 0.6, plane.z);
  if (!p) return;
  const { ctx } = renderer;
  const r = clamp(11 * p.scale, 3, 90);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(-plane.heading + renderer.cam.heading);
  ctx.globalAlpha = clamp(0.42 - heightAbove / 900, 0.05, 0.42);
  ctx.fillStyle = '#0a1420';
  ctx.beginPath(); ctx.ellipse(0, 0, r * 1.5, r * 0.42, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, 0, r * 0.34, r * 1.05, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.globalAlpha = 1;
}

// Chase view: the plane rides low-centre, rolling harder than the camera so
// banking reads instantly, pitching against the horizon.
export function drawChasePlane(ctx, W, H, plane, input, time) {
  const u = Math.min(H / 720, W / 1024);      // design unit, 1 at 1280x720
  const span = 272 * u;                       // half-span in px
  const cx = W / 2;
  const cy = H * 0.585 - plane.pitch * 46 * u + Math.sin(time * 2.1) * 1.6 * u;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll * 0.58);
  const flex = clamp((plane.gForce - 1) * 14, -6, 26) * u; // wingtips bend under load
  const pitchSquash = 1 - Math.abs(plane.pitch) * 0.22;
  ctx.scale(1, pitchSquash);
  const X = (v) => v * span;
  const Y = (v) => v * span;

  // wingtip vortices when she is pulling
  if (plane.gForce > 1.55 && plane.airborne) {
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 3 * u;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(X(side * 0.99), Y(0.1) - flex);
      ctx.quadraticCurveTo(X(side * 1.04), Y(0.42), X(side * 0.9), Y(0.78));
      ctx.stroke();
    }
  }

  // main wing, swept with dihedral; ember tips and a cream cheatline
  for (const side of [-1, 1]) {
    const tipY = Y(-0.015) - flex;
    poly(ctx, [
      [X(side * 0.07), Y(-0.055)], [X(side * 0.99), tipY],
      [X(side * 1.0), tipY + Y(0.075)], [X(side * 0.07), Y(0.14)],
    ], side < 0 ? CREAM_SHADE : CREAM);
    // ember tip cap
    poly(ctx, [
      [X(side * 0.82), lerp(Y(-0.055), tipY, 0.82)], [X(side * 0.99), tipY],
      [X(side * 1.0), tipY + Y(0.075)], [X(side * 0.82), lerp(Y(0.14), tipY + Y(0.075), 0.82)],
    ], EMBER);
    // aileron, deflecting against the roll input
    const ail = input.roll * side * Y(0.045);
    poly(ctx, [
      [X(side * 0.55), lerp(Y(0.14), tipY + Y(0.075), 0.55)],
      [X(side * 0.8), lerp(Y(0.14), tipY + Y(0.075), 0.8)],
      [X(side * 0.8), lerp(Y(0.14), tipY + Y(0.075), 0.8) + Y(0.035) + ail],
      [X(side * 0.55), lerp(Y(0.14), tipY + Y(0.075), 0.55) + Y(0.045) + ail * 0.6],
    ], side < 0 ? '#c9b48c' : '#e2d2ae');
    // roundel
    ctx.beginPath();
    ctx.ellipse(X(side * 0.62), lerp(Y(0.02), tipY + Y(0.03), 0.62), X(0.085), Y(0.05), side * 0.06, 0, Math.PI * 2);
    ctx.fillStyle = EMBER_DARK; ctx.fill();
    ctx.beginPath();
    ctx.ellipse(X(side * 0.62), lerp(Y(0.02), tipY + Y(0.03), 0.62), X(0.045), Y(0.027), side * 0.06, 0, Math.PI * 2);
    ctx.fillStyle = '#274a7d'; ctx.fill();
    ctx.beginPath();
    ctx.ellipse(X(side * 0.62), lerp(Y(0.02), tipY + Y(0.03), 0.62), X(0.018), Y(0.011), side * 0.06, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd98a'; ctx.fill();
  }

  // tailplane
  for (const side of [-1, 1]) {
    poly(ctx, [
      [X(side * 0.045), Y(0.3)], [X(side * 0.4), Y(0.345)],
      [X(side * 0.405), Y(0.4)], [X(side * 0.045), Y(0.415)],
    ], side < 0 ? CREAM_SHADE : CREAM);
    poly(ctx, [
      [X(side * 0.31), Y(0.338)], [X(side * 0.4), Y(0.345)],
      [X(side * 0.405), Y(0.4)], [X(side * 0.31), Y(0.398)],
    ], EMBER);
  }

  // fuselage: a tapered spine from tail (near, low) to nose (far, high)
  const bodyGrad = ctx.createLinearGradient(X(-0.13), 0, X(0.13), 0);
  bodyGrad.addColorStop(0, '#c9b48c');
  bodyGrad.addColorStop(0.42, CREAM);
  bodyGrad.addColorStop(0.58, '#fff8e6');
  bodyGrad.addColorStop(1, '#d9c8a6');
  ctx.beginPath();
  ctx.moveTo(X(-0.052), Y(-0.34));
  ctx.bezierCurveTo(X(-0.115), Y(-0.18), X(-0.13), Y(0.08), X(-0.085), Y(0.34));
  ctx.quadraticCurveTo(0, Y(0.47), X(0.085), Y(0.34));
  ctx.bezierCurveTo(X(0.13), Y(0.08), X(0.115), Y(-0.18), X(0.052), Y(-0.34));
  ctx.quadraticCurveTo(0, Y(-0.4), X(-0.052), Y(-0.34));
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  // ember cheatline along the spine
  ctx.beginPath();
  ctx.moveTo(X(-0.028), Y(-0.3));
  ctx.bezierCurveTo(X(-0.05), Y(-0.05), X(-0.045), Y(0.2), X(-0.02), Y(0.4));
  ctx.lineTo(X(0.02), Y(0.4));
  ctx.bezierCurveTo(X(0.045), Y(0.2), X(0.05), Y(-0.05), X(0.028), Y(-0.3));
  ctx.closePath();
  ctx.fillStyle = 'rgba(232,93,38,0.9)';
  ctx.fill();

  // fin and rudder, kicking with the roll input
  const rudder = input.roll * X(0.035);
  poly(ctx, [
    [X(-0.018), Y(0.42)], [X(-0.02), Y(0.1)], [X(0.012), Y(0.045)],
    [X(0.05) + rudder, Y(0.16)], [X(0.055) + rudder, Y(0.42)],
  ], EMBER);
  poly(ctx, [
    [X(-0.02), Y(0.14)], [X(0.012), Y(0.045)], [X(0.038) + rudder * 0.6, Y(0.12)], [X(0.02), Y(0.18)],
  ], '#fff6e0');

  // canopy with a pilot inside and a sky reflection
  const canopyGrad = ctx.createLinearGradient(0, Y(-0.2), 0, Y(0.1));
  canopyGrad.addColorStop(0, '#9fd4e8');
  canopyGrad.addColorStop(0.55, '#3d6a8a');
  canopyGrad.addColorStop(1, '#22384c');
  ctx.beginPath();
  ctx.moveTo(0, Y(-0.21));
  ctx.bezierCurveTo(X(0.075), Y(-0.16), X(0.085), Y(0.02), X(0.055), Y(0.12));
  ctx.quadraticCurveTo(0, Y(0.17), X(-0.055), Y(0.12));
  ctx.bezierCurveTo(X(-0.085), Y(0.02), X(-0.075), Y(-0.16), 0, Y(-0.21));
  ctx.fillStyle = canopyGrad;
  ctx.fill();
  ctx.beginPath(); // pilot's helmet
  ctx.arc(0, Y(0.015), X(0.034), 0, Math.PI * 2);
  ctx.fillStyle = '#5a3a28'; ctx.fill();
  ctx.beginPath(); // reflection streak
  ctx.ellipse(X(-0.03), Y(-0.09), X(0.02), Y(0.085), 0.25, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fill();

  // exhaust stubs
  ctx.fillStyle = INK;
  ctx.fillRect(X(-0.125), Y(-0.16), X(0.03), Y(0.07));
  ctx.fillRect(X(0.095), Y(-0.16), X(0.03), Y(0.07));

  // propeller: a translucent disc, two blurred blades, ember spinner
  const propY = Y(-0.385);
  const blur = clamp(plane.rpm, 0.06, 1);
  ctx.beginPath();
  ctx.ellipse(0, propY, X(0.31), Y(0.04), 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(30,34,44,${0.06 + blur * 0.15})`;
  ctx.fill();
  ctx.strokeStyle = `rgba(240,230,210,${0.18 + blur * 0.3})`;
  ctx.lineWidth = 2 * u;
  ctx.beginPath();
  ctx.ellipse(0, propY, X(0.31), Y(0.04), 0, Math.PI * 0.08, Math.PI * 0.92);
  ctx.stroke();
  const bladeA = time * (6 + plane.rpm * 46);
  ctx.save();
  ctx.translate(0, propY);
  ctx.rotate(Math.sin(bladeA) * 0.16);
  ctx.fillStyle = `rgba(38,42,52,${0.75 - blur * 0.45})`;
  ctx.beginPath(); ctx.ellipse(X(-0.19), 0, X(0.18), Y(0.026), -0.1, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(X(0.19), 0, X(0.18), Y(0.026), 0.1, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.ellipse(0, propY, X(0.045), Y(0.038), 0, 0, Math.PI * 2);
  ctx.fillStyle = EMBER; ctx.fill();

  // landing gear
  if (plane.gearDown) {
    ctx.strokeStyle = '#4a4238';
    ctx.lineWidth = 5 * u;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(X(side * 0.3), Y(0.13));
      ctx.lineTo(X(side * 0.34), Y(0.3));
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(X(side * 0.34), Y(0.335), X(0.045), Y(0.055), 0, 0, Math.PI * 2);
      ctx.fillStyle = '#1d2129'; ctx.fill();
      ctx.beginPath();
      ctx.ellipse(X(side * 0.34), Y(0.335), X(0.02), Y(0.026), 0, 0, Math.PI * 2);
      ctx.fillStyle = '#9aa4ae'; ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(0, Y(0.42)); ctx.lineTo(0, Y(0.52)); ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, Y(0.545), X(0.026), Y(0.034), 0, 0, Math.PI * 2);
    ctx.fillStyle = '#1d2129'; ctx.fill();
  }

  // nav lights: red port, green starboard, white tail strobe
  const blink = (time % 1.4) < 0.12;
  const lampDot = (x, y, color, r) => {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill();
  };
  lampDot(X(-0.995), Y(0.02) - flex, '#ff3b30', 4.2 * u);
  lampDot(X(0.995), Y(0.02) - flex, '#2ee66b', 4.2 * u);
  if (blink) lampDot(0, Y(0.45), '#ffffff', 5.5 * u);

  ctx.restore();
}

// --- cockpit -----------------------------------------------------------------
function gauge(ctx, x, y, r, label, needleAngle, ticks, valueText, dangerFrom = null) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#141a24'; ctx.fill();
  ctx.lineWidth = r * 0.07; ctx.strokeStyle = '#3d4756'; ctx.stroke();
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
  for (let i = 0; i <= ticks; i++) {
    const a = a0 + (i / ticks) * (a1 - a0);
    const inner = i % 2 ? r * 0.8 : r * 0.72;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner);
    ctx.lineTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9);
    ctx.strokeStyle = dangerFrom !== null && i / ticks >= dangerFrom ? '#ff5a44' : '#ffd98a';
    ctx.lineWidth = r * 0.045;
    ctx.stroke();
  }
  const na = a0 + clamp(needleAngle, 0, 1) * (a1 - a0);
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(na) * r * 0.18, y - Math.sin(na) * r * 0.18);
  ctx.lineTo(x + Math.cos(na) * r * 0.78, y + Math.sin(na) * r * 0.78);
  ctx.strokeStyle = '#fff3d0'; ctx.lineWidth = r * 0.07; ctx.lineCap = 'round'; ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, r * 0.1, 0, Math.PI * 2);
  ctx.fillStyle = EMBER; ctx.fill();
  ctx.font = `600 ${r * 0.3}px "Avenir Next", "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,217,138,0.9)';
  ctx.fillText(label, x, y + r * 0.52);
  if (valueText) {
    ctx.font = `700 ${r * 0.34}px "Avenir Next", "Segoe UI", sans-serif`;
    ctx.fillStyle = '#fff6e0';
    ctx.fillText(valueText, x, y - r * 0.34);
  }
}

export function drawCockpit(ctx, W, H, plane, input, time) {
  const u = Math.min(H / 720, W / 1024);
  // canopy frame pillars and top arch
  ctx.fillStyle = '#232b36';
  poly(ctx, [[0, H], [0, H * 0.34], [W * 0.055, H * 0.1], [W * 0.115, H * 0.1], [W * 0.075, H]], '#232b36');
  poly(ctx, [[W, H], [W, H * 0.34], [W * 0.945, H * 0.1], [W * 0.885, H * 0.1], [W * 0.925, H]], '#232b36');
  ctx.beginPath();
  ctx.moveTo(0, H * 0.1);
  ctx.quadraticCurveTo(W / 2, -H * 0.06, W, H * 0.1);
  ctx.lineTo(W, 0); ctx.lineTo(0, 0);
  ctx.closePath(); ctx.fillStyle = '#232b36'; ctx.fill();
  // nose cowl ahead, ember spinner at its tip
  poly(ctx, [
    [W * 0.4, H * 0.72], [W * 0.485, H * 0.565], [W * 0.515, H * 0.565], [W * 0.6, H * 0.72],
  ], '#e9dcbc');
  ctx.beginPath();
  ctx.ellipse(W / 2, H * 0.562, 26 * u, 7 * u, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(30,34,44,${0.16 + plane.rpm * 0.2})`; ctx.fill();

  // glareshield and panel
  ctx.beginPath();
  ctx.moveTo(W * 0.06, H);
  ctx.lineTo(W * 0.06, H * 0.78);
  ctx.quadraticCurveTo(W / 2, H * 0.665, W * 0.94, H * 0.78);
  ctx.lineTo(W * 0.94, H);
  ctx.closePath();
  const panelGrad = ctx.createLinearGradient(0, H * 0.68, 0, H);
  panelGrad.addColorStop(0, '#39424f');
  panelGrad.addColorStop(0.14, '#272f3a');
  panelGrad.addColorStop(1, '#171d26');
  ctx.fillStyle = panelGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.35)';
  ctx.lineWidth = 2 * u;
  ctx.beginPath();
  ctx.moveTo(W * 0.06, H * 0.78);
  ctx.quadraticCurveTo(W / 2, H * 0.665, W * 0.94, H * 0.78);
  ctx.stroke();

  const gy = H * 0.865, gr = 52 * u, gap = 128 * u;
  const startX = W / 2 - gap * 2.5;
  gauge(ctx, startX, gy, gr, 'KM/H', plane.speed * 3.6 / 420, 10, String(Math.round(plane.speed * 3.6)), 0.86);
  // artificial horizon
  const ax = startX + gap;
  ctx.save();
  ctx.beginPath(); ctx.arc(ax, gy, gr, 0, Math.PI * 2); ctx.clip();
  ctx.translate(ax, gy);
  ctx.rotate(-plane.roll);
  const pitchPx = plane.pitch * gr * 1.15;
  ctx.fillStyle = '#5b93c4'; ctx.fillRect(-gr * 1.4, -gr * 1.4 + pitchPx, gr * 2.8, gr * 1.4);
  ctx.fillStyle = '#8a5c36'; ctx.fillRect(-gr * 1.4, pitchPx, gr * 2.8, gr * 1.4);
  ctx.fillStyle = '#fff6e0'; ctx.fillRect(-gr * 1.4, pitchPx - 1.5, gr * 2.8, 3);
  ctx.restore();
  ctx.beginPath(); ctx.arc(ax, gy, gr, 0, Math.PI * 2);
  ctx.lineWidth = gr * 0.07; ctx.strokeStyle = '#3d4756'; ctx.stroke();
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 3.4 * u; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ax - gr * 0.55, gy); ctx.lineTo(ax - gr * 0.18, gy); ctx.lineTo(ax, gy + gr * 0.16);
  ctx.lineTo(ax + gr * 0.18, gy); ctx.lineTo(ax + gr * 0.55, gy);
  ctx.stroke();
  ctx.font = `600 ${gr * 0.3}px "Avenir Next", "Segoe UI", sans-serif`;
  ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,217,138,0.9)';
  ctx.fillText('HORIZON', ax, gy + gr * 0.52);
  gauge(ctx, startX + gap * 2, gy, gr, 'ALT M', clamp(plane.y / 1200, 0, 1), 12, String(Math.round(plane.y)));
  const headingDeg = ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
  gauge(ctx, startX + gap * 3, gy, gr, 'HEADING', headingDeg / 360, 12, `${String(Math.round(headingDeg)).padStart(3, '0')}°`);
  gauge(ctx, startX + gap * 4, gy, gr, 'V/S M/S', clamp(0.5 + plane.verticalSpeed / 36, 0, 1), 10,
    `${plane.verticalSpeed >= 0 ? '+' : ''}${plane.verticalSpeed.toFixed(0)}`);
  gauge(ctx, startX + gap * 5, gy, gr, 'FUEL', plane.fuel / 100, 10, `${Math.round(plane.fuel)}%`, null);

  // throttle quadrant and stick, moving with your hands
  const tx = W * 0.885, ty = H * 0.9;
  ctx.strokeStyle = '#4a5566'; ctx.lineWidth = 7 * u; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(tx, ty + 44 * u); ctx.lineTo(tx, ty - 44 * u); ctx.stroke();
  const knobY = ty + 44 * u - plane.throttle * 88 * u;
  ctx.beginPath(); ctx.arc(tx, knobY, 13 * u, 0, Math.PI * 2);
  ctx.fillStyle = EMBER; ctx.fill();
  ctx.font = `600 ${13 * u}px "Avenir Next", "Segoe UI", sans-serif`;
  ctx.fillStyle = 'rgba(255,217,138,0.9)'; ctx.textAlign = 'center';
  ctx.fillText('THROTTLE', tx, ty + 68 * u);
  const stickX = W / 2 + input.roll * 44 * u, stickY = H * 1.0 - input.pitch * 26 * u;
  ctx.strokeStyle = '#11161e'; ctx.lineWidth = 11 * u;
  ctx.beginPath(); ctx.moveTo(W / 2, H * 1.04); ctx.lineTo(stickX, stickY - 44 * u); ctx.stroke();
  ctx.beginPath(); ctx.arc(stickX, stickY - 52 * u, 15 * u, 0, Math.PI * 2);
  ctx.fillStyle = '#2c3542'; ctx.fill();
  ctx.beginPath(); ctx.arc(stickX - 4 * u, stickY - 57 * u, 4.5 * u, 0, Math.PI * 2);
  ctx.fillStyle = '#c63a22'; ctx.fill();
}
