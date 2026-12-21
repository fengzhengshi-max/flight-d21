// main.js — EMBERWING: Dawn Patrol over the Ember Isles.
// A complete little flight game in plain canvas: take off from the south
// strip, thread the gold rings over a volcanic island, mind the fuel and the
// hull, and bring her home. This file owns the sortie state machine, scoring,
// and the frame loop; flight.js flies her, render.js draws the island,
// aircraft.js draws the plane, hud.js draws what the pilot reads.

import { MISSIONS, LIGHTS, RUNWAY, clamp, scatterTrees, scatterClouds, terrainHeight } from './world.js';
import { newFlightState, placeAirborne, stepFlight, crossedRing, hurt, forwardVector } from './flight.js';
import { Renderer, Particles } from './render.js';
import { drawChasePlane, drawCockpit, drawPlaneShadow } from './aircraft.js';
import { drawHud, drawTitle, drawDebrief, drawPaused, formatTime } from './hud.js';
import { Input } from './input.js';
import { SoundEngine } from './audio.js';

const canvas = document.getElementById('sky');
const renderer = new Renderer(canvas);
const input = new Input(canvas);
const sound = new SoundEngine();
const particles = new Particles();
const trees = scatterTrees();
const clouds = scatterClouds();

const game = {
  state: 'title',            // title | flying | paused | crashed | complete
  selectedMission: 0,
  mission: MISSIONS[0],
  plane: newFlightState(MISSIONS[0]),
  cameraMode: 'chase',       // chase | cockpit
  ringIndex: 0,
  score: 0,
  combo: 0,
  elapsed: 0,
  timerRunning: false,
  time: 0,
  message: '',
  messageSub: '',
  messageUntil: 0,
  resultLine: '',
  stars: 0,
  shake: 0,
  endTimer: 0,
  cardRects: [],
  refuelled: false,
  currentTarget() {
    if (this.ringIndex < this.mission.rings.length) {
      const ring = this.mission.rings[this.ringIndex];
      return { x: ring.x, y: ring.y, z: ring.z, label: `RING ${this.ringIndex + 1}` };
    }
    if (this.mission.finish === 'land') {
      return { x: RUNWAY.x, y: RUNWAY.elevation + 30, z: RUNWAY.z, label: 'RUNWAY 36' };
    }
    return null;
  },
};

function say(message, sub = '', seconds = 2.6) {
  game.message = message;
  game.messageSub = sub;
  game.messageUntil = game.time + seconds;
}

function startSortie(index) {
  game.selectedMission = index;
  game.mission = MISSIONS[index];
  game.plane = newFlightState(game.mission);
  game.ringIndex = 0;
  game.score = 0;
  game.combo = 0;
  game.elapsed = 0;
  game.timerRunning = false;
  game.state = 'flying';
  game.cameraMode = 'chase';
  game.refuelled = false;
  particles.list.length = 0;
  say(game.mission.name, 'W for throttle — rotate at 110 km/h, then chase the gold ring', 4);
}

function completeSortie() {
  const plane = game.plane;
  const timeBonus = Math.max(0, Math.round((game.mission.par - game.elapsed) * 12));
  const fuelBonus = Math.round(plane.fuel * 4);
  const hullBonus = Math.round(plane.hull * 3);
  game.score += timeBonus + fuelBonus + hullBonus;
  const maxScore = game.mission.rings.length * 800 + 1400;
  game.stars = game.score > maxScore * 0.72 ? 3 : game.score > maxScore * 0.48 ? 2 : 1;
  game.resultLine = game.mission.finish === 'land'
    ? `Down safe with ${Math.round(plane.fuel)}% fuel to spare. The tower logs another dawn patrol.`
    : `Course clear in ${formatTime(game.elapsed)}. Time bonus +${timeBonus}, fuel +${fuelBonus}, hull +${hullBonus}.`;
  game.state = 'complete';
  game.endTimer = 0;
  sound.fanfare();
  particles.burst(plane.x, plane.y + 6, plane.z, 90, 26, 1.6, 1.1,
    ['#ffb35c', '#ffd98a', '#8fe3a8', '#fff6e0'], -6);
}

