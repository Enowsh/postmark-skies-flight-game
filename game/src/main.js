// main.js — Postmark Skies boot, input, camera, collisions and the loop
// that ties the archipelago, the Gull, the post round and the
// instruments together. Keyboard and mouse both fly her; the title
// screen lets her circle the home island until the pilot takes over.

import { Renderer, flightBasis, add, scale } from './renderer.js';
import { FlightModel, clamp } from './aircraft.js';
import { Missions } from './missions.js';
import { terrainHeight, onRunway, RUNWAY, VILLAGE, LIGHTHOUSE } from './terrain.js';
import { drawHud } from './hud.js';
import { FlightAudio } from './audio.js';

const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const hudCtx = hudCanvas.getContext('2d');
const titleCard = document.getElementById('title-card');
const bannerEl = document.getElementById('banner');
const toastEl = document.getElementById('toast');
const statusEl = document.getElementById('status');

const renderer = new Renderer(glCanvas);
const plane = new FlightModel();
const audio = new FlightAudio();
const particles = [];
let mode = 'title'; // title | flying | paused | crashed
let cameraMode = 'chase';
let time = 0;
let verticalSpeed = 0;
let bannerUntil = 0;
let toastUntil = 0;
let stallHornAt = 0;
let exhaustAt = 0;
const camPos = [0, 300, 1400];
const camLook = [0, 200, 0];

const missions = new Missions((type, data) => {
  if (type === 'score') showToast(`+${data.points} · ${data.why}`);
  if (type === 'banner' && data.text) showBanner(data.text);
  if (type === 'ring') {
    audio.ringChime();
    burst(data.pos, 90, [1.0, 0.78, 0.30], 26, 3.2);
  }
  if (type === 'lighthouse') {
    audio.fanfare();
    burst(data.pos, 70, [1.0, 0.88, 0.55], 20, 2.6);
  }
  if (type === 'drop') audio.dropWhistle();
  if (type === 'parcelLanded') {
    audio.thump(false);
    if (data.miss < 160) audio.fanfare();
    burst(data.pos, 46, [0.95, 0.80, 0.55], 12, 2.2);
  }
});

function showBanner(text, seconds = 3.4) {
  bannerEl.textContent = text;
  bannerEl.classList.remove('hidden');
  bannerUntil = time + seconds;
  statusEl.textContent = text;
}
function showToast(text, seconds = 2.2) {
  toastEl.textContent = text;
  toastEl.classList.remove('hidden');
  toastUntil = time + seconds;
}

function burst(pos, count, colour, speed, size) {
  for (let i = 0; i < count && particles.length < 700; i++) {
    const a = Math.random() * Math.PI * 2;
    const b = Math.acos(2 * Math.random() - 1);
    const v = speed * (0.35 + Math.random() * 0.85);
    particles.push({
      x: pos[0], y: pos[1], z: pos[2],
      vx: Math.sin(b) * Math.cos(a) * v, vy: Math.cos(b) * v + 4, vz: Math.sin(b) * Math.sin(a) * v,
      life: 0, maxLife: 1.1 + Math.random() * 1.3,
      r: colour[0], g: colour[1], b: colour[2], a: 0.95, size: size * (0.6 + Math.random() * 0.8),
      grav: -7,
    });
  }
}

function puff(pos, colour, size, life, drift = [0, 1.5, 0]) {
  if (particles.length >= 700) return;
  particles.push({
    x: pos[0], y: pos[1], z: pos[2],
    vx: drift[0] + (Math.random() - 0.5) * 2, vy: drift[1], vz: drift[2] + (Math.random() - 0.5) * 2,
    life: 0, maxLife: life,
    r: colour[0], g: colour[1], b: colour[2], a: 0.5, size, grav: 0.6,
  });
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life += dt;
    if (p.life >= p.maxLife) { particles.splice(i, 1); continue; }
    p.vy += p.grav * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.a = 0.95 * (1 - p.life / p.maxLife);
  }
}

