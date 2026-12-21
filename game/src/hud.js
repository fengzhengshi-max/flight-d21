// hud.js — everything the pilot reads: compass tape, speed and altitude
// tapes, throttle/fuel/hull bars, the target marker, the island minimap,
// warnings, and the title / debrief screens that frame a sortie.

import { clamp, lerp, RUNWAY } from './world.js';

const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';
// HUD unit: 1 at 1280x720, scaling with the smaller dimension so tapes and
// panels never swallow the view on wide or narrow windows.
const unit = (W, H) => Math.min(H / 720, W / 1024);
const AMBER = '#ffd98a';
const PAPER = '#fff6e0';

function panel(ctx, x, y, w, h, alpha = 0.42) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fillStyle = `rgba(10,16,30,${alpha})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.28)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}
function text(ctx, str, x, y, size, color = PAPER, align = 'center', weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.fillStyle = 'rgba(8,12,24,0.55)';
  ctx.fillText(str, x + 1.4, y + 1.4);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
export function formatTime(seconds) {
  const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
export function headingDeg(plane) {
  return ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
}

// --- in-flight HUD -------------------------------------------------------------
export function drawHud(ctx, W, H, game, renderer) {
  const plane = game.plane;
  const u = unit(W, H);
  drawCompass(ctx, W, u, plane);
  drawTape(ctx, 26 * u, H * 0.5, u, plane.speed * 3.6, 40, 'KM/H', 26, 420, '#8fe3ff');
  drawTape(ctx, W - 92 * u, H * 0.5, u, plane.y, 50, 'ALT M', 0, 1400, AMBER);
  drawBars(ctx, u, H, plane);
  drawScoreBlock(ctx, W, u, game);
  drawReticle(ctx, W, H, u, plane);
  drawTargetMarker(ctx, W, H, u, game, renderer);
  drawMinimap(ctx, W, H, u, game);
  drawWarnings(ctx, W, H, u, game);
  if (game.message && game.messageUntil > game.time) {
    const fade = clamp((game.messageUntil - game.time) / 0.5, 0, 1);
    ctx.globalAlpha = fade;
    text(ctx, game.message, W / 2, H * 0.295, 31 * u, AMBER);
    if (game.messageSub) text(ctx, game.messageSub, W / 2, H * 0.295 + 32 * u, 17 * u, PAPER, 'center', 600);
    ctx.globalAlpha = 1;
  }
}

function drawCompass(ctx, W, u, plane) {
  const w = 420 * u, x = W / 2 - w / 2, y = 16 * u, h = 40 * u;
  panel(ctx, x, y, w, h, 0.4);
  const hdg = headingDeg(plane);
  const pxPerDeg = w / 90;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.clip();
  for (let d = -50; d <= 50; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const offset = ((deg - hdg + 540) % 360) - 180;
    const tx = W / 2 + offset * pxPerDeg;
    if (tx < x + 4 || tx > x + w - 4) continue;
    const cardinal = deg % 90 === 0;
    ctx.strokeStyle = cardinal ? AMBER : 'rgba(255,246,224,0.65)';
    ctx.lineWidth = cardinal ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(tx, y + h - 4 * u);
    ctx.lineTo(tx, y + h - (cardinal ? 16 : 10) * u);
    ctx.stroke();
    if (deg % 30 === 0) {
      const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10).padStart(2, '0');
      text(ctx, label, tx, y + 17 * u, 14 * u, cardinal ? AMBER : PAPER);
    }
  }
  ctx.restore();
  // lubber line and digital heading
  ctx.beginPath();
  ctx.moveTo(W / 2 - 8 * u, y + h + 2 * u);
  ctx.lineTo(W / 2 + 8 * u, y + h + 2 * u);
  ctx.lineTo(W / 2, y + h + 13 * u);
  ctx.closePath();
  ctx.fillStyle = '#e85d26'; ctx.fill();
  panel(ctx, W / 2 - 40 * u, y + h + 14 * u, 80 * u, 30 * u, 0.45);
  text(ctx, `${String(Math.round(hdg)).padStart(3, '0')}°`, W / 2, y + h + 36 * u, 19 * u, AMBER);
}

function drawTape(ctx, x, cy, u, value, step, label, min, max, color) {
  const w = 66 * u, h = 300 * u, y = cy - h / 2;
  panel(ctx, x, y, w, h, 0.38);
  const pxPerUnit = (h * 0.8) / (step * 4);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.clip();
  const first = Math.floor((value - step * 2.4) / step) * step;
  for (let v = first; v < value + step * 2.6; v += step) {
    if (v < min || v > max) continue;
    const ty = cy - (v - value) * pxPerUnit;
    ctx.strokeStyle = 'rgba(255,246,224,0.7)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + w - 16 * u, ty); ctx.lineTo(x + w - 4 * u, ty); ctx.stroke();
    text(ctx, String(Math.round(v)), x + w - 22 * u, ty + 5 * u, 14 * u, PAPER, 'right', 600);
  }
  ctx.restore();
  // current value bug
  ctx.beginPath();
  ctx.roundRect(x - 3 * u, cy - 19 * u, w + 6 * u, 38 * u, 7);
  ctx.fillStyle = 'rgba(232,93,38,0.92)'; ctx.fill();
  text(ctx, String(Math.round(value)), x + w / 2, cy + 8 * u, 23 * u, '#fff');
  text(ctx, label, x + w / 2, y - 10 * u, 13 * u, color);
}

function drawBars(ctx, u, H, plane) {
  const x = 26 * u, w = 196 * u;
  let y = H - 118 * u;
  const bar = (label, frac, color, valueText) => {
    text(ctx, label, x, y + 5 * u, 13 * u, PAPER, 'left', 700);
    const bx = x + 62 * u, bw = w - 62 * u;
    ctx.beginPath(); ctx.roundRect(bx, y - 7 * u, bw, 13 * u, 6);
    ctx.fillStyle = 'rgba(10,16,30,0.55)'; ctx.fill();
    ctx.beginPath(); ctx.roundRect(bx, y - 7 * u, Math.max(8 * u, bw * clamp(frac, 0, 1)), 13 * u, 6);
    ctx.fillStyle = color; ctx.fill();
    text(ctx, valueText, bx + bw + 8 * u, y + 5 * u, 13 * u, PAPER, 'left', 700);
    y += 30 * u;
  };
  bar('THR', plane.throttle, '#ffb35c', `${Math.round(plane.throttle * 100)}%`);
  bar('FUEL', plane.fuel / 100, plane.fuel < 18 ? '#ff5a44' : '#8fe3a8', `${Math.round(plane.fuel)}%`);
  bar('HULL', plane.hull / 100, plane.hull < 35 ? '#ff5a44' : '#8fe3ff', `${Math.round(plane.hull)}%`);
}

function drawScoreBlock(ctx, W, u, game) {
  const w = 238 * u, x = W - w - 24 * u, y = 16 * u;
  panel(ctx, x, y, w, 104 * u, 0.42);
  text(ctx, game.mission.name.toUpperCase(), x + w / 2, y + 26 * u, 13.5 * u, AMBER);
  text(ctx, `SCORE ${game.score.toLocaleString('en-US')}`, x + w / 2, y + 54 * u, 24 * u, PAPER);
  const total = game.mission.rings.length;
  const goal = game.ringIndex < total
    ? `RING ${game.ringIndex + 1} / ${total}`
    : game.mission.finish === 'land' ? 'LAND ON THE STRIP' : 'COURSE CLEAR';
  text(ctx, `${goal}   ·   ${formatTime(game.elapsed)}`, x + w / 2, y + 82 * u, 16 * u, '#bfe8ff', 'center', 600);
  // ring pips
  for (let i = 0; i < total; i++) {
    const px = x + w / 2 + (i - (total - 1) / 2) * 22 * u;
    ctx.beginPath(); ctx.arc(px, y + 96 * u, 6.5 * u, 0, Math.PI * 2);
    ctx.fillStyle = i < game.ringIndex ? '#57e389' : i === game.ringIndex ? '#ffb35c' : 'rgba(255,246,224,0.3)';
    ctx.fill();
  }
}

function drawReticle(ctx, W, H, u, plane) {
  const cx = W / 2, cy = H * 0.47;
  ctx.strokeStyle = 'rgba(255,246,224,0.85)';
  ctx.lineWidth = 2 * u;
  ctx.beginPath(); ctx.arc(cx, cy, 17 * u, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 2.4 * u, 0, Math.PI * 2);
  ctx.fillStyle = '#ffb35c'; ctx.fill();
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * 24 * u, cy + dy * 24 * u);
    ctx.lineTo(cx + dx * 38 * u, cy + dy * 38 * u);
    ctx.stroke();
  }
  // flight-path marker: where the velocity actually points, vs the nose
  if (plane.airborne) {
    const fx = cx + Math.sin(plane.roll) * 6 * u;
    const fy = cy + clamp(-plane.verticalSpeed * 1.6, -34, 34) * u;
    ctx.strokeStyle = '#8fe3a8';
    ctx.beginPath(); ctx.arc(fx, fy, 8 * u, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(fx - 18 * u, fy); ctx.lineTo(fx - 8 * u, fy);
    ctx.moveTo(fx + 8 * u, fy); ctx.lineTo(fx + 18 * u, fy);
    ctx.stroke();
  }
}

function drawTargetMarker(ctx, W, H, u, game, renderer) {
  const target = game.currentTarget();
  if (!target) return;
  const p = renderer.project(target.x, target.y, target.z);
  const dist = Math.hypot(target.x - game.plane.x, target.y - game.plane.y, target.z - game.plane.z);
  const label = `${target.label} · ${dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`}`;
  if (p && p.x > 60 && p.x < W - 60 && p.y > 60 && p.y < H - 60) {
    const r = clamp(46 * p.scale, 20, 64) * u + 14 * u;
    ctx.strokeStyle = 'rgba(255,179,92,0.95)';
    ctx.lineWidth = 2.4 * u;
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, a - 0.32, a + 0.32);
      ctx.stroke();
    }
    text(ctx, label, p.x, p.y - r - 12 * u, 16 * u, AMBER);
  } else {
    // off-screen: an arrow on the screen edge pointing the way
    let angle;
    if (p) angle = Math.atan2(p.y - H / 2, p.x - W / 2);
    else {
      const bearing = Math.atan2(target.x - game.plane.x, -(target.z - game.plane.z));
      let diff = bearing - game.plane.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      angle = diff - Math.PI / 2;
    }
    const ex = clamp(W / 2 + Math.cos(angle) * W * 0.4, 70 * u, W - 70 * u);
    const ey = clamp(H / 2 + Math.sin(angle) * H * 0.36, 90 * u, H - 90 * u);
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(22 * u, 0); ctx.lineTo(-12 * u, -13 * u); ctx.lineTo(-12 * u, 13 * u);
    ctx.closePath();
    ctx.fillStyle = '#ffb35c'; ctx.fill();
    ctx.restore();
    text(ctx, label, ex, ey + 38 * u, 15 * u, AMBER);
  }
}