function onFlightEvents(events) {
  const plane = game.plane;
  for (const ev of events) {
    if (ev.type === 'liftoff') {
      say('AIRBORNE', 'Gear up. The gold ring is yours to thread.', 2.4);
      sound.blip(520, 780, 0.22, 0.07, 'triangle');
    } else if (ev.type === 'touchdown') {
      sound.thud();
      game.shake = Math.max(game.shake, ev.sink * 0.12);
      const quality = ev.quality > 0.8 ? 'A greaser. The tower applauds.' :
        ev.quality > 0.5 ? 'Firm, but she is down in one piece.' : 'That arrival rattled the rivets.';
      say('TOUCHDOWN', quality, 3);
      if (game.mission.finish === 'land' && game.ringIndex >= game.mission.rings.length) {
        game.score += Math.round(ev.quality * 800);
      }
    } else if (ev.type === 'stopped') {
      if (game.mission.finish === 'land' && game.ringIndex >= game.mission.rings.length) {
        completeSortie();
      } else if (!game.refuelled || plane.fuel < 60) {
        plane.fuel = 100;
        plane.hull = Math.min(100, plane.hull + 45);
        game.refuelled = true;
        say('REFUELLED & PATCHED', 'Full tank, patched hull. Throttle up when ready.', 3.4);
        sound.blip(440, 660, 0.3, 0.08, 'triangle');
      }
    } else if (ev.type === 'damage') {
      game.shake = Math.max(game.shake, 0.55);
      sound.scrape();
      say('DAMAGE', `${ev.why} — hull ${Math.round(plane.hull)}%`, 2.2);
    } else if (ev.type === 'crash') {
      game.state = 'crashed';
      game.endTimer = 0;
      game.shake = 1.4;
      sound.crashBoom();
      particles.burst(plane.x, plane.y + 3, plane.z, 160, 34, 2.2, 1.5,
        ['#ff8a3c', '#ffb35c', '#5a5a5a', '#2e2e2e', '#fff0c8'], -7);
    } else if (ev.type === 'edge') {
      if (game.time - (game.edgeWarnedAt || -9) > 8) {
        game.edgeWarnedAt = game.time;
        say('OPEN SEA', 'Nothing out there but weather. Turn back to the Ember Isles.', 3);
      }
    }
  }
}

function checkRing(prev, now) {
  if (game.ringIndex >= game.mission.rings.length) return;
  const ring = game.mission.rings[game.ringIndex];
  const hit = crossedRing(prev, now, ring);
  if (!hit) return;
  if (hit.through) {
    game.combo += 1;
    const centreBonus = Math.round((1 - hit.offCentre / ring.radius) * 300);
    const points = 500 + centreBonus + (game.combo - 1) * 50;
    game.score += points;
    game.ringIndex += 1;
    sound.ringChime(game.combo);
    particles.burst(ring.x, ring.y, ring.z, 70, 30, 1.3, 1.0,
      ['#ffb35c', '#ffd98a', '#fff6e0', '#8fe3a8'], -2);
    if (game.ringIndex >= game.mission.rings.length) {
      if (game.mission.finish === 'land') {
        say('ALL RINGS CLEAR', 'Now bring her home: land on runway 36, gentle and aligned.', 4);
      } else {
        say('FINAL RING!', `+${points} — course clear`, 2.6);
        completeSortie();
      }
    } else {
      say(`RING ${game.ringIndex} CLEAR  +${points}`,
        centreBonus > 210 ? 'Dead centre. Beautiful flying.' : `Next ring ${game.ringIndex + 1} is lit gold.`, 2.4);
    }
  } else if (hit.rim) {
    game.combo = 0;
    sound.scrape();
    game.shake = Math.max(game.shake, 0.5);
    onFlightEvents(hurt(game.plane, 7, 'clipped the ring rim'));
    say('CLIPPED THE RIM', 'Hull scratched. The ring still counts as unflown.', 2.4);
  } else if (hit.offCentre < ring.radius * 2.6) {
    game.combo = 0;
    say('MISSED THE RING', 'Circle back and thread it clean.', 2.4);
  }
}

