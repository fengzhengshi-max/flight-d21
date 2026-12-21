// render.js — the Ember Isles drawn by hand on a 2D canvas: a low-poly
// heightfield with flat shading and sea glitter, the strip with its lights,
// gold rings, hangars, the lighthouse, clouds, and particles. Painter's
// algorithm throughout; no library, no textures, every colour computed.

import { clamp, lerp, smoothstep, valueNoise, terrainHeight, RUNWAY, BUILDINGS, LIGHTHOUSE, sunDirection } from './world.js';
import { forwardVector } from './flight.js';

function mix3(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
function css(c, alpha = 1) {
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${alpha})`;
}
function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

// Terrain palette by height band (metres). The island reads at a glance:
// turquoise shallows, pale sand, green fields, dark forest, grey rock, snow.
const BANDS = [
  [-40, [16, 66, 92]], [-6, [38, 128, 148]], [-1.5, [96, 196, 190]],
  [1.2, [232, 214, 160]], [7, [168, 196, 110]], [42, [106, 168, 84]],
  [130, [62, 128, 70]], [250, [52, 104, 66]], [360, [110, 104, 96]],
  [470, [140, 134, 128]], [560, [238, 240, 244]],
];
function bandColor(h) {
  for (let i = 1; i < BANDS.length; i++) {
    if (h <= BANDS[i][0]) {
      const [h0, c0] = BANDS[i - 1], [h1, c1] = BANDS[i];
      return mix3(c0, c1, smoothstep(h0, h1, h));
    }
  }
  return BANDS[BANDS.length - 1][1];
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = 1280; this.H = 720; this.focal = 900;
    this.cam = { x: 0, y: 200, z: 900, heading: 0, pitch: 0, roll: 0 };
    this.basis = null;
    this.light = null;
    this.time = 0;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    this.W = window.innerWidth; this.H = window.innerHeight;
    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.focal = this.H * 1.02; // ~52 degree vertical field of view
  }

  // Camera follows the plane: chase view sits behind and above with the roll
  // softened so the horizon stays readable; cockpit sits at the pilot's eyes.
  setCameraFromPlane(plane, mode) {
    const fwd = forwardVector(plane);
    if (mode === 'cockpit') {
      this.cam = {
        x: plane.x + fwd.x * 3, y: plane.y + 1.6, z: plane.z + fwd.z * 3,
        heading: plane.heading, pitch: plane.pitch, roll: plane.roll,
      };
    } else {
      const back = 30, up = 8.5;
      this.cam = {
        x: plane.x - fwd.x * back, y: plane.y - fwd.y * back * 0.55 + up, z: plane.z - fwd.z * back,
        heading: plane.heading, pitch: plane.pitch * 0.78 - 0.045, roll: plane.roll * 0.42,
      };
    }
    this.buildBasis();
  }
  setCameraOrbit(cx, cy, cz, radius, angle, lookY) {
    this.cam = {
      x: cx + Math.sin(angle) * radius, y: cy, z: cz + Math.cos(angle) * radius,
      heading: Math.atan2(cx - (cx + Math.sin(angle) * radius), -((cz) - (cz + Math.cos(angle) * radius))),
      pitch: Math.atan2(lookY - cy, radius), roll: 0,
    };
    // heading above is fiddly; recompute cleanly: face the centre point
    this.cam.heading = Math.atan2(cx - this.cam.x, -(cz - this.cam.z));
    this.buildBasis();
  }
  buildBasis() {
    const { heading, pitch, roll } = this.cam;
    const cp = Math.cos(pitch);
    const f = { x: Math.sin(heading) * cp, y: Math.sin(pitch), z: -Math.cos(heading) * cp };
    let r = { x: -f.z, y: 0, z: f.x };
    const rl = Math.hypot(r.x, r.z) || 1;
    r = { x: r.x / rl, y: 0, z: r.z / rl };
    const u = {
      x: r.y * f.z - r.z * f.y,
      y: r.z * f.x - r.x * f.z,
      z: r.x * f.y - r.y * f.x,
    };
    const cr = Math.cos(roll), sr = Math.sin(roll);
    this.basis = {
      f,
      r: { x: r.x * cr - u.x * sr, y: r.y * cr - u.y * sr, z: r.z * cr - u.z * sr },
      u: { x: r.x * sr + u.x * cr, y: r.y * sr + u.y * cr, z: r.z * sr + u.z * cr },
    };
  }

  // World point -> screen. Returns null behind the camera.
  project(x, y, z) {
    const b = this.basis, c = this.cam;
    const dx = x - c.x, dy = y - c.y, dz = z - c.z;
    const cz = dx * b.f.x + dy * b.f.y + dz * b.f.z;
    if (cz < 1.2) return null;
    const cx = dx * b.r.x + dy * b.r.y + dz * b.r.z;
    const cy = dx * b.u.x + dy * b.u.y + dz * b.u.z;
    return {
      x: this.W / 2 + (cx / cz) * this.focal,
      y: this.H / 2 - (cy / cz) * this.focal,
      z: cz,
      scale: this.focal / cz,
    };
  }
  depthOf(x, y, z) {
    const b = this.basis, c = this.cam;
    return (x - c.x) * b.f.x + (y - c.y) * b.f.y + (z - c.z) * b.f.z;
  }
  fogMix(color, dist) {
    const t = 1 - Math.exp(-dist / 2900);
    return mix3(color, this.light.fog, clamp(t, 0, 0.92));
  }
  litColor(base, normal, dist) {
    const sun = this.sunDir;
    const diff = Math.max(0, normal.x * sun.x + normal.y * sun.y + normal.z * sun.z);
    const L = this.light;
    const c = [
      base[0] * (L.ambient[0] + L.sunLight[0] * diff),
      base[1] * (L.ambient[1] + L.sunLight[1] * diff),
      base[2] * (L.ambient[2] + L.sunLight[2] * diff),
    ];
    return this.fogMix(c, dist);
  }

  beginFrame(light, time) {
    this.light = light;
    this.sunDir = sunDirection(light);
    this.time = time;
    this.drawSky();
  }

  drawSky() {
    const { ctx, W, H, light } = this;
    // horizon line moves with camera pitch
    const horizonY = H / 2 + Math.tan(-this.cam.pitch) * this.focal * 0.92;
    const g = ctx.createLinearGradient(0, 0, 0, Math.max(H, horizonY + H * 0.4));
    g.addColorStop(0, light.skyTop);
    g.addColorStop(clamp((horizonY * 0.55) / H, 0.05, 0.8), light.skyMid);
    g.addColorStop(clamp(horizonY / (H * 1.25), 0.1, 0.95), light.horizon);
    g.addColorStop(1, light.horizon);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // dusk stars, fading in overhead
    if (light.sunElevation < 0.12) {
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      for (let i = 0; i < 90; i++) {
        const az = valueNoise(i * 3.7, 11.1) * Math.PI * 2;
        const el = 0.25 + valueNoise(i * 1.3, 4.9) * 1.1;
        const p = this.project(
          this.cam.x + Math.sin(az) * Math.cos(el) * 8000,
          this.cam.y + Math.sin(el) * 8000,
          this.cam.z - Math.cos(az) * Math.cos(el) * 8000);
        if (p && p.y < horizonY - 40) {
          ctx.globalAlpha = clamp((horizonY - 40 - p.y) / 300, 0, 0.85);
          ctx.fillRect(p.x, p.y, 1.6, 1.6);
        }
      }
      ctx.globalAlpha = 1;
    }

    // sun disc and glow
    const s = this.sunDir;
    const sp = this.project(this.cam.x + s.x * 9000, this.cam.y + s.y * 9000, this.cam.z + s.z * 9000);
    if (sp) {
      const glowR = H * 0.55;
      const glow = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, glowR);
      glow.addColorStop(0, 'rgba(255,214,150,0.85)');
      glow.addColorStop(0.18, 'rgba(255,180,110,0.38)');
      glow.addColorStop(1, 'rgba(255,170,100,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sp.x - glowR, sp.y - glowR, glowR * 2, glowR * 2);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, H * 0.035, 0, Math.PI * 2);
      ctx.fillStyle = light.sunColor;
      ctx.fill();
    }
  }

  // The heightfield, two grids: fine near the camera, coarse to the horizon.
  drawTerrain() {
    const { ctx } = this;
    const quads = [];
    const grids = [
      { step: 62, half: 1612 },
      { step: 310, half: 5580 },
    ];
    for (let gi = 0; gi < grids.length; gi++) {
      const { step, half } = grids[gi];
      const ox = Math.round(this.cam.x / step) * step;
      const oz = Math.round(this.cam.z / step) * step;
      const n = Math.round(half / step);
      const heights = new Float32Array((2 * n + 1) * (2 * n + 1));
      for (let iz = -n; iz <= n; iz++) {
        for (let ix = -n; ix <= n; ix++) {
          heights[(iz + n) * (2 * n + 1) + (ix + n)] =
            terrainHeight(ox + ix * step, oz + iz * step);
        }
      }
      const HAt = (ix, iz) => heights[(iz + n) * (2 * n + 1) + (ix + n)];
      for (let iz = -n; iz < n; iz++) {
        for (let ix = -n; ix < n; ix++) {
          const wx = ox + ix * step, wz = oz + iz * step;
          if (gi === 1 && Math.abs(wx - this.cam.x) < 1500 && Math.abs(wz - this.cam.z) < 1500) continue;
          const h00 = HAt(ix, iz), h10 = HAt(ix + 1, iz), h01 = HAt(ix, iz + 1), h11 = HAt(ix + 1, iz + 1);
          const cxm = wx + step / 2, czm = wz + step / 2;
          const hm = (h00 + h10 + h01 + h11) / 4;
          const depth = this.depthOf(cxm, Math.max(hm, 0), czm);
          if (depth < -step * 1.6) continue;
          quads.push({ wx, wz, step, h00, h10, h01, h11, hm, depth });
        }
      }
    }
    quads.sort((a, b) => b.depth - a.depth);
    for (const q of quads) this.drawQuad(q);
  }

  drawQuad(q) {
    const { ctx } = this;
    const { wx, wz, step } = q;
    const sea = q.hm < 0.6;
    const y00 = sea ? 0 : q.h00, y10 = sea ? 0 : q.h10, y01 = sea ? 0 : q.h01, y11 = sea ? 0 : q.h11;
    const p00 = this.project(wx, y00, wz), p10 = this.project(wx + step, y10, wz);
    const p11 = this.project(wx + step, y11, wz + step), p01 = this.project(wx, y01, wz + step);
    if (!p00 || !p10 || !p11 || !p01) return;
    if (Math.max(p00.x, p10.x, p11.x, p01.x) < -80 || Math.min(p00.x, p10.x, p11.x, p01.x) > this.W + 80) return;
    if (Math.max(p00.y, p10.y, p11.y, p01.y) < -80 || Math.min(p00.y, p10.y, p11.y, p01.y) > this.H + 80) return;

    let color;
    const dist = Math.hypot(wx + step / 2 - this.cam.x, wz + step / 2 - this.cam.z);
    if (sea) {
      const depthT = clamp(-q.hm / 26, 0, 1);
      color = mix3(this.light.seaShallow, this.light.seaDeep, depthT);
      // sun glitter: sparkle cells that shimmer with time, denser toward the sun
      const sparkle = valueNoise(wx * 0.045 + this.time * 0.55, wz * 0.045 - this.time * 0.4);
      const sunSide = clamp(0.5 + 0.5 * ((wx - this.cam.x) * this.sunDir.x + (wz - this.cam.z) * this.sunDir.z) / (dist + 1), 0, 1);
      if (sparkle > 0.78) color = mix3(color, this.light.glitter, (sparkle - 0.78) * 2.6 * (0.35 + sunSide));
      color = this.fogMix(color, dist);
    } else {
      // flat-shaded normal from the quad's diagonals
      const ax = step, ay = q.h10 - q.h00, az = 0;
      const bx = 0, by = q.h01 - q.h00, bz = step;
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      let base = bandColor(q.hm);
      const slope = 1 - ny;
      if (slope > 0.34 && q.hm > 26) base = mix3(base, [122, 112, 100], clamp((slope - 0.34) * 1.7, 0, 0.85));
      const vary = 0.92 + valueNoise(wx * 0.02, wz * 0.02) * 0.16;
      base = [base[0] * vary, base[1] * vary, base[2] * vary];
      color = this.litColor(base, { x: nx, y: ny, z: nz }, dist);
    }
    ctx.beginPath();
    ctx.moveTo(p00.x, p00.y); ctx.lineTo(p10.x, p10.y); ctx.lineTo(p11.x, p11.y); ctx.lineTo(p01.x, p01.y);
    ctx.closePath();
    ctx.fillStyle = css(color);
    ctx.fill();
    // hairline stroke of the same colour hides seams between facets
    ctx.strokeStyle = css(color);
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  drawRunway(time) {
    const { ctx } = this;
    const R = RUNWAY, y = R.elevation + 0.35;
    const x0 = R.x - R.width / 2, x1 = R.x + R.width / 2;
    const z0 = R.z - R.length / 2, z1 = R.z + R.length / 2;
    const poly = (pts, fill) => {
      const ps = pts.map(([x, yy, z]) => this.project(x, yy, z));
      if (ps.some((p) => !p)) return;
      ctx.beginPath();
      ps.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    // apron, then asphalt
    poly([[x0 - 26, y - 0.1, z0 - 20], [x1 + 60, y - 0.1, z0 - 20], [x1 + 60, y - 0.1, z1 + 20], [x0 - 26, y - 0.1, z1 + 20]], 'rgba(150,142,124,0.9)');
    poly([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], '#39404c');
    // threshold piano keys, both ends
    for (const zend of [z0 + 4, z1 - 34]) {
      for (let i = 0; i < 6; i++) {
        const kx = x0 + 5 + i * ((R.width - 10) / 6);
        poly([[kx, y + 0.05, zend], [kx + 3.4, y + 0.05, zend], [kx + 3.4, y + 0.05, zend + 30], [kx, y + 0.05, zend + 30]], 'rgba(240,242,238,0.92)');
      }
    }
    // centreline dashes
    for (let z = z0 + 52; z < z1 - 52; z += 46) {
      poly([[R.x - 0.9, y + 0.05, z], [R.x + 0.9, y + 0.05, z], [R.x + 0.9, y + 0.05, z + 24], [R.x - 0.9, y + 0.05, z + 24]], 'rgba(245,245,240,0.85)');
    }
    // edge lines
    poly([[x0 + 1.2, y + 0.04, z0], [x0 + 2.2, y + 0.04, z0], [x0 + 2.2, y + 0.04, z1], [x0 + 1.2, y + 0.04, z1]], 'rgba(245,245,240,0.7)');
    poly([[x1 - 2.2, y + 0.04, z0], [x1 - 1.2, y + 0.04, z0], [x1 - 1.2, y + 0.04, z1], [x1 - 2.2, y + 0.04, z1]], 'rgba(245,245,240,0.7)');

    // edge lights: amber lamps that read from a mile out at dusk
    const lamp = (x, yy, z, color, r) => {
      const p = this.project(x, yy, z);
      if (!p) return;
      const rad = clamp(r * p.scale, 1.1, 7);
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad * 3.2);
      glow.addColorStop(0, color);
      glow.addColorStop(1, 'rgba(255,190,90,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(p.x, p.y, rad * 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff3d0';
      ctx.beginPath(); ctx.arc(p.x, p.y, rad * 0.55, 0, Math.PI * 2); ctx.fill();
    };
    for (let z = z0; z <= z1; z += 54) {
      lamp(x0 - 2.5, y + 0.8, z, 'rgba(255,190,90,0.75)', 0.55);
      lamp(x1 + 2.5, y + 0.8, z, 'rgba(255,190,90,0.75)', 0.55);
    }
    // approach lights reaching south over the shore, sequenced flashers
    for (let i = 1; i <= 7; i++) {
      const z = z1 + i * 42;
      const flash = (Math.floor(time * 2.2) % 7) === (7 - i);
      lamp(R.x, Math.max(terrainHeight(R.x, z), 1) + 2.4, z, flash ? 'rgba(255,255,255,0.95)' : 'rgba(255,220,160,0.55)', flash ? 0.8 : 0.5);
    }
    // PAPI: two white, two red when you are on the glidepath
    const papiY = y + 1.1, papiZ = z1 - 120;
    for (let i = 0; i < 4; i++) {
      lamp(x0 - 9 - i * 4.5, papiY, papiZ, i < 2 ? 'rgba(255,255,255,0.9)' : 'rgba(255,70,50,0.9)', 0.6);
    }
  }

  drawBuildings() {
    const { ctx } = this;
    const boxes = [...BUILDINGS].sort((a, b) =>
      this.depthOf(b.x, 0, b.z) - this.depthOf(a.x, 0, a.z));
    for (const b of boxes) {
      const base = terrainHeight(b.x, b.z);
      const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2;
      const top = base + b.h;
      const faces = [
        { pts: [[x0, top, z0], [x1, top, z0], [x1, top, z1], [x0, top, z1]], c: hexRgb(b.roof), n: { x: 0, y: 1, z: 0 } },
        { pts: [[x0, base, z1], [x1, base, z1], [x1, top, z1], [x0, top, z1]], c: hexRgb(b.wall), n: { x: 0, y: 0, z: 1 } },
        { pts: [[x1, base, z0], [x0, base, z0], [x0, top, z0], [x1, top, z0]], c: hexRgb(b.wall), n: { x: 0, y: 0, z: -1 } },
        { pts: [[x1, base, z1], [x1, base, z0], [x1, top, z0], [x1, top, z1]], c: hexRgb(b.wall), n: { x: 1, y: 0, z: 0 } },
        { pts: [[x0, base, z0], [x0, base, z1], [x0, top, z1], [x0, top, z0]], c: hexRgb(b.wall), n: { x: -1, y: 0, z: 0 } },
      ];
      faces.sort((fa, fb) => {
        const ca = fa.pts.reduce((s, p) => s + this.depthOf(p[0], p[1], p[2]), 0);
        const cb = fb.pts.reduce((s, p) => s + this.depthOf(p[0], p[1], p[2]), 0);
        return cb - ca;
      });
      const dist = Math.hypot(b.x - this.cam.x, b.z - this.cam.z);
      for (const face of faces) {
        const ps = face.pts.map(([x, y, z]) => this.project(x, y, z));
        if (ps.some((p) => !p)) continue;
        ctx.beginPath();
        ps.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.fillStyle = css(this.litColor(face.c, face.n, dist));
        ctx.fill();
      }
      if (b.label === 'tower') {
        // lit cab windows
        const p = this.project(b.x, top - 2.4, b.z);
        if (p) {
          const s = clamp(9 * p.scale, 2, 26);
          ctx.fillStyle = 'rgba(255,214,140,0.95)';
          ctx.fillRect(p.x - s / 2, p.y - s * 0.22, s, s * 0.44);
        }
      }
    }
    this.drawLighthouse();
  }

  drawLighthouse() {
    const { ctx } = this;
    const base = Math.max(terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z), 1);
    const H = 34, sides = 9;
    const dist = Math.hypot(LIGHTHOUSE.x - this.cam.x, LIGHTHOUSE.z - this.cam.z);
    if (dist > 5200) return;
    for (let band = 0; band < 4; band++) {
      const y0 = base + (H * band) / 4, y1 = base + (H * (band + 1)) / 4;
      const r0 = lerp(5.4, 3.6, band / 4), r1 = lerp(5.4, 3.6, (band + 1) / 4);
      const color = band % 2 ? [196, 52, 40] : [242, 238, 228];
      for (let i = 0; i < sides; i++) {
        const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
        const pts = [
          [LIGHTHOUSE.x + Math.sin(a0) * r0, y0, LIGHTHOUSE.z + Math.cos(a0) * r0],
          [LIGHTHOUSE.x + Math.sin(a1) * r0, y0, LIGHTHOUSE.z + Math.cos(a1) * r0],
          [LIGHTHOUSE.x + Math.sin(a1) * r1, y1, LIGHTHOUSE.z + Math.cos(a1) * r1],
          [LIGHTHOUSE.x + Math.sin(a0) * r1, y1, LIGHTHOUSE.z + Math.cos(a0) * r1],
        ];
        const ps = pts.map(([x, y, z]) => this.project(x, y, z));
        if (ps.some((p) => !p)) continue;
        const mid = (a0 + a1) / 2;
        ctx.beginPath();
        ps.forEach((p, j) => (j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.fillStyle = css(this.litColor(color, { x: Math.sin(mid), y: 0.15, z: Math.cos(mid) }, dist));
        ctx.fill();
      }
    }
    // lamp + rotating beam when the light is low
    const lampP = this.project(LIGHTHOUSE.x, base + H + 2.5, LIGHTHOUSE.z);
    if (lampP && this.light.sunElevation < 0.45) {
      const beamA = this.time * 0.55;
      for (const dir of [beamA, beamA + Math.PI]) {
        const tip = this.project(
          LIGHTHOUSE.x + Math.sin(dir) * 520, base + H - 26, LIGHTHOUSE.z + Math.cos(dir) * 520);
        if (!tip) continue;
        const grad = ctx.createLinearGradient(lampP.x, lampP.y, tip.x, tip.y);
        grad.addColorStop(0, 'rgba(255,236,180,0.34)');
        grad.addColorStop(1, 'rgba(255,236,180,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(lampP.x, lampP.y);
        ctx.lineTo(tip.x, tip.y - 14 * tip.scale);
        ctx.lineTo(tip.x, tip.y + 14 * tip.scale);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#fff2c4';
      ctx.beginPath(); ctx.arc(lampP.x, lampP.y, clamp(2.2 * lampP.scale, 1.6, 7), 0, Math.PI * 2); ctx.fill();
    }
  }

  drawTrees(trees) {
    const { ctx } = this;
    const visible = [];
    for (const t of trees) {
      const d = Math.hypot(t.x - this.cam.x, t.z - this.cam.z);
      if (d > 2100) continue;
      const depth = this.depthOf(t.x, t.y, t.z);
      if (depth < 4) continue;
      visible.push({ t, depth, d });
    }
    visible.sort((a, b) => b.depth - a.depth);
    for (const { t, d } of visible) {
      const base = this.project(t.x, t.y, t.z);
      const tip = this.project(t.x, t.y + t.size, t.z);
      if (!base || !tip) continue;
      const w = t.size * 0.34 * base.scale;
      if (w < 0.7) continue;
      const green = mix3([34, 92, 48], [86, 140, 58], t.tone);
      const lit = this.fogMix(green, d);
      const dark = this.fogMix(mix3(green, [10, 30, 18], 0.45), d);
      ctx.fillStyle = css(dark);
      ctx.beginPath();
      ctx.moveTo(base.x - w, base.y); ctx.lineTo(tip.x, tip.y); ctx.lineTo(base.x, base.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = css(lit);
      ctx.beginPath();
      ctx.moveTo(base.x, base.y); ctx.lineTo(tip.x, tip.y); ctx.lineTo(base.x + w, base.y);
      ctx.closePath(); ctx.fill();
    }
  }

  drawClouds(clouds) {
    const { ctx } = this;
    const sorted = [...clouds]
      .map((c) => ({ c, depth: this.depthOf(c.x, c.y, c.z) }))
      .filter((e) => e.depth > 60)
      .sort((a, b) => b.depth - a.depth);
    const warm = this.light.sunElevation < 0.3;
    for (const { c } of sorted) {
      const p = this.project(c.x, c.y, c.z);
      if (!p) continue;
      const r = c.size * p.scale;
      if (r < 6 || p.x < -r * 2 || p.x > this.W + r * 2 || p.y < -r || p.y > this.H + r) continue;
      for (let i = 0; i < c.puffs; i++) {
        const off = (valueNoise(c.seed, i * 3.1) - 0.5) * r * 1.7;
        const rise = valueNoise(c.seed + 9, i * 1.7) * r * 0.34;
        const pr = r * (0.34 + valueNoise(c.seed + 4, i * 2.3) * 0.3);
        const grad = ctx.createRadialGradient(p.x + off, p.y - rise, pr * 0.1, p.x + off, p.y - rise, pr);
        grad.addColorStop(0, warm ? 'rgba(255,226,205,0.6)' : 'rgba(255,255,255,0.72)');
        grad.addColorStop(0.72, warm ? 'rgba(250,205,190,0.34)' : 'rgba(240,248,255,0.42)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(p.x + off, p.y - rise, pr * 1.35, pr * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Rings: the next one burns gold with a light pillar; later rings wait in
  // teal; cleared rings fade to green ghosts.
  drawRings(rings, nextIndex, time) {
    const { ctx } = this;
    const order = rings
      .map((ring, i) => ({ ring, i, depth: this.depthOf(ring.x, ring.y, ring.z) }))
      .filter((e) => e.depth > 6)
      .sort((a, b) => b.depth - a.depth);
    for (const { ring, i } of order) {
      const isNext = i === nextIndex;
      const done = i < nextIndex;
      const right = { x: Math.cos(ring.heading), z: Math.sin(ring.heading) };
      const pts = [];
      const SEG = 44;
      for (let sIdx = 0; sIdx <= SEG; sIdx++) {
        const a = (sIdx / SEG) * Math.PI * 2;
        const px = ring.x + right.x * Math.cos(a) * ring.radius;
        const py = ring.y + Math.sin(a) * ring.radius;
        const pz = ring.z + right.z * Math.cos(a) * ring.radius;
        pts.push(this.project(px, py, pz));
      }
      if (pts.some((p) => !p)) continue;
      const centre = this.project(ring.x, ring.y, ring.z);
      if (!centre) continue;
      const pulse = isNext ? 0.75 + Math.sin(time * 4.2) * 0.25 : 1;
      const color = isNext ? `rgba(255,${Math.round(178 + pulse * 40)},64,` : done ? 'rgba(110,230,160,' : 'rgba(96,220,226,';
      // inner wash
      ctx.beginPath();
      pts.forEach((p, j) => (j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = `${color}${isNext ? 0.1 : done ? 0.03 : 0.05})`;
      ctx.fill();
      // tube: wide soft pass, then a bright core; chevrons chase around the next ring
      const tube = clamp(ring.radius * 0.085 * centre.scale, 1.6, 26);
      for (const [width, alpha] of [[tube * 2.6, 0.16], [tube, done ? 0.34 : 0.92]]) {
        ctx.beginPath();
        pts.forEach((p, j) => (j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.strokeStyle = `${color}${alpha * (isNext ? pulse : 1)})`;
        ctx.lineWidth = width;
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
      if (isNext) {
        // light pillar so the target reads across the island
        const top = this.project(ring.x, ring.y + 420, ring.z);
        const bottom = this.project(ring.x, Math.max(terrainHeight(ring.x, ring.z), 0), ring.z);
        if (top && bottom) {
          const grad = ctx.createLinearGradient(0, top.y, 0, bottom.y);
          grad.addColorStop(0, 'rgba(255,196,80,0)');
          grad.addColorStop(0.5, 'rgba(255,196,80,0.20)');
          grad.addColorStop(1, 'rgba(255,196,80,0.05)');
          ctx.fillStyle = grad;
          const w = clamp(7 * centre.scale, 2, 30);
          ctx.fillRect(centre.x - w / 2, top.y, w, bottom.y - top.y);
        }
        // orbiting sparkle markers
        for (let k = 0; k < 3; k++) {
          const a = time * 1.7 + (k * Math.PI * 2) / 3;
          const mx = ring.x + right.x * Math.cos(a) * ring.radius;
          const my = ring.y + Math.sin(a) * ring.radius;
          const mz = ring.z + right.z * Math.cos(a) * ring.radius;
          const mp = this.project(mx, my, mz);
          if (mp) {
            ctx.fillStyle = 'rgba(255,240,200,0.95)';
            ctx.beginPath(); ctx.arc(mp.x, mp.y, clamp(1.5 * mp.scale, 1.4, 6), 0, Math.PI * 2); ctx.fill();
          }
        }
      }
      // ring number riding the top of the hoop
      const labelP = this.project(ring.x, ring.y + ring.radius + 9, ring.z);
      if (labelP && centre.z < 2600) {
        const size = clamp(15 * centre.scale * 0.14, 10, 30);
        ctx.font = `700 ${size}px "Avenir Next", "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(10,16,30,0.55)';
        ctx.fillText(String(i + 1), labelP.x + 1.5, labelP.y + 1.5);
        ctx.fillStyle = isNext ? '#ffd98a' : 'rgba(220,245,248,0.85)';
        ctx.fillText(String(i + 1), labelP.x, labelP.y);
      }
    }
  }
}