function drawMinimap(ctx, W, H, u, game) {
  const size = 172 * u, x = W - size - 24 * u, y = H - size - 24 * u;
  panel(ctx, x, y, size, size, 0.46);
  const scale = size / 5600;
  const mx = (wx) => x + size / 2 + wx * scale;
  const mz = (wz) => y + size / 2 + wz * scale;
  // island silhouette, roughly the heightfield's coast
  ctx.beginPath();
  const coast = [[-300, -2100], [700, -1900], [1500, -1200], [1750, -200], [1400, 800], [900, 1500],
    [100, 1750], [-700, 1900], [-1400, 1300], [-1750, 300], [-1500, -800], [-900, -1700]];
  coast.forEach(([cx, cz], i) => (i ? ctx.lineTo(mx(cx), mz(cz)) : ctx.moveTo(mx(cx), mz(cz))));
  ctx.closePath();
  ctx.fillStyle = 'rgba(106,168,84,0.75)'; ctx.fill();
  ctx.strokeStyle = 'rgba(232,214,160,0.8)'; ctx.lineWidth = 1.4; ctx.stroke();
  // runway
  ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 3 * u;
  ctx.beginPath();
  ctx.moveTo(mx(RUNWAY.x), mz(RUNWAY.z - RUNWAY.length / 2));
  ctx.lineTo(mx(RUNWAY.x), mz(RUNWAY.z + RUNWAY.length / 2));
  ctx.stroke();
  // rings
  game.mission.rings.forEach((ring, i) => {
    ctx.beginPath(); ctx.arc(mx(ring.x), mz(ring.z), i === game.ringIndex ? 6 * u : 4 * u, 0, Math.PI * 2);
    ctx.fillStyle = i < game.ringIndex ? '#57e389' : i === game.ringIndex ? '#ffb35c' : 'rgba(150,230,236,0.85)';
    ctx.fill();
  });
  // the plane, a little ember arrow
  ctx.save();
  ctx.translate(mx(game.plane.x), mz(game.plane.z));
  ctx.rotate(game.plane.heading);
  ctx.beginPath();
  ctx.moveTo(0, -9 * u); ctx.lineTo(6 * u, 7 * u); ctx.lineTo(0, 3.4 * u); ctx.lineTo(-6 * u, 7 * u);
  ctx.closePath();
  ctx.fillStyle = '#ff7a3c'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,246,224,0.9)'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.restore();
  text(ctx, 'EMBER ISLES', x + size / 2, y + 18 * u, 11.5 * u, AMBER);
  text(ctx, 'N ↑', x + size - 24 * u, y + 18 * u, 12 * u, PAPER);
}