function spawnTrailParticles(dt) {
  const plane = game.plane;
  if (game.state !== 'flying') return;
  const fwd = forwardVector(plane);
  // exhaust puffs, thicker at full throttle
  if (plane.rpm > 0.3 && Math.random() < dt * 26 * plane.rpm) {
    particles.spawn(
      plane.x - fwd.x * 9, plane.y - 0.6, plane.z - fwd.z * 9,
      -fwd.x * 14, -1.5, -fwd.z * 14,
      0.85, 0.85, 'rgba(235,230,220,0.75)', 1.2, 1.4);
  }
  // wingtip streamers under g
  if (plane.gForce > 1.7 && plane.airborne) {
    const right = { x: Math.cos(plane.heading), z: Math.sin(plane.heading) };
    for (const side of [-1, 1]) {
      particles.spawn(
        plane.x + right.x * side * 11, plane.y, plane.z + right.z * side * 11,
        -fwd.x * 8, -0.6, -fwd.z * 8, 0.7, 0.55, 'rgba(255,255,255,0.8)', 0, 1);
    }
  }
  // dust on the strip, spray low over the bay
  const ground = terrainHeight(plane.x, plane.z);
  if (plane.onGround && plane.speed > 16 && Math.random() < dt * 30) {
    particles.spawn(plane.x, plane.y - 1.6, plane.z,
      -fwd.x * 9 + (Math.random() - 0.5) * 4, 2.2, -fwd.z * 9,
      0.9, 1.15, 'rgba(214,196,160,0.8)', -1, 1.2);
  } else if (plane.airborne && ground < 1 && plane.y < 26 && plane.speed > 40 && Math.random() < dt * 22) {
    particles.spawn(plane.x, 1.2, plane.z,
      -fwd.x * 12, 3.4, -fwd.z * 12, 0.8, 1.0, 'rgba(220,245,248,0.85)', -6, 0.8);
  }
}

// Title attract: the Emberwing flies a lazy circuit of the bay on her own.
function stepAttract(dt) {
  const plane = game.plane;
  plane.heading += dt * 0.105;
  plane.roll = -0.34 + Math.sin(game.time * 0.4) * 0.05;
  plane.pitch = Math.sin(game.time * 0.55) * 0.045;
  plane.speed = 64;
  plane.rpm = 0.72; plane.throttle = 0.66;
  plane.airborne = true; plane.onGround = false; plane.gearDown = false;
  plane.gForce = 1.08;
  plane.verticalSpeed = Math.cos(game.time * 0.55) * 2.4;
  const fwd = forwardVector(plane);
  plane.x += fwd.x * plane.speed * dt;
  plane.z += fwd.z * plane.speed * dt;
  plane.y = 265 + Math.sin(game.time * 0.55) * 26;
  // keep the circuit centred over the bay south of Mount Cinder
  const dx = plane.x - -80, dz = plane.z - 180;
  const dist = Math.hypot(dx, dz);
  if (dist > 640) {
    const want = Math.atan2(-dx, dz) + Math.PI / 2.6;
    let diff = want - plane.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    plane.heading += clamp(diff, -1, 1) * dt * 0.4;
  }
}

