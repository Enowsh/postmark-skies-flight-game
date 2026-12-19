// aircraft.js — the mail plane "Gilded Gull" and how she flies.
// Geometry is lofted and boxed in code (cream fuselage, post-box red
// wings, brass spinner); the flight model is arcade-honest: throttle
// discipline matters, climbs bleed speed, slow flight stalls, and a
// banked wing is what turns her. Model space: x right, y up, nose -z.

import { Geo } from './renderer.js';

const CREAM = [0.96, 0.90, 0.78];
const POST_RED = [0.72, 0.20, 0.14];
const POST_RED_DARK = [0.55, 0.15, 0.11];
const BRASS = [0.85, 0.62, 0.25];
const GLASS = [0.10, 0.22, 0.34];
const TYRE = [0.12, 0.12, 0.14];
const WOOD = [0.45, 0.30, 0.18];

function beam(g, a, b, thickness, colour) {
  // A square-section strut between two points.
  const dir = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(...dir) || 1;
  const d = dir.map((v) => v / len);
  const side = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = norm(cross(d, side));
  const v = cross(d, u);
  const t = thickness / 2;
  const corner = (p, su, sv) => [
    p[0] + (u[0] * su + v[0] * sv) * t,
    p[1] + (u[1] * su + v[1] * sv) * t,
    p[2] + (u[2] * su + v[2] * sv) * t,
  ];
  const A = [corner(a, -1, -1), corner(a, 1, -1), corner(a, 1, 1), corner(a, -1, 1)];
  const B = [corner(b, -1, -1), corner(b, 1, -1), corner(b, 1, 1), corner(b, -1, 1)];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    g.quad(A[i], A[j], B[j], B[i], colour);
  }
}
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

// Lofted fuselage: octagonal rings from spinner to tail post.
function loftFuselage(g) {
  const stations = [
    // [z, radiusX, radiusY, centreY]
    [-5.4, 0.55, 0.62, 0.35],
    [-4.6, 0.95, 1.05, 0.32],
    [-3.2, 1.08, 1.18, 0.30],
    [-1.2, 1.05, 1.22, 0.34],
    [0.8, 0.94, 1.10, 0.40],
    [2.6, 0.72, 0.88, 0.52],
    [4.4, 0.42, 0.60, 0.68],
    [5.6, 0.16, 0.34, 0.82],
  ];
  const sides = 10;
  const ring = ([z, rx, ry, cy]) => {
    const pts = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      pts.push([Math.cos(a) * rx, cy + Math.sin(a) * ry, z]);
    }
    return pts;
  };
  for (let s = 0; s < stations.length - 1; s++) {
    const r0 = ring(stations[s]), r1 = ring(stations[s + 1]);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      // A post-box red cheatline runs along her flank.
      const flank = Math.abs(Math.sin((i / sides) * Math.PI * 2)) < 0.36;
      const colour = s === 0 ? POST_RED : (flank ? POST_RED : CREAM);
      g.quad(r0[i], r0[j], r1[j], r1[i], colour);
    }
  }
}

// A tapered wing panel from root to tip, slight dihedral built in.
function wingPanel(g, side, rootX, tipX, rootChord, tipChord, y, z, thickness, colour) {
  const dihedral = Math.abs(tipX - rootX) * 0.055;
  const r = [
    [rootX, y, z - rootChord / 2], [rootX, y, z + rootChord / 2],
    [rootX, y + thickness, z + rootChord / 2], [rootX, y + thickness, z - rootChord / 2],
  ];
  const t = [
    [tipX, y + dihedral, z - tipChord / 2 + 0.35], [tipX, y + dihedral, z + tipChord / 2 + 0.35],
    [tipX, y + dihedral + thickness * 0.7, z + tipChord / 2 + 0.35],
    [tipX, y + dihedral + thickness * 0.7, z - tipChord / 2 + 0.35],
  ];
  const flip = side < 0;
  const quad = (a, b, c, d, col) => (flip ? g.quad(b, a, d, c, col) : g.quad(a, b, c, d, col));
  quad(r[3], r[2], t[2], t[3], colour);                       // top
  quad(r[0], r[1], t[1], t[0], [colour[0] * 0.72, colour[1] * 0.72, colour[2] * 0.72]); // underside
  quad(r[0], r[3], t[3], t[0], [colour[0] * 0.9, colour[1] * 0.9, colour[2] * 0.9]);    // leading edge
  quad(r[2], r[1], t[1], t[2], [colour[0] * 0.8, colour[1] * 0.8, colour[2] * 0.8]);    // trailing edge
  quad(t[0], t[1], t[2], t[3], CREAM);                        // cream tip cap
}