function drawWarnings(ctx, W, H, u, game) {
  const plane = game.plane;
  const warnings = [];
  if (plane.stalled && plane.airborne) warnings.push(['STALL', '#ff5a44']);
  if (plane.fuel <= 0) warnings.push(['ENGINE OUT — GLIDE!', '#ff5a44']);
  else if (plane.fuel < 15) warnings.push(['LOW FUEL', '#ffb35c']);
  if (plane.hull < 35 && plane.hull > 0) warnings.push(['HULL CRITICAL', '#ff5a44']);
  if (plane.airborne && plane.verticalSpeed < -14 && plane.y < 190) warnings.push(['PULL UP', '#ff5a44']);
  warnings.slice(0, 2).forEach(([label, color], i) => {
    if (Math.floor(game.time * 2.4) % 2 === 0 || color !== '#ff5a44') {
      const w = 230 * u, x = W / 2 - w / 2, y = H * 0.66 + i * 46 * u;
      ctx.beginPath(); ctx.roundRect(x, y, w, 38 * u, 8);
      ctx.fillStyle = 'rgba(60,10,8,0.62)'; ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.stroke();
      text(ctx, label, W / 2, y + 26 * u, 19 * u, color);
    }
  });
}

// --- title and debrief ---------------------------------------------------------
export function drawTitle(ctx, W, H, game, missions) {
  const u = unit(W, H);
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(8,12,28,0.42)');
  grad.addColorStop(0.45, 'rgba(8,12,28,0.05)');
  grad.addColorStop(1, 'rgba(8,12,28,0.55)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  text(ctx, 'EMBERWING', W / 2, H * 0.185, 92 * u, PAPER, 'center', 800);
  // ember rule under the title
  const ruleW = 340 * u;
  const rg = ctx.createLinearGradient(W / 2 - ruleW / 2, 0, W / 2 + ruleW / 2, 0);
  rg.addColorStop(0, 'rgba(232,93,38,0)');
  rg.addColorStop(0.5, '#e85d26');
  rg.addColorStop(1, 'rgba(232,93,38,0)');
  ctx.fillStyle = rg;
  ctx.fillRect(W / 2 - ruleW / 2, H * 0.185 + 22 * u, ruleW, 4 * u);
  text(ctx, 'DAWN PATROL OVER THE EMBER ISLES', W / 2, H * 0.185 + 58 * u, 21 * u, AMBER, 'center', 700);
  text(ctx, 'Take off from the south strip, thread the gold rings, and bring her home.', W / 2, H * 0.185 + 88 * u, 16.5 * u, 'rgba(255,246,224,0.92)', 'center', 500);

  // mission cards
  const cardW = Math.min(330 * u, W * 0.3), cardH = 148 * u, gap = 22 * u;
  const totalW = cardW * 3 + gap * 2;
  const startX = W / 2 - totalW / 2, cardY = H * 0.56;
  game.cardRects = missions.map((mission, i) => {
    const x = startX + i * (cardW + gap);
    const selected = game.selectedMission === i;
    ctx.beginPath(); ctx.roundRect(x, cardY, cardW, cardH, 14);
    ctx.fillStyle = selected ? 'rgba(58,30,16,0.78)' : 'rgba(10,16,30,0.62)';
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffb35c' : 'rgba(255,217,138,0.35)';
    ctx.lineWidth = selected ? 2.6 : 1.4;
    ctx.stroke();
    text(ctx, mission.name, x + cardW / 2, cardY + 36 * u, 18 * u, selected ? AMBER : PAPER);
    wrapText(ctx, mission.brief, x + cardW / 2, cardY + 66 * u, cardW - 36 * u, 15 * u, 20 * u, 'rgba(255,246,224,0.9)');
    text(ctx, `${mission.rings.length} rings · par ${formatTime(mission.par)} · fuel ${mission.fuel}%`,
      x + cardW / 2, cardY + cardH - 18 * u, 13.5 * u, '#bfe8ff', 'center', 600);
    if (selected) text(ctx, '▼ SELECTED', x + cardW / 2, cardY - 12 * u, 13 * u, '#ffb35c');
    return { x, y: cardY, w: cardW, h: cardH };
  });

  const pulse = 0.72 + Math.sin(game.time * 3.2) * 0.28;
  ctx.globalAlpha = pulse;
  text(ctx, 'PRESS ENTER OR CLICK TO FLY', W / 2, cardY + cardH + 52 * u, 24 * u, PAPER, 'center', 800);
  ctx.globalAlpha = 1;
  text(ctx, '1 / 2 / 3 choose sortie      W S throttle      ← → ↑ ↓ or mouse steer      SPACE brake      C cockpit      R restart',
    W / 2, H - 34 * u, 15 * u, 'rgba(255,246,224,0.85)', 'center', 600);
}

function wrapText(ctx, str, cx, y, maxWidth, size, lineHeight, color) {
  ctx.font = `500 ${size}px ${FONT}`;
  const words = str.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) { lines.push(line); line = word; }
    else line = trial;
  }
  if (line) lines.push(line);
  lines.slice(0, 3).forEach((l, i) => text(ctx, l, cx, y + i * lineHeight, size, color, 'center', 500));
}

