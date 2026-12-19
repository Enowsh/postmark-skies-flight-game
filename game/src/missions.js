// missions.js — the evening post round: a ring circuit over the
// archipelago, a lighthouse low pass, a parcel drop on the village
// green, and the landing home. Each leg pays score, the clock and the
// fuel gauge argue with each other, and every finished round raises
// the wind for the next.

import { terrainHeight, LIGHTHOUSE, VILLAGE, RUNWAY } from './terrain.js';

// Ring circuit, flown in order. Headings are derived from the leg to
// the next ring so each hoop faces the pilot who is coming for it.
const RING_COURSE = [
  [-820, 242, 300],    // out over the home strait
  [-1480, 312, -820],  // climbing toward the snow peaks
  [-380, 352, -2020],  // across the north island shoulder
  [1180, 308, -1760],  // down to the harbour ridge
  [2240, 262, -280],   // east village approach
  [2020, 248, 1160],   // turning south along the coast
  [680, 282, 2140],    // over the high south-east island
  [-960, 258, 1720],   // homeward, lighthouse rock in sight
];

export const MISSION_KINDS = ['rings', 'lighthouse', 'parcel', 'landing'];

export class Missions {
  constructor(onEvent) {
    this.onEvent = onEvent || (() => {});
    this.sortie = 1;
    this.score = 0;
    this.best = 0;
    this.reset();
  }

  reset() {
    this.kindIndex = 0;
    this.rings = RING_COURSE.map((pos, i) => {
      const next = RING_COURSE[(i + 1) % RING_COURSE.length];
      const heading = Math.atan2(next[0] - pos[0], -(next[2] - pos[2]));
      const lift = (this.sortie - 1) * 14;
      return { pos: [pos[0], pos[1] + lift, pos[2]], heading, done: false };
    });
    this.nextRing = 0;
    this.crate = { pos: [0, -100, 0], vel: [0, 0, 0], visible: false, falling: false };
    this.parcelAboard = true;
    this.elapsed = 0;
    this.legsDone = 0;
  }

  get kind() { return MISSION_KINDS[this.kindIndex]; }