export function buildAircraft() {
  const g = new Geo();
  loftFuselage(g);
  // Main wing high on the fuselage, red with cream tips; tail feathers.
  wingPanel(g, 1, 0.4, 7.6, 2.5, 1.55, 1.28, -1.15, 0.30, POST_RED);
  wingPanel(g, -1, -0.4, -7.6, 2.5, 1.55, 1.28, -1.15, 0.30, POST_RED);
  wingPanel(g, 1, 0.15, 3.1, 1.5, 1.0, 0.95, 5.05, 0.20, POST_RED_DARK);
  wingPanel(g, -1, -0.15, -3.1, 1.5, 1.0, 0.95, 5.05, 0.20, POST_RED_DARK);
  // Fin and rudder with a cream flash.
  g.quad([0, 0.95, 3.9], [0, 0.95, 5.75], [0, 2.85, 5.75], [0, 2.5, 4.7], POST_RED);
  g.quad([0.09, 1.7, 4.55], [0.09, 1.7, 5.7], [0.09, 2.8, 5.7], [0.09, 2.45, 4.95], CREAM);
  g.quad([-0.09, 1.7, 5.7], [-0.09, 1.7, 4.55], [-0.09, 2.45, 4.95], [-0.09, 2.8, 5.7], CREAM);
  // Glasshouse canopy with brass frames.
  g.box([0, 1.52, -1.15], [0.72, 0.52, 1.35], GLASS);
  g.box([0, 1.98, -1.15], [0.76, 0.10, 1.40], BRASS);
  g.box([0, 1.52, -2.42], [0.74, 0.54, 0.10], BRASS);
  g.box([0, 1.52, 0.12], [0.74, 0.54, 0.10], BRASS);
  // Wing struts down to the gear legs, fixed tail-dragger undercarriage.
  for (const s of [1, -1]) {
    beam(g, [s * 3.4, 1.42, -1.9], [s * 1.15, -1.55, -2.15], 0.14, CREAM);
    beam(g, [s * 3.4, 1.42, -0.45], [s * 1.15, -1.55, -2.15], 0.14, CREAM);
    beam(g, [s * 0.55, -0.75, -2.6], [s * 1.25, -1.75, -2.15], 0.20, POST_RED_DARK);
    beam(g, [s * 0.55, -0.75, -1.55], [s * 1.25, -1.75, -2.15], 0.20, POST_RED_DARK);
    // Wheel: tyre disc with a brass hub, axle across x.
    const cx = s * 1.38, cy = -1.95, cz = -2.15, r = 0.78, w = 0.30;
    for (let i = 0; i < 12; i++) {
      const a0 = (i / 12) * Math.PI * 2, a1 = ((i + 1) / 12) * Math.PI * 2;
      const p = (a, dx) => [cx + dx, cy + Math.cos(a) * r, cz + Math.sin(a) * r];
      g.quad(p(a0, -w / 2), p(a1, -w / 2), p(a1, w / 2), p(a0, w / 2), TYRE);
      g.tri([cx + s * w / 2, cy, cz], p(a1, s * w / 2), p(a0, s * w / 2), BRASS);
    }
    // Exhaust stub and a mail sack slung under each wing root.
    beam(g, [s * 0.95, -0.25, -4.3], [s * 1.15, -0.55, -3.4], 0.22, [0.30, 0.28, 0.28]);
    g.box([s * 1.9, 0.62, -1.0], [0.55, 0.62, 0.85], [0.58, 0.46, 0.30]);
  }
  beam(g, [0, 0.35, 5.45], [0, -0.55, 5.75], 0.14, POST_RED_DARK); // tail skid
  // Brass spinner at the nose (propeller blades are drawn separately).
  g.box([0, 0.35, -5.75], [0.40, 0.40, 0.55], BRASS);
  g.box([0, 0.35, -6.25], [0.20, 0.20, 0.30], BRASS);
  return g;
}

export function buildPropeller() {
  const g = new Geo();
  // Two wooden blades with brass tips; the blur disc is built separately.
  for (const s of [1, -1]) {
    g.box([0, s * 1.85, 0], [0.30, 1.85, 0.07], WOOD);
    g.box([0, s * 3.45, 0], [0.32, 0.42, 0.08], BRASS);
  }
  return g;
}