export function drawDebrief(ctx, W, H, game) {
  const u = unit(W, H);
  ctx.fillStyle = 'rgba(8,12,28,0.52)';
  ctx.fillRect(0, 0, W, H);
  const won = game.state === 'complete';
  text(ctx, won ? 'SORTIE COMPLETE' : 'EMBERWING DOWN', W / 2, H * 0.26, 56 * u, won ? AMBER : '#ff8a70', 'center', 800);
  text(ctx, won ? game.resultLine : game.plane.crashReason, W / 2, H * 0.26 + 44 * u, 18 * u, PAPER, 'center', 500);

  const rows = [
    ['Rings threaded', `${game.ringIndex} / ${game.mission.rings.length}`],
    ['Time', `${formatTime(game.elapsed)}  (par ${formatTime(game.mission.par)})`],
    ['Fuel remaining', `${Math.round(game.plane.fuel)}%`],
    ['Hull', `${Math.round(game.plane.hull)}%`],
    ['Distance flown', `${(game.plane.distanceFlown / 1000).toFixed(1)} km`],
    ['Score', game.score.toLocaleString('en-US')],
  ];
  const bw = 430 * u, bx = W / 2 - bw / 2, by = H * 0.4;
  panel(ctx, bx, by, bw, rows.length * 38 * u + 26 * u, 0.66);
  rows.forEach(([label, value], i) => {
    const y = by + 42 * u + i * 38 * u;
    text(ctx, label, bx + 30 * u, y, 17 * u, 'rgba(255,246,224,0.85)', 'left', 600);
    text(ctx, value, bx + bw - 30 * u, y, 17 * u, i === rows.length - 1 ? AMBER : PAPER, 'right', 700);
  });
  if (won) {
    const stars = game.stars;
    for (let i = 0; i < 3; i++) {
      drawStar(ctx, W / 2 + (i - 1) * 64 * u, by + rows.length * 38 * u + 78 * u, 24 * u, i < stars ? '#ffb35c' : 'rgba(255,246,224,0.25)');
    }
  }
  const pulse = 0.72 + Math.sin(game.time * 3.2) * 0.28;
  ctx.globalAlpha = pulse;
  text(ctx, 'ENTER — FLY AGAIN      T — TITLE', W / 2, H - 52 * u, 20 * u, PAPER, 'center', 800);
  ctx.globalAlpha = 1;
}

function drawStar(ctx, x, y, r, color) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? r * 0.45 : r;
    const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

export function drawPaused(ctx, W, H) {
  const u = unit(W, H);
  ctx.fillStyle = 'rgba(8,12,28,0.45)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'PAUSED', W / 2, H * 0.44, 52 * u, PAPER, 'center', 800);
  text(ctx, 'P resume · R restart · T title · M sound on/off', W / 2, H * 0.44 + 46 * u, 17 * u, AMBER, 'center', 600);
  text(ctx, 'W/S throttle · arrows or mouse steer · SPACE brake · C cockpit · SHIFT boost throttle', W / 2, H * 0.44 + 76 * u, 15 * u, 'rgba(255,246,224,0.85)', 'center', 500);
}