// --- particles ---------------------------------------------------------------
export class Particles {
  constructor() { this.list = []; }
  spawn(x, y, z, vx, vy, vz, life, size, color, gravity = 0, drag = 0) {
    if (this.list.length > 900) this.list.splice(0, this.list.length - 900);
    this.list.push({ x, y, z, vx, vy, vz, life, age: 0, size, color, gravity, drag });
  }
  burst(x, y, z, count, speed, life, size, colors, gravity = -4) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, e = (Math.random() - 0.35) * Math.PI;
      const v = speed * (0.3 + Math.random() * 0.9);
      this.spawn(x, y, z,
        Math.cos(a) * Math.cos(e) * v, Math.sin(e) * v + speed * 0.25, Math.sin(a) * Math.cos(e) * v,
        life * (0.5 + Math.random()), size * (0.6 + Math.random()),
        colors[(Math.random() * colors.length) | 0], gravity, 0.6);
    }
  }
  update(dt) {
    for (const p of this.list) {
      p.age += dt;
      p.vy += p.gravity * dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy *= d; p.vz *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
    this.list = this.list.filter((p) => p.age < p.life);
  }
  draw(renderer) {
    const { ctx } = renderer;
    const sorted = this.list
      .map((p) => ({ p, depth: renderer.depthOf(p.x, p.y, p.z) }))
      .filter((e) => e.depth > 2)
      .sort((a, b) => b.depth - a.depth);
    for (const { p } of sorted) {
      const sp = renderer.project(p.x, p.y, p.z);
      if (!sp) continue;
      const t = p.age / p.life;
      const r = Math.max(1, p.size * sp.scale * (0.6 + t * 1.5));
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}