function handleKeys() {
  for (const code of input.takeEvents()) {
    sound.unlock();
    if (code === 'KeyM') { say(sound.toggleMute() ? 'SOUND OFF' : 'SOUND ON', '', 1.2); continue; }
    if (game.state === 'title') {
      if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') {
        game.selectedMission = Number(code.slice(-1)) - 1;
        game.mission = MISSIONS[game.selectedMission];
      } else if (code === 'Enter' || code === 'Space') startSortie(game.selectedMission);
    } else if (game.state === 'flying') {
      if (code === 'KeyC') game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
      else if (code === 'KeyP' || code === 'Escape') game.state = 'paused';
      else if (code === 'KeyR') startSortie(game.selectedMission);
      else if (code === 'KeyT') goTitle();
    } else if (game.state === 'paused') {
      if (code === 'KeyP' || code === 'Escape' || code === 'Enter') game.state = 'flying';
      else if (code === 'KeyR') startSortie(game.selectedMission);
      else if (code === 'KeyT') goTitle();
    } else if (game.state === 'crashed' || game.state === 'complete') {
      if (code === 'Enter' || code === 'Space' || code === 'KeyR') startSortie(game.selectedMission);
      else if (code === 'KeyT') goTitle();
    }
  }
  for (const click of input.takeClicks()) {
    sound.unlock();
    if (game.state === 'title') {
      const hit = game.cardRects.findIndex((r) =>
        click.x >= r.x && click.x <= r.x + r.w && click.y >= r.y && click.y <= r.y + r.h);
      if (hit >= 0 && hit !== game.selectedMission) {
        game.selectedMission = hit;
        game.mission = MISSIONS[hit];
      } else {
        startSortie(game.selectedMission);
      }
    } else if (game.state === 'crashed' || game.state === 'complete') {
      if (game.endTimer > 1.2) startSortie(game.selectedMission);
    }
  }
}

function goTitle() {
  game.state = 'title';
  game.mission = MISSIONS[game.selectedMission];
  game.plane = newFlightState(game.mission);
  placeAirborne(game.plane, -80, 265, 820, 350, 64, 0, -19);
  game.ringIndex = 0;
  game.score = 0;
}

function update(dt) {
  game.time += dt;
  handleKeys();
  particles.update(dt);
  game.shake = Math.max(0, game.shake - dt * 1.7);

  if (game.state === 'title') {
    stepAttract(dt);
  } else if (game.state === 'flying') {
    const controls = input.controls();
    if (!game.timerRunning && (game.plane.throttle > 0.05 || controls.throttleDelta > 0)) game.timerRunning = true;
    if (game.timerRunning) game.elapsed += dt;
    // two physics substeps so a fast ring crossing is never tunnelled through
    for (let i = 0; i < 2; i++) {
      const prev = { x: game.plane.x, y: game.plane.y, z: game.plane.z };
      const events = stepFlight(game.plane, controls, dt / 2, game.time) || [];
      onFlightEvents(events);
      if (game.state === 'flying') checkRing(prev, game.plane);
      if (game.state !== 'flying') break;
    }
    spawnTrailParticles(dt);
    // Stopped on the strip (even if she rolled past the far threshold and
    // the ground event never fired): finish the landing sortie, or refuel.
    const plane = game.plane;
    if (plane.airborne) game.stopHandled = false;
    if (game.state === 'flying' && plane.landed && plane.onGround && plane.speed < 2.5 && !game.stopHandled) {
      game.stopHandled = true;
      onFlightEvents([{ type: 'stopped' }]);
    }
  } else if (game.state === 'crashed' || game.state === 'complete') {
    game.endTimer += dt;
    if (game.state === 'complete' && game.plane.airborne) {
      // victory lap: she keeps flying gently behind the debrief
      const plane = game.plane;
      plane.roll *= 0.995;
      plane.pitch *= 0.995;
      const fwd = forwardVector(plane);
      plane.x += fwd.x * plane.speed * dt;
      plane.y += fwd.y * plane.speed * dt;
      plane.z += fwd.z * plane.speed * dt;
    }
  }
  sound.update(game.plane, game.state === 'flying');
}

