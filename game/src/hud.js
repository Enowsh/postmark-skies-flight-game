// hud.js — the instruments, drawn on a 2D canvas over the 3D view:
// compass strip, airspeed and altitude tapes, artificial horizon,
// fuel and hull gauges, the mission card, a round chart of the
// archipelago, and (in cockpit view) a brass-and-leather dashboard.

import { ISLANDS, RUNWAY } from './terrain.js';

const CREAM = '#fdf3dd';
const GOLD = '#fdd68d';
const PANEL = 'rgba(18, 26, 44, 0.62)';
const PANEL_EDGE = 'rgba(253, 214, 141, 0.55)';

function panel(ctx, x, y, w, h, r = 10) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function label(ctx, text, x, y, size = 12, colour = GOLD, align = 'left') {
  ctx.fillStyle = colour;
  ctx.font = `700 ${size}px "Courier New", monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

function compassStrip(ctx, cx, y, headingDeg) {
  const w = 430, h = 44;
  panel(ctx, cx - w / 2, y, w, h, 10);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cx - w / 2 + 4, y + 3, w - 8, h - 6, 8);
  ctx.clip();
  const pxPerDeg = 3.1;
  for (let d = -80; d <= 80; d += 5) {
    const deg = ((Math.round(headingDeg / 5) * 5 + d) % 360 + 360) % 360;
    const offset = ((deg - headingDeg + 540) % 360) - 180;
    const tx = cx + offset * pxPerDeg;
    if (tx < cx - w / 2 + 8 || tx > cx + w / 2 - 8) continue;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? GOLD : 'rgba(253,243,221,0.55)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(tx, y + h - 8);
    ctx.lineTo(tx, y + h - (major ? 20 : 14));
    ctx.stroke();
    if (major) {
      const names = { 0: 'N', 30: '03', 60: '06', 90: 'E', 120: '12', 150: '15', 180: 'S', 210: '21', 240: '24', 270: 'W', 300: '30', 330: '33' };
      label(ctx, names[deg], tx, y + 14, deg % 90 === 0 ? 17 : 13, deg % 90 === 0 ? '#ffb37a' : CREAM, 'center');
    }
  }
  ctx.restore();
  // Lubber line + digital heading.
  ctx.fillStyle = '#ff8a5c';
  ctx.beginPath();
  ctx.moveTo(cx - 7, y + 2); ctx.lineTo(cx + 7, y + 2); ctx.lineTo(cx, y + 13);
  ctx.closePath(); ctx.fill();
  panel(ctx, cx - 58, y + h + 3, 116, 25, 8);
  label(ctx, `HDG ${String(Math.round(headingDeg) % 360).padStart(3, '0')}°`, cx, y + h + 16, 15, CREAM, 'center');
}

function tapeBox(ctx, x, y, title, value, unit, sub) {
  panel(ctx, x, y, 148, 92, 12);
  label(ctx, title, x + 14, y + 19, 13, GOLD);
  ctx.fillStyle = '#fff6e0';
  ctx.font = '700 40px "Courier New", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x + 13, y + 52);
  label(ctx, unit, x + 112, y + 56, 15, GOLD);
  label(ctx, sub, x + 14, y + 79, 12, 'rgba(253,243,221,0.8)');
}

function bar(ctx, x, y, w, frac, colour, title, warn) {
  label(ctx, title, x, y - 9, 12, warn ? '#ff9a7a' : GOLD);
  ctx.beginPath();
  ctx.roundRect(x, y, w, 13, 6);
  ctx.fillStyle = 'rgba(10,14,24,0.75)';
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(x + 1.5, y + 1.5, Math.max(0, (w - 3) * Math.min(1, frac)), 10, 5);
  ctx.fillStyle = warn ? '#e4572e' : colour;
  ctx.fill();
}

function artificialHorizon(ctx, cx, cy, r, pitch, roll) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-roll);
  const pitchPx = pitch * r * 1.5;
  ctx.fillStyle = '#3f6ea6';
  ctx.fillRect(-r * 1.5, -r * 1.5 + pitchPx, r * 3, r * 1.5);
  ctx.fillStyle = '#8a5a33';
  ctx.fillRect(-r * 1.5, pitchPx, r * 3, r * 1.5);
  ctx.strokeStyle = CREAM;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.5, pitchPx); ctx.lineTo(r * 1.5, pitchPx); ctx.stroke();
  ctx.strokeStyle = 'rgba(253,243,221,0.7)';
  ctx.lineWidth = 1.2;
  for (const a of [-20, -10, 10, 20]) {
    const yy = pitchPx - a * r * 0.026;
    ctx.beginPath(); ctx.moveTo(-r * 0.32, yy); ctx.lineTo(r * 0.32, yy); ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 2; ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = '#ffb37a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.18, cy); ctx.lineTo(cx - r * 0.18, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.62, cy); ctx.lineTo(cx + r * 0.18, cy); ctx.lineTo(cx + r * 0.18, cy + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = '#ffb37a';
  ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fill();
}

function roundGauge(ctx, cx, cy, r, title, frac, text) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#141a26'; ctx.fill();
  ctx.strokeStyle = '#c9973f'; ctx.lineWidth = 3; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = i >= 9 ? '#e4572e' : CREAM;
    ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
    ctx.lineTo(cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.9);
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + Math.min(1, Math.max(0, frac)) * Math.PI * 1.5;
  ctx.strokeStyle = '#ffb37a'; ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72);
  ctx.stroke();
  ctx.fillStyle = '#c9973f';
  ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
  label(ctx, title, cx, cy + r * 0.52, 11, GOLD, 'center');
  label(ctx, text, cx, cy - r * 0.42, 14, CREAM, 'center');
}

function minimap(ctx, cx, cy, r, plane, missions, time) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = 'rgba(16, 44, 66, 0.88)';
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  const world = 5200; // metres from centre to chart edge
  const px = (x) => cx + ((x - plane.pos[0]) / world) * r;
  const pz = (z) => cy + ((z - plane.pos[2]) / world) * r;
  ISLANDS.forEach(([ix, iz, ir], i) => {
    ctx.beginPath();
    const squash = 0.78 + ((i * 37) % 10) / 34;
    ctx.ellipse(px(ix), pz(iz), (ir / world) * r, (ir / world) * r * squash, i * 0.7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(96, 140, 74, 0.95)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(253, 214, 141, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  });
  // Home runway as a pale strip.
  ctx.strokeStyle = '#fdf3dd';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(px(RUNWAY.x), pz(RUNWAY.z - RUNWAY.halfLength));
  ctx.lineTo(px(RUNWAY.x), pz(RUNWAY.z + RUNWAY.halfLength));
  ctx.stroke();
  // Rings still to fly.
  missions.rings.forEach((ring, i) => {
    if (ring.done) return;
    ctx.beginPath();
    ctx.arc(px(ring.pos[0]), pz(ring.pos[2]), i === missions.nextRing ? 6 : 4, 0, Math.PI * 2);
    ctx.fillStyle = i === missions.nextRing ? '#ffb02e' : 'rgba(64, 224, 208, 0.9)';
    ctx.fill();
  });
  // Target pulse.
  const t = missions.target.pos;
  const pulse = 8 + Math.sin(time * 4) * 3;
  ctx.beginPath(); ctx.arc(px(t[0]), pz(t[2]), pulse, 0, Math.PI * 2);
  ctx.strokeStyle = '#ff8a5c'; ctx.lineWidth = 2.2; ctx.stroke();
  // The Gull herself, pointing her heading.
  ctx.translate(cx, cy);
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#ff6b4a';
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 2; ctx.stroke();
  label(ctx, 'N', cx, cy - r + 13, 14, '#ffb37a', 'center');
  label(ctx, 'GILDED ARCHIPELAGO', cx, cy + r - 12, 10, 'rgba(253,214,141,0.85)', 'center');
}

function cockpitDashboard(ctx, w, h, plane) {
  const top = h * 0.74;
  const grad = ctx.createLinearGradient(0, top, 0, h);
  grad.addColorStop(0, '#3a2c22');
  grad.addColorStop(0.12, '#241a14');
  grad.addColorStop(1, '#120d0a');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, top + 46);
  ctx.quadraticCurveTo(w * 0.5, top - 58, w, top + 46);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(201, 151, 63, 0.8)';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  const cy = top + (h - top) * 0.52;
  const r = Math.min(86, (h - top) * 0.40);
  roundGauge(ctx, w * 0.5 - r * 2.55, cy, r, 'AIRSPEED KT', plane.knots / 190, String(Math.round(plane.knots)));
  artificialHorizon(ctx, w * 0.5, cy, r * 1.02, plane.pitch, plane.roll);
  roundGauge(ctx, w * 0.5 + r * 2.55, cy, r, 'ALTITUDE FT', (plane.altitude * 3.281) / 3200, String(Math.round(plane.altitude * 3.281)));
  roundGauge(ctx, w * 0.5 - r * 4.7, cy + 8, r * 0.72, 'FUEL', plane.fuel / 100, `${Math.round(plane.fuel)}%`);
  roundGauge(ctx, w * 0.5 + r * 4.7, cy + 8, r * 0.72, 'HULL', plane.hull / 100, `${Math.round(plane.hull)}%`);
  // Brass placard + yoke.
  panel(ctx, w * 0.5 - 92, h - 40, 184, 28, 6);
  label(ctx, '✈ GILDED GULL · AIR MAIL', w * 0.5, h - 25, 13, GOLD, 'center');
  ctx.strokeStyle = '#0c0a08';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.arc(w * 0.5, h + 112, 104, Math.PI * 1.18, Math.PI * 1.82);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(201,151,63,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(w * 0.5, h + 112, 104, Math.PI * 1.18, Math.PI * 1.82);
  ctx.stroke();
}

export function drawHud(ctx, w, h, state) {
  const { plane, missions, time, cameraMode, verticalSpeed } = state;
  ctx.clearRect(0, 0, w, h);
  const target = missions.target;
  const dx = target.pos[0] - plane.pos[0];
  const dz = target.pos[2] - plane.pos[2];
  const dy = target.pos[1] - plane.pos[1];
  const dist = Math.hypot(dx, dz);
  const bearing = Math.atan2(dx, -dz);
  let rel = bearing - plane.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;

  compassStrip(ctx, w / 2, 16, plane.headingDeg);

  // Mission card, top-left.
  panel(ctx, 18, 16, 356, 104, 12);
  label(ctx, `✉ POST ROUND · SORTIE ${missions.sortie}`, 34, 38, 14, GOLD);
  ctx.fillStyle = '#fff6e0';
  ctx.font = '700 19px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(target.label, 34, 66);
  const arrow = rel > 0.12 ? '↱ turn right' : rel < -0.12 ? '↰ turn left' : '↑ straight ahead';
  label(ctx, `${(dist / 1000).toFixed(2)} km · ${arrow} · ${dy >= 0 ? 'climb' : 'descend'} ${Math.abs(Math.round(dy))} m`, 34, 94, 14, 'rgba(253,243,221,0.9)');

  // Score + clock, top-right.
  panel(ctx, w - 252, 16, 234, 104, 12);
  label(ctx, 'SCORE', w - 236, 38, 13, GOLD);
  ctx.fillStyle = '#fff6e0';
  ctx.font = '700 34px "Courier New", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(String(missions.score).padStart(6, '0'), w - 236, 68);
  const mm = String(Math.floor(missions.elapsed / 60)).padStart(2, '0');
  const ss = String(Math.floor(missions.elapsed % 60)).padStart(2, '0');
  label(ctx, `TIME ${mm}:${ss} · BEST ${missions.best}`, w - 236, 97, 13, 'rgba(253,243,221,0.85)');

  // Speed / altitude tapes flanking the view.
  const tapeY = h * 0.40;
  tapeBox(ctx, 18, tapeY, 'AIRSPEED', String(Math.round(plane.knots)), 'KT',
    plane.stalled ? '⚠ STALL — nose down' : `THR ${Math.round(plane.throttle * 100)}%${plane.boosting ? ' · BOOST' : ''}`);
  tapeBox(ctx, w - 166, tapeY, 'ALTITUDE', String(Math.round(plane.altitude * 3.281)), 'FT',
    `${verticalSpeed >= 0 ? '▲' : '▼'} ${Math.abs(verticalSpeed * 196.85).toFixed(0)} ft/min`);

  if (cameraMode === 'cockpit') {
    cockpitDashboard(ctx, w, h, plane);
  } else {
    artificialHorizon(ctx, 92, h - 108, 58, plane.pitch, plane.roll);
    label(ctx, 'ATTITUDE', 92, h - 34, 11, GOLD, 'center');
    bar(ctx, 176, h - 148, 190, plane.fuel / 100, '#e8a33d', `FUEL ${Math.round(plane.fuel)}%`, plane.fuel < 22);
    bar(ctx, 176, h - 108, 190, plane.hull / 100, '#7fb069', `HULL ${Math.round(plane.hull)}%`, plane.hull < 35);
    bar(ctx, 176, h - 68, 190, plane.throttle, '#5aa9e6', `THROTTLE ${Math.round(plane.throttle * 100)}%`, false);
  }

  minimap(ctx, w - 118, h - 118, 100, plane, missions, time);

  // Centre reticle + target pointer riding its rim.
  const cx = w / 2, cy = h * 0.46;
  ctx.strokeStyle = 'rgba(253,243,221,0.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(cx, cy, 34, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 52, cy); ctx.lineTo(cx - 40, cy);
  ctx.moveTo(cx + 40, cy); ctx.lineTo(cx + 52, cy);
  ctx.moveTo(cx, cy - 52); ctx.lineTo(cx, cy - 40);
  ctx.stroke();
  const elev = Math.atan2(dy, Math.max(dist, 1));
  const px = cx + Math.sin(rel) * 62;
  const py = cy - Math.sin(elev) * 62 - Math.abs(Math.sin(rel)) * 6;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(rel);
  ctx.fillStyle = '#ffb02e';
  ctx.beginPath();
  ctx.moveTo(0, -13); ctx.lineTo(8, 8); ctx.lineTo(0, 3); ctx.lineTo(-8, 8);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#7a4a12'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.restore();
  label(ctx, `${(dist / 1000).toFixed(1)} km`, px, py + 24, 12, GOLD, 'center');

  if (plane.stalled) {
    label(ctx, '⚠ STALL', cx, cy + 92, 26, '#ff8a5c', 'center');
  } else if (plane.fuel < 18 && !plane.landed) {
    label(ctx, '⚠ LOW FUEL — land to refuel', cx, cy + 92, 20, '#ffb37a', 'center');
  }
}
