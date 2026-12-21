// flight.js — how the Emberwing flies. An arcade model with honest manners:
// throttle and drag set the speed, gravity taxes a climb and pays a dive,
// banked wings turn her, slow flight stalls, and the ground is unforgiving
// except on the strip, aligned and gentle.

import { clamp, lerp, terrainHeight, onRunway, RUNWAY } from './world.js';

export const PLANE = {
  name: 'Emberwing',
  stallSpeed: 24,        // m/s; below this the wing lets go
  rotateSpeed: 30,       // m/s to lift off the strip
  maxSpeed: 118,         // m/s in a dive, throttle wide
  cruiseThrottle: 0.62,
};

export function newFlightState(mission) {
  return {
    // parked at the south threshold, nose north, engine idling
    x: RUNWAY.x, y: RUNWAY.elevation + 2.2, z: RUNWAY.z + RUNWAY.length / 2 - 46,
    heading: 0, pitch: 0, roll: 0,
    speed: 0, throttle: 0, rpm: 0.12,
    fuel: mission.fuel, hull: 100,
    airborne: false, gearDown: true,
    verticalSpeed: 0, gForce: 1, stalled: false,
    onGround: true, crashed: false, crashReason: '',
    landed: false, landingQuality: 0, touchdownSink: 0,
    windX: mission.wind, gust: mission.gust, gustPhase: 0,
    distanceFlown: 0,
  };
}

// Place the plane mid-air: used by the screenshot staging and the title
// attract flight, never by normal play.
export function placeAirborne(s, x, y, z, headingDeg, speed, pitchDeg = 0, rollDeg = 0) {
  s.x = x; s.y = y; s.z = z;
  s.heading = headingDeg * Math.PI / 180;
  s.pitch = pitchDeg * Math.PI / 180;
  s.roll = rollDeg * Math.PI / 180;
  s.speed = speed; s.throttle = 0.72; s.rpm = 0.78;
  s.airborne = true; s.onGround = false; s.gearDown = false;
  return s;
}

export function forwardVector(s) {
  const cp = Math.cos(s.pitch);
  return {
    x: Math.sin(s.heading) * cp,
    y: Math.sin(s.pitch),
    z: -Math.cos(s.heading) * cp,
  };
}