function draw() {
  const { ctx, W, H } = renderer;
  const light = LIGHTS[game.mission.light];
  renderer.setCameraFromPlane(game.plane, game.state === 'title' ? 'chase' : game.cameraMode);
  if (game.shake > 0.01) {
    renderer.cam.pitch += (Math.random() - 0.5) * game.shake * 0.03;
    renderer.cam.roll += (Math.random() - 0.5) * game.shake * 0.05;
    renderer.buildBasis();
  }
  renderer.beginFrame(light, game.time);
  renderer.drawTerrain();
  renderer.drawRunway(game.time);
  renderer.drawBuildings();
  renderer.drawTrees(trees);
  drawPlaneShadow(renderer, game.plane);
  renderer.drawRings(game.mission.rings, game.ringIndex, game.time);
  particles.draw(renderer);
  renderer.drawClouds(clouds);

  const stick = input.stick();
  if (game.state !== 'crashed') {
    if (game.cameraMode === 'cockpit' && game.state !== 'title') {
      drawCockpit(ctx, W, H, game.plane, stick, game.time);
    } else {
      drawChasePlane(ctx, W, H, game.plane, stick, game.time);
    }
  }

  if (game.state === 'title') {
    drawTitle(ctx, W, H, game, MISSIONS);
  } else if (game.state === 'paused') {
    drawHud(ctx, W, H, game, renderer);
    drawPaused(ctx, W, H);
  } else if ((game.state === 'crashed' || game.state === 'complete') && game.endTimer > 1.15) {
    drawDebrief(ctx, W, H, game);
  } else {
    drawHud(ctx, W, H, game, renderer);
  }
}

// --- screenshot staging --------------------------------------------------------
// ?shot=cover|cockpit|landing|title freezes a composed moment of real
// gameplay so the entry screenshots are honest renders of this code.
function stageShot(name) {
  game.time = 14.35;
  if (name === 'cover') {
    // over the bay at first light, ring 1 dead ahead, Mount Cinder behind it
    startSortie(0);
    game.ringIndex = 0;
    game.score = 0;
    game.elapsed = 24;
    placeAirborne(game.plane, -368, 168, 925, 2, 63, 2, -14);
    game.plane.fuel = 96;
    say('DAWN PATROL', 'Ring 1 ahead — thread it clean, then climb for the foothills.', 99);
  } else if (name === 'cockpit') {
    startSortie(1);
    game.ringIndex = 1;
    game.score = 690;
    game.elapsed = 38;
    game.cameraMode = 'cockpit';
    placeAirborne(game.plane, -372, 322, 352, -31, 66, 1, -9);
    game.plane.fuel = 74;
    say('RING 1 CLEAR  +690', 'Crosswind from the west — crab into it.', 99);
  } else if (name === 'landing') {
    startSortie(2);
    game.ringIndex = game.mission.rings.length;
    game.score = 3980;
    game.elapsed = 168;
    placeAirborne(game.plane, RUNWAY.x + 8, 96, RUNWAY.z + 575, 358, 43, -4, 3);
    game.plane.gearDown = true;
    game.plane.throttle = 0.34;
    game.plane.rpm = 0.42;
    game.plane.fuel = 21;
    say('FINAL APPROACH', 'Two white, two red — you are on the glidepath.', 99);
  } else if (name === 'title') {
    goTitle();
    game.plane.x = -520; game.plane.y = 330; game.plane.z = 880;
    game.plane.heading = 0.42; game.plane.roll = -0.3; game.plane.pitch = 0.02;
  }
  game.messageUntil = game.time + 99;
}

function frame(now) {
  requestAnimationFrame(frame);
  if (!frame.last) frame.last = now;
  const dt = clamp((now - frame.last) / 1000, 0, 0.05);
  frame.last = now;
  if (!shotMode) update(dt);
  draw();
}

const params = new URLSearchParams(window.location.search);
const shotMode = params.get('shot');
renderer.resize();
window.addEventListener('resize', () => renderer.resize());
if (shotMode) stageShot(shotMode);
else goTitle();
window.__emberwing = game;
requestAnimationFrame(frame);