export function buildPropDisc() {
  const g = new Geo();
  const disc = [0.94, 0.90, 0.82];
  for (let i = 0; i < 28; i++) {
    const a0 = (i / 28) * Math.PI * 2, a1 = ((i + 1) / 28) * Math.PI * 2;
    g.tri([0, 0, 0.03],
      [Math.cos(a0) * 3.8, Math.sin(a0) * 3.8, 0.03],
      [Math.cos(a1) * 3.8, Math.sin(a1) * 3.8, 0.03], disc);
  }
  return g;
}

// ---------- flight model ----------
export class FlightModel {
  constructor() { this.resetAirborne(); }

  resetAirborne() {
    this.pos = [-420, 235, 1050];
    this.heading = -0.42;      // toward the first ring, north-west-ish
    this.pitch = 0.02;
    this.roll = 0;
    this.speed = 52;           // m/s
    this.throttle = 0.72;
    this.fuel = 100;
    this.hull = 100;
    this.propAngle = 0;
    this.stalled = false;
    this.landed = false;
    this.crashed = false;
    this.boosting = false;
  }

  resetOnRunway() {
    this.resetAirborne();
    this.pos = [0, 13.4, 235];
    this.heading = Math.PI;    // nose north, down the strip (heading 0 = north = -z, so start facing -z)
    this.heading = 0;
    this.speed = 0;
    this.throttle = 0;
    this.landed = true;
  }

  get altitude() { return this.pos[1]; }
  get headingDeg() { return ((this.heading * 180 / Math.PI) % 360 + 360) % 360; }
  get knots() { return this.speed * 1.944; }

  /**
   * input: { pitch: -1..1 desired, roll: -1..1 desired,
   *          throttleDelta: -1..1, boost: bool }
   * Returns vertical speed m/s for the HUD and landing judgement.
   */
  update(dt, input, wind) {
    if (this.crashed) return 0;
    this.throttle = clamp(this.throttle + input.throttleDelta * dt * 0.55, 0, 1);
    this.boosting = input.boost && this.fuel > 0 && !this.landed;
    if (this.fuel <= 0) this.throttle = Math.max(0, this.throttle - dt * 0.4);

    const authority = clamp(this.speed / 46, 0.25, 1.25);
    let wantPitch = input.pitch * 0.58;
    const wantRoll = input.roll * 1.05;
    this.stalled = this.speed < 25 && !this.landed && this.pitch > 0.10;
    if (this.stalled) wantPitch = -0.30; // nose drops until speed returns
    if (this.landed && this.speed < 27) wantPitch = Math.min(wantPitch, 0.02);

    this.pitch += (wantPitch - this.pitch) * Math.min(1, dt * 2.6 * authority);
    this.roll += (wantRoll - this.roll) * Math.min(1, dt * 3.4 * authority);
    if (this.landed) this.roll *= Math.max(0, 1 - dt * 4);

    // A banked wing turns her; rudder-ish yaw keeps ground steering alive.
    const turnRate = this.landed
      ? input.roll * 0.35 * clamp(this.speed / 18, 0, 1)
      : (9.8 * Math.tan(clamp(this.roll, -1.15, 1.15)) / Math.max(this.speed, 18)) * 2.05;
    this.heading += turnRate * dt;

    const targetSpeed = this.fuel > 0
      ? 13 + this.throttle * 60 + (this.boosting ? 17 : 0) - Math.sin(this.pitch) * 30
      : 16 - Math.sin(this.pitch) * 26;
    const accel = this.landed ? 0.55 : 0.42;
    this.speed += (targetSpeed - this.speed) * Math.min(1, dt * accel);
    if (this.landed && this.throttle < 0.08) this.speed = Math.max(0, this.speed - dt * 7);
    this.speed = clamp(this.speed, 0, 98);

    const cp = Math.cos(this.pitch);
    const sink = this.landed ? 0
      : Math.max(0, 27 - this.speed) * 0.42 + (1 - this.throttle) * 1.1 + Math.abs(this.roll) * 1.6;
    const vy = this.landed ? 0 : Math.sin(this.pitch) * this.speed - sink;
    this.pos[0] += (Math.sin(this.heading) * cp * this.speed + (wind ? wind[0] : 0)) * dt;
    this.pos[2] += (-Math.cos(this.heading) * cp * this.speed + (wind ? wind[1] : 0)) * dt;
    this.pos[1] += vy * dt;
    if (this.pos[1] > 950) this.pos[1] = 950;

    this.propAngle += dt * (4 + this.throttle * 46 + this.speed * 0.22);
    if (!this.landed || this.throttle > 0.05) {
      this.fuel = Math.max(0, this.fuel - dt * (0.05 + this.throttle * 0.20 + (this.boosting ? 0.70 : 0)));
    }
    return vy;
  }
}

export function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