  /** Where the pilot should point the nose, and what to call it. */
  get target() {
    switch (this.kind) {
      case 'rings': {
        const ring = this.rings[this.nextRing];
        return { pos: ring.pos, label: `Delivery ring ${this.nextRing + 1} of ${this.rings.length}` };
      }
      case 'lighthouse': {
        const h = terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);
        return { pos: [LIGHTHOUSE.x, h + 74, LIGHTHOUSE.z], label: 'Buzz the lighthouse — low and close' };
      }
      case 'parcel': {
        const h = terrainHeight(VILLAGE.x, VILLAGE.z);
        return { pos: [VILLAGE.x, h + 6, VILLAGE.z], label: 'Drop the parcel on the village green (X)' };
      }
      default:
        return { pos: [RUNWAY.x, RUNWAY.height + 30, RUNWAY.z], label: 'Land on the home runway — gently' };
    }
  }

  get wind() {
    // A freshening evening breeze, stronger every finished round.
    const base = 1.6 + (this.sortie - 1) * 1.5;
    return [base, base * 0.35];
  }

  addScore(points, why) {
    this.score += points;
    this.best = Math.max(this.best, this.score);
    this.onEvent('score', { points, why, total: this.score });
  }

  advanceLeg(banner) {
    this.legsDone++;
    this.kindIndex++;
    if (this.kindIndex >= MISSION_KINDS.length) {
      this.sortie++;
      this.reset();
      this.onEvent('banner', { text: `Round complete — sortie ${this.sortie}, wind freshening` });
    } else {
      this.onEvent('banner', { text: banner });
    }
  }

  dropParcel(plane) {
    if (this.kind !== 'parcel' || !this.parcelAboard || plane.landed) return false;
    this.parcelAboard = false;
    const f = [Math.sin(plane.heading), 0, -Math.cos(plane.heading)];
    this.crate = {
      pos: [plane.pos[0], plane.pos[1] - 3, plane.pos[2]],
      vel: [f[0] * plane.speed * 0.92, -2, f[2] * plane.speed * 0.92],
      visible: true,
      falling: true,
    };
    this.onEvent('drop', {});
    return true;
  }

  update(dt, plane) {
    this.elapsed += dt;
    const p = plane.pos;

    if (this.kind === 'rings') {
      const ring = this.rings[this.nextRing];
      const d = Math.hypot(p[0] - ring.pos[0], p[1] - ring.pos[1], p[2] - ring.pos[2]);
      if (d < 30) {
        ring.done = true;
        const centreBonus = Math.round(Math.max(0, 30 - d) * 6);
        this.addScore(250 + centreBonus, centreBonus > 90 ? 'Dead centre!' : 'Ring stamped');
        this.onEvent('ring', { pos: ring.pos, index: this.nextRing });
        this.nextRing++;
        if (this.nextRing >= this.rings.length) {
          this.advanceLeg('Circuit complete — now buzz the lighthouse');
        }
      }
    } else if (this.kind === 'lighthouse') {
      const h = terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);
      const flat = Math.hypot(p[0] - LIGHTHOUSE.x, p[2] - LIGHTHOUSE.z);
      if (flat < 185 && p[1] < h + 138 && p[1] > h + 30) {
        const daring = Math.round(Math.max(0, 185 - flat) * 2 + Math.max(0, h + 138 - p[1]));
        this.addScore(450 + daring, 'The keeper waved back');
        this.onEvent('lighthouse', { pos: [LIGHTHOUSE.x, h + 62, LIGHTHOUSE.z] });
        this.advanceLeg('Parcel aboard — the village green is waiting');
      }
    }

    // Parcel physics: thrown forward, then the parachute takes over.
    if (this.crate.falling) {
      const c = this.crate;
      c.vel[1] = Math.max(c.vel[1] - 22 * dt, -10.5);
      c.vel[0] += (this.wind[0] * 1.6 - c.vel[0]) * dt * 0.55;
      c.vel[2] += (this.wind[1] * 1.6 - c.vel[2]) * dt * 0.55;
      c.pos[0] += c.vel[0] * dt;
      c.pos[1] += c.vel[1] * dt;
      c.pos[2] += c.vel[2] * dt;
      const ground = Math.max(terrainHeight(c.pos[0], c.pos[2]), 0);
      if (c.pos[1] <= ground + 1.4) {
        c.pos[1] = ground + 1.4;
        c.falling = false;
        const miss = Math.hypot(c.pos[0] - VILLAGE.x, c.pos[2] - VILLAGE.z);
        if (ground <= 0.5) {
          this.addScore(60, 'The parcel took a swim');
        } else {
          const points = Math.round(Math.max(90, 900 - miss * 1.7));
          this.addScore(points, miss < 90 ? 'Right on the green!' : `Delivered, ${Math.round(miss)} m out`);
        }
        this.onEvent('parcelLanded', { pos: c.pos, miss });
        if (this.kind === 'parcel') this.advanceLeg('Post delivered — bring her home');
      }
    }
  }

  /** Called by the main loop when the wheels settle on the strip. */
  onRunwayLanding(plane, gentleness) {
    const hullBonus = Math.round(plane.hull * 2);
    if (this.kind === 'landing') {
      this.addScore(500 + gentleness + hullBonus, 'Home before dark');
      this.advanceLeg('');
    } else {
      this.addScore(120 + gentleness, 'Touchdown — fuel and patches');
      this.onEvent('banner', { text: 'Refuelled and repaired — back to the round' });
    }
    plane.fuel = 100;
    plane.hull = Math.min(100, plane.hull + 55);
    if (!this.parcelAboard && this.kind === 'parcel') this.parcelAboard = true;
  }
}