// ---------- input: mouse steers, keys argue, both are welcome ----------
const keys = new Set();
const mouse = { x: 0, y: 0, active: false };
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  audio.ensure();
  if (e.code === 'Enter') {
    if (mode === 'title' || mode === 'crashed') startFlight();
  }
  if (mode !== 'flying' && mode !== 'paused') return;
  if (e.code === 'KeyC') {
    cameraMode = cameraMode === 'chase' ? 'cockpit' : 'chase';
    showToast(cameraMode === 'cockpit' ? 'Cockpit view' : 'Chase view', 1.2);
  }
  if (e.code === 'KeyM') {
    audio.setMuted(!audio.muted);
    showToast(audio.muted ? 'Sound off' : 'Sound on', 1.2);
  }
  if (e.code === 'KeyP') {
    mode = mode === 'paused' ? 'flying' : 'paused';
    if (mode === 'paused') showBanner('Paused — P to resume', 999);
    else bannerUntil = 0;
  }
  if (e.code === 'KeyX' && mode === 'flying') {
    if (!missions.dropParcel(plane)) showToast('No parcel to drop yet', 1.4);
  }
  if (e.code === 'KeyR' && mode === 'flying') {
    const { fuel, hull } = plane;
    plane.resetAirborne();
    plane.fuel = Math.max(fuel, 45);
    plane.hull = Math.max(hull, 45);
    showBanner('Back in the sky, Gull');
  }
  if (e.code === 'KeyL' && mode === 'flying') {
    plane.resetOnRunway();
    showBanner('On the strip — W for throttle, pull up past 55 kt');
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('mousemove', (e) => {
  mouse.x = clamp((e.clientX / window.innerWidth) * 2 - 1, -1, 1);
  mouse.y = clamp((e.clientY / window.innerHeight) * 2 - 1, -1, 1);
  mouse.active = true;
});
document.getElementById('start-btn').addEventListener('click', () => {
  audio.ensure();
  startFlight();
});

function readInput() {
  let pitch = 0, roll = 0, keySteer = false;
  if (keys.has('ArrowUp')) { pitch += 1; keySteer = true; }
  if (keys.has('ArrowDown')) { pitch -= 1; keySteer = true; }
  if (keys.has('ArrowLeft') || keys.has('KeyA')) { roll -= 1; keySteer = true; }
  if (keys.has('ArrowRight') || keys.has('KeyD')) { roll += 1; keySteer = true; }
  if (!keySteer && mouse.active && mode === 'flying') {
    roll = clamp(mouse.x * 1.35, -1, 1);
    pitch = clamp(-mouse.y * 1.25, -1, 1);
    if (Math.abs(roll) < 0.06) roll = 0;
    if (Math.abs(pitch) < 0.06) pitch = 0;
  }
  return {
    pitch, roll,
    throttleDelta: (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0),
    boost: keys.has('Space'),
  };
}

function startFlight() {
  plane.resetAirborne();
  missions.score = 0;
  missions.sortie = 1;
  missions.reset();
  particles.length = 0;
  mode = 'flying';
  cameraMode = 'chase';
  titleCard.classList.add('hidden');
  const basis = flightBasis(plane.heading, plane.pitch, plane.roll);
  const behind = add(plane.pos, add(scale(basis.f, -30), [0, 9, 0]));
  camPos.splice(0, 3, ...behind);
  showBanner('Thread the golden rings, Gull — mouse steers, W is throttle');
}

// ---------- ground truth: landings, scrapes, and the sea ----------
function groundContact(dt) {
  const ground = Math.max(terrainHeight(plane.pos[0], plane.pos[2]), 0);
  const gearY = ground + 2.75;
  if (plane.pos[1] > gearY) {
    if (plane.landed && plane.speed > 30 && plane.pitch > 0.05) {
      plane.landed = false;
      showToast('Airborne', 1.2);
    }
    return;
  }
  const overStrip = onRunway(plane.pos[0], plane.pos[2], 8);
  const aligned = Math.abs(Math.sin(plane.heading)) < 0.42;
  const wasAirborne = !plane.landed;
  if (overStrip && aligned && Math.abs(plane.roll) < 0.45 && verticalSpeed > -8.5 && plane.speed < 64) {
    plane.pos[1] = RUNWAY.height + 2.75;
    if (wasAirborne) {
      const gentleness = Math.round(clamp(300 - Math.abs(verticalSpeed) * 34 - Math.max(0, plane.speed - 42) * 5, 40, 300));
      audio.thump(verticalSpeed < -5);
      burst([plane.pos[0], plane.pos[1] - 2, plane.pos[2]], 34, [0.92, 0.85, 0.72], 9, 2.4);
      plane.landed = true;
      plane.pitch = Math.min(plane.pitch, 0.03);
      missions.onRunwayLanding(plane, gentleness);
    }
    return;
  }
  if (plane.landed && overStrip) {
    plane.pos[1] = RUNWAY.height + 2.75;
    return;
  }
  // Anything else is a meeting with the landscape.
  const impact = Math.abs(verticalSpeed) + plane.speed * 0.22;
  if (ground <= 0.5 || impact > 26 || plane.hull <= 18) {
    crash(ground <= 0.5 ? 'The Gull ditched in the strait' : 'The Gull met the hillside');
    return;
  }
  plane.hull = Math.max(0, plane.hull - impact * 1.5);
  plane.pos[1] = gearY + 3.5;
  plane.pitch = Math.max(plane.pitch, 0.14);
  plane.speed *= 0.68;
  audio.scrape();
  burst(plane.pos, 40, [0.85, 0.70, 0.50], 13, 2.6);
  showToast(`Scraped the ground — hull ${Math.round(plane.hull)}%`, 1.8);
  if (plane.hull <= 0) crash('The airframe gave up');
}

function crash(message) {
  mode = 'crashed';
  plane.crashed = true;
  plane.speed = 0;
  audio.thump(true);
  burst(plane.pos, 90, [1.0, 0.55, 0.22], 17, 3.6);
  burst(plane.pos, 60, [0.25, 0.24, 0.26], 9, 4.6);
  showBanner(`${message} — Enter to fly again`, 999);
}

// ---------- screenshot states: real poses of the real game ----------
function applyShot(name) {
  titleCard.classList.add('hidden');
  mode = 'flying';
  time = 12.3;
  plane.propAngle = 0.7;
  missions.score = 1250;
  missions.elapsed = 74;
  if (name === 'cover') {
    plane.pos = [-632, 260, 494];
    plane.heading = -0.78;
    plane.pitch = 0.02;
    plane.roll = -0.30;
    plane.speed = 56;
    plane.throttle = 0.78;
    cameraMode = 'chase';
    burst(missions.rings[0].pos, 60, [1.0, 0.78, 0.30], 20, 3.0);
    for (const p of particles) { p.life = p.maxLife * 0.35; p.a = 0.8; }
  } else if (name === 'cockpit') {
    plane.pos = [16, 128, 820];
    plane.heading = 0.015;
    plane.pitch = -0.055;
    plane.roll = 0.03;
    plane.speed = 39;
    plane.throttle = 0.34;
    plane.fuel = 64;
    plane.hull = 88;
    cameraMode = 'cockpit';
    missions.kindIndex = 3;
    missions.rings.forEach((r) => { r.done = true; });
    missions.score = 5180;
    missions.elapsed = 402;
  } else if (name === 'parcel') {
    plane.pos = [1830, 268, 790];
    plane.heading = 0.95;
    plane.pitch = 0.02;
    plane.roll = 0.52;
    plane.speed = 54;
    plane.throttle = 0.74;
    cameraMode = 'chase';
    missions.kindIndex = 2;
    missions.rings.forEach((r) => { r.done = true; });
    missions.score = 3420;
    missions.elapsed = 286;
    missions.parcelAboard = false;
    missions.crate = {
      pos: [1925, 198, 698], vel: [18, -10, -14], visible: true, falling: true,
    };
  } else if (name === 'landing') {
    plane.pos = [8, 46, 470];
    plane.heading = 0.01;
    plane.pitch = 0.045;
    plane.roll = -0.07;
    plane.speed = 36;
    plane.throttle = 0.22;
    plane.fuel = 41;
    plane.hull = 92;
    cameraMode = 'chase';
    missions.kindIndex = 3;
    missions.rings.forEach((r) => { r.done = true; });
    missions.score = 5180;
    missions.elapsed = 431;
    showToast('Final approach · runway lights in sight', 999);
  }
  missions.best = missions.score;
  verticalSpeed = plane.pitch * plane.speed - 1.2;
  snapCamera();
}

function snapCamera() {
  const basis = flightBasis(plane.heading, plane.pitch, plane.roll);
  if (cameraMode === 'cockpit') {
    const eye = add(plane.pos, add(scale(basis.f, 3.4), scale(basis.u, 2.05)));
    camPos.splice(0, 3, ...eye);
    camLook.splice(0, 3, ...add(eye, scale(basis.f, 120)));
  } else {
    const behind = add(plane.pos, add(scale(basis.f, -31), add(scale(basis.u, 8.5), [0, 2.5, 0])));
    camPos.splice(0, 3, ...behind);
    camLook.splice(0, 3, ...add(plane.pos, add(scale(basis.f, 85), [0, 3, 0])));
  }
}

const shotName = new URLSearchParams(location.search).get('shot');
const shotMode = ['cover', 'cockpit', 'parcel', 'landing'].includes(shotName);
if (shotMode) applyShot(shotName);

// ---------- the loop ----------
let lastNow = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastNow) / 1000);
  lastNow = now;
  if (!shotMode) time += dt;

  if (mode === 'title') {
    // Autopilot circuit for the title backdrop.
    const a = time * 0.055;
    plane.pos = [Math.sin(a) * 1050, 285 + Math.sin(time * 0.3) * 22, Math.cos(a) * 1050];
    plane.heading = a + Math.PI / 2 + Math.PI;
    plane.heading = Math.atan2(Math.cos(a), Math.sin(a)) + Math.PI;
    plane.pitch = 0.02;
    plane.roll = 0.38;
    plane.speed = 54;
    plane.throttle = 0.7;
    plane.propAngle += dt * 38;
    const basis = flightBasis(plane.heading, plane.pitch, plane.roll);
    const want = add(plane.pos, add(scale(basis.f, -34), [0, 10, 0]));
    for (let i = 0; i < 3; i++) {
      camPos[i] += (want[i] - camPos[i]) * Math.min(1, dt * 2.2);
      const look = add(plane.pos, scale(basis.f, 70));
      camLook[i] += (look[i] - camLook[i]) * Math.min(1, dt * 3);
    }
  } else if (mode === 'flying' && !shotMode) {
    const input = readInput();
    verticalSpeed = plane.update(dt, input, missions.wind);
    missions.update(dt, plane);
    groundContact(dt);
    if (plane.stalled && time > stallHornAt) {
      audio.stallHorn();
      stallHornAt = time + 0.9;
    }
    // Exhaust and wingtip vapour sell the speed.
    if (time > exhaustAt && plane.throttle > 0.25) {
      exhaustAt = time + 0.045;
      const basis = flightBasis(plane.heading, plane.pitch, plane.roll);
      const tail = add(plane.pos, scale(basis.f, -5.5));
      puff(tail, [0.92, 0.88, 0.84], 1.7 + plane.throttle * 1.6, 0.85,
        scale(basis.f, -9));
      if (Math.abs(plane.roll) > 0.55 || plane.boosting) {
        for (const s of [1, -1]) {
          const tip = add(plane.pos, add(scale(basis.r, s * 7.5), scale(basis.u, 1.5)));
          puff(tip, [1, 1, 1], 2.2, 0.7, scale(basis.f, -6));
        }
      }
    }
    updateParticles(dt);
    audio.update(plane.throttle, plane.speed, true);
    followCamera(dt);
  } else if (mode === 'crashed') {
    updateParticles(dt);
    if (Math.random() < 0.35) puff(add(plane.pos, [0, 2, 0]), [0.22, 0.21, 0.23], 4.5, 2.4);
    audio.update(0, 0, false);
    followCamera(dt);
  }

  if (bannerUntil && time > bannerUntil) {
    bannerEl.classList.add('hidden');
    bannerUntil = 0;
  }
  if (toastUntil && time > toastUntil) {
    toastEl.classList.add('hidden');
    toastUntil = 0;
  }

  const basis = flightBasis(plane.heading, plane.pitch, plane.roll);
  const camUp = cameraMode === 'cockpit'
    ? basis.u
    : add([0, 1, 0], scale(basis.u, 0.32));
  renderer.render({
    time,
    camPos: [...camPos],
    camLook: [...camLook],
    camUp,
    fovY: 1.10 + clamp((plane.speed - 45) / 320, 0, 0.14) + (plane.boosting ? 0.05 : 0),
    plane,
    rings: missions.rings,
    nextRing: missions.kind === 'rings' ? missions.nextRing : -1,
    crate: missions.crate,
    particles,
    beaconAngle: time * 0.45,
    showPlane: true,
    cockpit: cameraMode === 'cockpit',
  });

  // HUD canvas matches the window in CSS pixels, scaled for retina.
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth, h = window.innerHeight;
  if (hudCanvas.width !== w * dpr || hudCanvas.height !== h * dpr) {
    hudCanvas.width = w * dpr;
    hudCanvas.height = h * dpr;
  }
  hudCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (mode !== 'title') {
    drawHud(hudCtx, w, h, { plane, missions, time, cameraMode, verticalSpeed });
  } else {
    hudCtx.clearRect(0, 0, w, h);
  }
}

function followCamera(dt) {
  const basis = flightBasis(plane.heading, plane.pitch, plane.roll);
  if (cameraMode === 'cockpit') {
    snapCamera();
    return;
  }
  const want = add(plane.pos, add(scale(basis.f, -31), add(scale(basis.u, 8.5), [0, 2.5, 0])));
  const look = add(plane.pos, add(scale(basis.f, 85), [0, 3, 0]));
  const k = Math.min(1, dt * 4.2);
  const k2 = Math.min(1, dt * 6);
  for (let i = 0; i < 3; i++) {
    camPos[i] += (want[i] - camPos[i]) * k;
    camLook[i] += (look[i] - camLook[i]) * k2;
  }
  // Never let the chase camera dip under a hillside.
  const floor = Math.max(terrainHeight(camPos[0], camPos[2]), 0) + 4;
  if (camPos[1] < floor) camPos[1] = floor;
}

statusEl.textContent = 'Postmark Skies: press Enter or the take-off button to fly the evening post round.';
requestAnimationFrame(frame);