// controls: { pitch: -1..1 (1 = nose up), roll: -1..1 (1 = bank right),
//             throttleDelta, brake: bool }
export function stepFlight(s, controls, dt, time) {
  if (s.crashed) return;
  const events = [];

  // --- engine -------------------------------------------------------------
  s.throttle = clamp(s.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
  const fuelFlow = s.fuel > 0 ? 1 : 0;
  const targetRpm = fuelFlow ? 0.12 + s.throttle * 0.88 : 0;
  s.rpm = lerp(s.rpm, targetRpm, 1 - Math.exp(-dt * 1.6));
  if (s.fuel > 0) s.fuel = Math.max(0, s.fuel - dt * (0.16 + s.throttle * 0.85));

  // --- attitude -------------------------------------------------------------
  const authority = clamp(s.speed / 46, 0.25, 1.25); // controls bite harder with airflow
  if (s.onGround) {
    // rolling: nose stays down until rotation speed, steering with the rudder
    const wantPitch = (s.speed > PLANE.rotateSpeed && controls.pitch > 0.25) ? 0.16 : 0;
    s.pitch = lerp(s.pitch, wantPitch, 1 - Math.exp(-dt * 3));
    s.roll = lerp(s.roll, 0, 1 - Math.exp(-dt * 4));
    s.heading += controls.roll * dt * clamp(s.speed / 22, 0, 1) * 0.5;
    if (s.speed > PLANE.rotateSpeed + 4 && controls.pitch > 0.25) {
      s.onGround = false; s.airborne = true; s.gearDown = false;
      events.push({ type: 'liftoff' });
    }
  } else {
    const rollRate = 1.9 * authority;
    s.roll += controls.roll * rollRate * dt;
    s.roll = clamp(s.roll, -2.35, 2.35);
    // gentle spiral stability: wings drift back toward level when untouched
    if (Math.abs(controls.roll) < 0.05) s.roll = lerp(s.roll, 0, 1 - Math.exp(-dt * 0.55));
    const pitchRate = 0.85 * authority;
    s.pitch += controls.pitch * pitchRate * dt;
    // trim: at cruise the nose seeks level; slow flight drops it (the stall)
    s.stalled = s.speed < PLANE.stallSpeed && s.airborne;
    if (s.stalled) s.pitch -= dt * 0.55;
    else if (Math.abs(controls.pitch) < 0.05) s.pitch = lerp(s.pitch, 0, 1 - Math.exp(-dt * 0.08));
    s.pitch = clamp(s.pitch, -1.15, 1.05);
    // coordinated turn: bank is what turns her, faster means wider
    const turn = 9.81 * Math.tan(clamp(s.roll, -1.25, 1.25)) / Math.max(s.speed, 18);
    s.heading += turn * dt;
    s.gForce = 1 / Math.max(0.34, Math.cos(s.roll));
  }

  // --- speed ------------------------------------------------------------------
  const thrust = s.rpm * 11.2;
  const drag = 0.0016 * s.speed * s.speed + (controls.brake ? 0.0045 * s.speed * s.speed : 0)
             + (s.gearDown && !s.onGround ? 0.00055 * s.speed * s.speed : 0) // gear and flap drag on approach
             + Math.abs(Math.sin(s.roll)) * 0.35;
  const gravityAlongPath = s.onGround ? 0 : 9.81 * Math.sin(s.pitch);
  s.speed += (thrust - drag - gravityAlongPath) * dt;
  if (s.onGround && controls.brake) s.speed -= 9 * dt;
  s.speed = clamp(s.speed, 0, PLANE.maxSpeed + 26);

  // --- move ---------------------------------------------------------------------
  const fwd = forwardVector(s);
  s.gustPhase += dt;
  const gustX = s.gust ? Math.sin(s.gustPhase * 0.9) * s.gust + Math.sin(s.gustPhase * 2.7) * s.gust * 0.4 : 0;
  const prevY = s.y;
  s.x += (fwd.x * s.speed + (s.onGround ? 0 : s.windX + gustX)) * dt;
  s.z += fwd.z * s.speed * dt;
  s.y += fwd.y * s.speed * dt;
  if (s.stalled) s.y -= dt * (PLANE.stallSpeed - s.speed) * 0.55; // mushing sink
  else if (s.airborne && s.speed < 38) s.y -= dt * (38 - s.speed) * 0.16; // slow flight settles
  // power off in the flare, she stops floating and sits down
  if (s.airborne && s.gearDown && s.throttle < 0.2 && s.y < terrainHeight(s.x, s.z) + 11) s.y -= dt * 1.5;
  s.verticalSpeed = dt > 0 ? (s.y - prevY) / dt : 0;
  s.distanceFlown += s.speed * dt;

  // soft world edge: a polite headwind of fate turns you back toward the island
  const range = Math.hypot(s.x, s.z);
  if (range > 4600) {
    const home = Math.atan2(-s.x, s.z);
    let diff = home - s.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    s.heading += clamp(diff, -1, 1) * dt * 0.35;
    events.push({ type: 'edge' });
  }

  // --- ground ---------------------------------------------------------------------
  const ground = terrainHeight(s.x, s.z);
  const gearHeight = 2.2;
  if (s.y <= ground + gearHeight) {
    const sink = -s.verticalSpeed;
    const aligned = Math.abs(Math.sin(s.heading)) < 0.34; // roughly along the strip
    if (onRunway(s.x, s.z, 6) && aligned && Math.abs(s.roll) < 0.3 && sink < 6.5 && s.pitch > -0.12) {
      // a landing (or still rolling): settle onto the strip
      if (!s.onGround && s.airborne) {
        s.touchdownSink = sink;
        s.landingQuality = clamp(1 - sink / 6.5, 0, 1) * clamp(1 - Math.abs(s.roll) / 0.3, 0, 1);
        s.landed = true;
        if (sink > 3.6) { damage(s, (sink - 3.6) * 9, events, 'hard landing'); }
        events.push({ type: 'touchdown', sink, quality: s.landingQuality });
      }
      s.y = RUNWAY.elevation + gearHeight;
      s.onGround = true; s.airborne = false; s.gearDown = true;
      s.pitch = lerp(s.pitch, 0, 0.6);
      if (s.speed < 2.5 && s.landed) events.push({ type: 'stopped' });
    } else if (ground < 1.5 && sink < 4 && s.speed < 46 && Math.abs(s.roll) < 0.35) {
      // a ditching you might walk away from, once
      s.y = gearHeight;
      damage(s, 34, events, 'ditched in the bay');
      s.speed = Math.max(0, s.speed - 26 * dt * 8);
      s.onGround = true; s.airborne = false;
      if (s.speed < 3) crash(s, events, 'Ditched in the bay. The harbour launch is on its way.');
    } else {
      const where = ground < 1.5 ? 'the sea' : onRunway(s.x, s.z, 30) ? 'the strip, badly' : 'the hillside';
      crash(s, events, `You flew into ${where} at ${Math.round(s.speed * 3.6)} km/h.`);
    }
  } else if (s.y > ground + gearHeight + 1 && s.onGround && s.speed > PLANE.rotateSpeed) {
    s.onGround = false; s.airborne = true;
  }
  return events;
}

function damage(s, amount, events, why) {
  s.hull = Math.max(0, s.hull - amount);
  events.push({ type: 'damage', amount, why });
  if (s.hull <= 0) crash(s, events, 'The airframe gave up. She comes apart over the Ember Isles.');
}
export function hurt(s, amount, why) {
  const events = [];
  damage(s, amount, events, why);
  return events;
}
function crash(s, events, reason) {
  if (s.crashed) return;
  s.crashed = true;
  s.crashReason = reason;
  s.hull = 0;
  events.push({ type: 'crash', reason });
}

// Ring check: did the segment prev->now cross the ring's disc?
export function crossedRing(prev, now, ring) {
  const nx = Math.sin(ring.heading), nz = -Math.cos(ring.heading); // ring normal, horizontal
  const dPrev = (prev.x - ring.x) * nx + (prev.z - ring.z) * nz;
  const dNow = (now.x - ring.x) * nx + (now.z - ring.z) * nz;
  if (dPrev === 0 || (dPrev < 0) === (dNow < 0)) return null;
  const t = dPrev / (dPrev - dNow);
  const hx = lerp(prev.x, now.x, t), hy = lerp(prev.y, now.y, t), hz = lerp(prev.z, now.z, t);
  const off = Math.hypot(hx - ring.x, hy - ring.y, hz - ring.z);
  return { through: off <= ring.radius, offCentre: off, rim: off > ring.radius && off <= ring.radius + 7 };
}
