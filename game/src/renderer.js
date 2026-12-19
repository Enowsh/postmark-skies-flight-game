// renderer.js — a hand-rolled WebGL1 renderer for Postmark Skies.
// One lit, fogged, vertex-coloured mesh program draws the islands, sea,
// forest, village, runway, rings and the mail plane; small extra programs
// paint the sky dome, soft cloud billboards and particles. No library,
// no textures from disk: the only image is a cloud puff drawn in code.

import { terrainHeight, terrainColour, terrainSlope, scatterPoints, RUNWAY, LIGHTHOUSE } from './terrain.js';
import { buildAircraft, buildPropeller, buildPropDisc } from './aircraft.js';

export const SUN_DIR = normalize([-0.72, 0.30, -0.45]); // low in the west-north-west
const FOG_COLOUR = [0.98, 0.72, 0.52];

export function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
export function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
export function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
export function scale(v, s) { return [v[0] * s, v[1] * s, v[2] * s]; }

/** Forward / right / up basis for a heading-pitch-roll aircraft. */
export function flightBasis(heading, pitch, roll) {
  const cp = Math.cos(pitch);
  const f = [Math.sin(heading) * cp, Math.sin(pitch), -Math.cos(heading) * cp];
  let r = normalize(cross(f, [0, 1, 0]));
  if (!isFinite(r[0])) r = [Math.cos(heading), 0, Math.sin(heading)];
  let u = cross(r, f);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const r2 = add(scale(r, cr), scale(u, sr));
  const u2 = add(scale(u, cr), scale(r, -sr));
  return { f, r: r2, u: u2 };
}

// ---------- tiny matrix kit (column-major, like WebGL expects) ----------
export function perspective(fovY, aspect, near, far) {
  const t = 1 / Math.tan(fovY / 2);
  return new Float32Array([
    t / aspect, 0, 0, 0,
    0, t, 0, 0,
    0, 0, (far + near) / (near - far), -1,
    0, 0, (2 * far * near) / (near - far), 0,
  ]);
}
export function lookAt(eye, centre, up) {
  const f = normalize([centre[0] - eye[0], centre[1] - eye[1], centre[2] - eye[2]]);
  const r = normalize(cross(f, up));
  const u = cross(r, f);
  return new Float32Array([
    r[0], u[0], -f[0], 0,
    r[1], u[1], -f[1], 0,
    r[2], u[2], -f[2], 0,
    -(r[0] * eye[0] + r[1] * eye[1] + r[2] * eye[2]),
    -(u[0] * eye[0] + u[1] * eye[1] + u[2] * eye[2]),
    f[0] * eye[0] + f[1] * eye[1] + f[2] * eye[2], 1,
  ]);
}
export function multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
export function modelMatrix(pos, basis, s = 1) {
  const { r, u, f } = basis;
  return new Float32Array([
    r[0] * s, r[1] * s, r[2] * s, 0,
    u[0] * s, u[1] * s, u[2] * s, 0,
    -f[0] * s, -f[1] * s, -f[2] * s, 0,
    pos[0], pos[1], pos[2], 1,
  ]);
}
export function translationMatrix(pos, s = 1) {
  return new Float32Array([s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, pos[0], pos[1], pos[2], 1]);
}

// ---------- geometry builder: flat-shaded triangles with vertex colour ----------
export class Geo {
  constructor() { this.pos = []; this.col = []; this.nor = []; }
  tri(a, b, c, colour) {
    const n = normalize(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
    for (const p of [a, b, c]) {
      this.pos.push(p[0], p[1], p[2]);
      this.col.push(colour[0], colour[1], colour[2]);
      this.nor.push(n[0], n[1], n[2]);
    }
  }
  quad(a, b, c, d, colour) { this.tri(a, b, c, colour); this.tri(a, c, d, colour); }
  // Axis-aligned (optionally yawed) box centred at c with half-extents h.
  box(c, h, colour, yaw = 0) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const corner = (x, y, z) => [c[0] + x * cy + z * sy, c[1] + y, c[2] - x * sy + z * cy];
    const [x, y, z] = h;
    const p = [
      corner(-x, -y, -z), corner(x, -y, -z), corner(x, y, -z), corner(-x, y, -z),
      corner(-x, -y, z), corner(x, -y, z), corner(x, y, z), corner(-x, y, z),
    ];
    const shade = (f) => [colour[0] * f, colour[1] * f, colour[2] * f];
    this.quad(p[3], p[2], p[6], p[7], shade(1.0));   // top
    this.quad(p[0], p[4], p[5], p[1], shade(0.55));  // bottom
    this.quad(p[0], p[1], p[2], p[3], shade(0.82));  // back
    this.quad(p[5], p[4], p[7], p[6], shade(0.92));  // front
    this.quad(p[4], p[0], p[3], p[7], shade(0.7));   // left
    this.quad(p[1], p[5], p[6], p[2], shade(0.76));  // right
  }
  cone(c, radius, height, colour, sides = 8) {
    const apex = [c[0], c[1] + height, c[2]];
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
      const p0 = [c[0] + Math.cos(a0) * radius, c[1], c[2] + Math.sin(a0) * radius];
      const p1 = [c[0] + Math.cos(a1) * radius, c[1], c[2] + Math.sin(a1) * radius];
      const f = 0.82 + 0.3 * Math.max(0, Math.cos(a0 + 0.8));
      this.tri(p0, p1, apex, [colour[0] * f, colour[1] * f, colour[2] * f]);
    }
  }
  cylinder(c, r0, r1, height, colour, sides = 12) {
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
      const b0 = [c[0] + Math.cos(a0) * r0, c[1], c[2] + Math.sin(a0) * r0];
      const b1 = [c[0] + Math.cos(a1) * r0, c[1], c[2] + Math.sin(a1) * r0];
      const t0 = [c[0] + Math.cos(a0) * r1, c[1] + height, c[2] + Math.sin(a0) * r1];
      const t1 = [c[0] + Math.cos(a1) * r1, c[1] + height, c[2] + Math.sin(a1) * r1];
      const f = 0.8 + 0.32 * Math.max(0, Math.cos(a0 + 0.8));
      this.quad(b0, b1, t1, t0, [colour[0] * f, colour[1] * f, colour[2] * f]);
    }
  }
  get count() { return this.pos.length / 3; }
}

// ---------- shaders ----------
const MESH_VS = `
attribute vec3 aPos; attribute vec3 aCol; attribute vec3 aNor;
uniform mat4 uMVP; uniform mat4 uModel;
varying vec3 vCol; varying vec3 vNor; varying vec3 vWorld;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vNor = normalize(mat3(uModel) * aNor);
  vCol = aCol;
  gl_Position = uMVP * vec4(aPos, 1.0);
}`;
const MESH_FS = `
precision mediump float;
varying vec3 vCol; varying vec3 vNor; varying vec3 vWorld;
uniform vec3 uSun; uniform vec3 uFog; uniform vec3 uCam;
uniform float uEmissive; uniform float uAlpha; uniform float uWater; uniform float uTime;
void main() {
  vec3 n = normalize(vNor);
  float diff = max(dot(n, uSun), 0.0);
  vec3 hemi = mix(vec3(0.42, 0.36, 0.34), vec3(0.62, 0.70, 0.88), n.y * 0.5 + 0.5);
  vec3 col = vCol * (hemi + vec3(1.05, 0.72, 0.46) * diff * 0.95);
  if (uWater > 0.5) {
    float wave = sin(vWorld.x * 0.33 + uTime * 1.4) * sin(vWorld.z * 0.29 - uTime * 1.1);
    float wave2 = sin((vWorld.x * 0.9 + vWorld.z * 1.7) * 0.045 - uTime * 0.6);
    col += vec3(0.004, 0.010, 0.013) * (wave * 0.5 + 0.5);
    col = col * 1.35 + vec3(0.05, 0.03, 0.01) * (wave2 * 0.5 + 0.5);
    vec3 viewDir = normalize(vWorld - uCam);
    float glint = pow(max(dot(reflect(viewDir, vec3(0.0, 1.0, 0.0)), uSun), 0.0), 90.0);
    col += vec3(1.0, 0.62, 0.30) * glint * (0.55 + 0.45 * wave);
  }
  col = mix(col, vCol * 1.25, uEmissive);
  float dist = length(vWorld - uCam);
  float fogF = 1.0 - exp(-dist * 0.000105);
  col = mix(col, uFog, clamp(fogF, 0.0, 0.92));
  gl_FragColor = vec4(col, uAlpha);
}`;

const SKY_VS = `
attribute vec2 aXY; varying vec2 vXY;
void main() { vXY = aXY; gl_Position = vec4(aXY, 0.9999, 1.0); }`;
const SKY_FS = `
precision mediump float;
varying vec2 vXY;
uniform vec3 uRight; uniform vec3 uUp; uniform vec3 uFwd; uniform vec3 uSun;
uniform float uTan; uniform float uAspect;
void main() {
  vec3 dir = normalize(uFwd + uRight * (vXY.x * uTan * uAspect) + uUp * (vXY.y * uTan));
  float h = clamp(dir.y, -0.12, 1.0);
  vec3 zenith = vec3(0.20, 0.38, 0.68);
  vec3 mid = vec3(0.55, 0.66, 0.86);
  vec3 horizon = vec3(1.0, 0.72, 0.48);
  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, h));
  col = mix(col, zenith, smoothstep(0.18, 0.75, h));
  float sunAmt = max(dot(dir, uSun), 0.0);
  col += vec3(1.0, 0.55, 0.22) * pow(sunAmt, 6.0) * 0.45;
  col += vec3(1.0, 0.72, 0.38) * pow(sunAmt, 60.0) * 0.8;
  col += vec3(1.0, 0.88, 0.66) * smoothstep(0.9993, 0.9997, sunAmt) * 1.6;
  // thin gilded cloud bands near the horizon
  float bands = sin(dir.y * 90.0 + sin(atan(dir.x, dir.z) * 3.0) * 2.0);
  col += vec3(0.10, 0.04, 0.0) * smoothstep(0.02, 0.10, h) * (1.0 - smoothstep(0.10, 0.30, h)) * (bands * 0.5 + 0.5);
  gl_FragColor = vec4(col, 1.0);
}`;

const BILLBOARD_VS = `
attribute vec3 aPos; attribute vec2 aUV; attribute float aAlpha;
uniform mat4 uVP;
varying vec2 vUV; varying float vAlpha;
void main() { vUV = aUV; vAlpha = aAlpha; gl_Position = uVP * vec4(aPos, 1.0); }`;
const BILLBOARD_FS = `
precision mediump float;
varying vec2 vUV; varying float vAlpha;
uniform sampler2D uTex;
void main() {
  vec4 t = texture2D(uTex, vUV);
  gl_FragColor = vec4(mix(vec3(0.98, 0.80, 0.72), vec3(1.0, 0.97, 0.94), t.g), t.a * vAlpha);
}`;

const POINT_VS = `
attribute vec3 aPos; attribute vec4 aCol; attribute float aSize;
uniform mat4 uVP;
varying vec4 vCol;
void main() {
  vCol = aCol;
  vec4 clip = uVP * vec4(aPos, 1.0);
  gl_PointSize = clamp(aSize * 900.0 / max(clip.w, 1.0), 1.0, 64.0);
  gl_Position = clip;
}`;
const POINT_FS = `
precision mediump float;
varying vec4 vCol;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.12, length(d));
  gl_FragColor = vec4(vCol.rgb, vCol.a * a);
}`;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
  return sh;
}
function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  const uniforms = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    uniforms[info.name] = gl.getUniformLocation(p, info.name);
  }
  return { p, uniforms };
}

function cloudTexture(gl) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const puffs = [[64, 78, 44], [40, 84, 30], [90, 84, 32], [58, 62, 30], [78, 66, 26]];
  for (const [x, y, r] of puffs) {
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.55, 'rgba(235,240,255,0.42)');
    g.addColorStop(1, 'rgba(235,240,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

// Ring torus in its local XY plane, tube radius 1.1 m.
function ringGeo(colour) {
  const g = new Geo();
  const R = 26, tube = 1.15, seg = 40, sides = 8;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    for (let j = 0; j < sides; j++) {
      const b0 = (j / sides) * Math.PI * 2, b1 = ((j + 1) / sides) * Math.PI * 2;
      const pt = (a, b) => [
        (R + Math.cos(b) * tube) * Math.cos(a),
        (R + Math.cos(b) * tube) * Math.sin(a),
        Math.sin(b) * tube,
      ];
      const stripe = (i % 8 < 4) ? colour : [colour[0] * 0.55 + 0.45, colour[1] * 0.55 + 0.42, colour[2] * 0.55 + 0.38];
      g.quad(pt(a0, b0), pt(a1, b0), pt(a1, b1), pt(a0, b1), stripe);
    }
  }
  return g;
}

function buildRunwayAndLandmarks() {
  const g = new Geo();
  const y = RUNWAY.height + 0.22;
  const asphalt = [0.16, 0.17, 0.20], white = [0.96, 0.95, 0.90], gold = [1.0, 0.72, 0.25];
  // Strip, threshold piano keys, centreline dashes, edge lines.
  g.quad([-RUNWAY.halfWidth, y, -RUNWAY.halfLength], [RUNWAY.halfWidth, y, -RUNWAY.halfLength],
         [RUNWAY.halfWidth, y, RUNWAY.halfLength], [-RUNWAY.halfWidth, y, RUNWAY.halfLength], asphalt);
  for (const end of [-1, 1]) {
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const x = i * 6.4, z = end * (RUNWAY.halfLength - 26);
      g.quad([x - 1.7, y + 0.06, z - 13], [x + 1.7, y + 0.06, z - 13],
             [x + 1.7, y + 0.06, z + 13], [x - 1.7, y + 0.06, z + 13], white);
    }
  }
  for (let z = -RUNWAY.halfLength + 70; z < RUNWAY.halfLength - 60; z += 46) {
    g.quad([-1.1, y + 0.06, z], [1.1, y + 0.06, z], [1.1, y + 0.06, z + 24], [-1.1, y + 0.06, z + 24], white);
  }
  for (const side of [-1, 1]) {
    const x = side * (RUNWAY.halfWidth - 1.6);
    g.quad([x - 0.7, y + 0.05, -RUNWAY.halfLength], [x + 0.7, y + 0.05, -RUNWAY.halfLength],
           [x + 0.7, y + 0.05, RUNWAY.halfLength], [x - 0.7, y + 0.05, RUNWAY.halfLength], gold);
    // Edge lights: a dotted line of amber lamps guiding the flare.
    for (let z = -RUNWAY.halfLength; z <= RUNWAY.halfLength; z += 50) {
      g.box([side * (RUNWAY.halfWidth + 3.5), y + 0.8, z], [0.55, 0.8, 0.55], [1.0, 0.78, 0.35]);
    }
  }
  // Apron, hangar with a curved-look roof, tower, windsock, fuel drums.
  g.quad([RUNWAY.halfWidth, y - 0.05, -120], [150, y - 0.05, -120], [150, y - 0.05, 90], [RUNWAY.halfWidth, y - 0.05, 90], [0.42, 0.40, 0.38]);
  g.box([105, y + 11, -60], [34, 11, 26], [0.55, 0.30, 0.22]);
  g.box([105, y + 24.5, -60], [36, 3, 28], [0.30, 0.34, 0.42]);
  g.box([105, y + 9, -33.4], [26, 9, 0.6], [0.85, 0.80, 0.70]);
  g.box([78, y + 17, 55], [7, 17, 7], [0.88, 0.84, 0.76]);
  g.box([78, y + 37, 55], [10, 3.4, 10], [0.16, 0.30, 0.42]);
  g.box([78, y + 41.5, 55], [11, 1, 11], [0.62, 0.25, 0.18]);
  g.cylinder([-52, y, 130], 0.35, 0.35, 13, [0.9, 0.9, 0.9], 6);
  g.cone([-52, y + 11.2, 138], 2.6, 1.6, [0.95, 0.45, 0.12], 8);
  for (let i = 0; i < 5; i++) g.cylinder([58 + i * 5, y, -105], 2, 2, 4.6, i % 2 ? [0.72, 0.28, 0.18] : [0.25, 0.45, 0.62], 10);
  // Lighthouse on its rock: red-white bands, gallery, lamp room.
  const lh = terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);
  const bands = [[0.92, 0.90, 0.86], [0.78, 0.24, 0.18]];
  for (let i = 0; i < 5; i++) {
    g.cylinder([LIGHTHOUSE.x, lh - 2 + i * 11, LIGHTHOUSE.z], 8.5 - i * 0.8, 7.7 - i * 0.8, 11, bands[i % 2], 14);
  }
  g.cylinder([LIGHTHOUSE.x, lh + 53, LIGHTHOUSE.z], 7.6, 7.6, 2.2, [0.22, 0.24, 0.30], 14);
  g.cylinder([LIGHTHOUSE.x, lh + 55.2, LIGHTHOUSE.z], 4.6, 4.6, 6.5, [1.0, 0.86, 0.45], 10);
  g.cone([LIGHTHOUSE.x, lh + 61.7, LIGHTHOUSE.z], 6.2, 6, [0.62, 0.25, 0.18], 12);
  g.box([LIGHTHOUSE.x + 17, lh + 4, LIGHTHOUSE.z + 8], [9, 4.5, 7], [0.90, 0.85, 0.74]);
  g.box([LIGHTHOUSE.x + 17, lh + 9.6, LIGHTHOUSE.z + 8], [10, 1.6, 8], [0.62, 0.25, 0.18]);
  return g;
}

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
    if (!gl) throw new Error('WebGL is not available in this browser.');
    gl.getExtension('OES_element_index_uint'); // terrain grid indices pass 65k
    this.gl = gl;
    this.canvas = canvas;
    this.mesh = program(gl, MESH_VS, MESH_FS);
    this.sky = program(gl, SKY_VS, SKY_FS);
    this.bill = program(gl, BILLBOARD_VS, BILLBOARD_FS);
    this.points = program(gl, POINT_VS, POINT_FS);
    this.cloudTex = cloudTexture(gl);
    this.skyQuad = this.uploadRaw(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
    this.aircraft = this.upload(buildAircraft());
    this.prop = this.upload(buildPropeller());
    this.propDisc = this.upload(buildPropDisc());
    this.ringGold = this.upload(ringGeo([1.0, 0.72, 0.18]));
    this.ringTeal = this.upload(ringGeo([0.15, 0.75, 0.72]));
    this.landmarks = this.upload(buildRunwayAndLandmarks());
    this.crate = this.upload((() => {
      const g = new Geo();
      g.box([0, 0, 0], [1.6, 1.3, 1.6], [0.62, 0.44, 0.26]);
      g.box([0, 0.2, 0], [1.7, 0.35, 0.5], [0.78, 0.24, 0.18]);
      g.cone([0, 3.4, 0], 4.6, 2.4, [0.95, 0.55, 0.20], 10);
      return g;
    })());
    this.terrainChunk = null;
    this.chunkCentre = [1e9, 1e9];
    this.clouds = [];
    let seed = 1234567;
    const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967295; };
    for (let i = 0; i < 90; i++) {
      this.clouds.push({
        x: (rnd() - 0.5) * 11000, y: 430 + rnd() * 460, z: (rnd() - 0.5) * 11000,
        w: 300 + rnd() * 520, a: 0.22 + rnd() * 0.30,
      });
    }
    this.dynamic = gl.createBuffer();
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  uploadRaw(data) {
    const gl = this.gl;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return { buf, count: data.length / 2 };
  }

  upload(geo) {
    const gl = this.gl;
    const mk = (arr) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
      return buf;
    };
    return { pos: mk(geo.pos), col: mk(geo.col), nor: mk(geo.nor), count: geo.count };
  }

  uploadIndexed(positions, colours, normals, indices) {
    const gl = this.gl;
    const mk = (arr, type = gl.ARRAY_BUFFER) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(type, buf);
      gl.bufferData(type, arr, gl.STATIC_DRAW);
      return buf;
    };
    return {
      pos: mk(new Float32Array(positions)), col: mk(new Float32Array(colours)),
      nor: mk(new Float32Array(normals)), idx: mk(new Uint32Array(indices), gl.ELEMENT_ARRAY_BUFFER),
      count: indices.length, indexed: true,
    };
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(this.canvas.clientWidth * dpr);
    const h = Math.floor(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
    this.aspect = w / Math.max(h, 1);
  }

  // Rebuild the island mesh + forest/village scatter around the plane.
  ensureChunk(cx, cz) {
    if (Math.hypot(cx - this.chunkCentre[0], cz - this.chunkCentre[1]) < 420 && this.terrainChunk) return;
    const step = 52, N = 132, size = step * (N - 1);
    const ox = Math.round(cx / step) * step - size / 2;
    const oz = Math.round(cz / step) * step - size / 2;
    const pos = [], col = [], nor = [], idx = [];
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const x = ox + i * step, z = oz + j * step;
        const h = terrainHeight(x, z);
        const e = 26;
        const dx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
        const dz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
        const n = normalize([-dx / (2 * e), 1, -dz / (2 * e)]);
        pos.push(x, h, z);
        nor.push(n[0], n[1], n[2]);
        const c = terrainColour(x, z, h, terrainSlope(x, z));
        col.push(c[0], c[1], c[2]);
      }
    }
    for (let j = 0; j < N - 1; j++) {
      for (let i = 0; i < N - 1; i++) {
        const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    if (this.terrainChunk) this.freeMesh(this.terrainChunk);
    this.terrainChunk = this.uploadIndexed(pos, col, nor, idx);

    // Forest + village houses merged into one mesh for the same chunk.
    const g = new Geo();
    const pine = [0.13, 0.34, 0.20], pineLight = [0.20, 0.46, 0.24], trunk = [0.36, 0.24, 0.16];
    for (const t of scatterPoints(cx, cz, 2500, 38, 'tree')) {
      const s = t.scale;
      g.cylinder([t.x, t.h - 0.5, t.z], 0.55 * s, 0.4 * s, 4.5 * s, trunk, 5);
      g.cone([t.x, t.h + 3.2 * s, t.z], 4.6 * s, 11 * s, pine, 7);
      g.cone([t.x, t.h + 9.5 * s, t.z], 3.1 * s, 8.5 * s, pineLight, 7);
    }
    const walls = [[0.93, 0.87, 0.74], [0.90, 0.78, 0.62], [0.84, 0.72, 0.66], [0.78, 0.84, 0.86]];
    const roofs = [[0.66, 0.28, 0.20], [0.45, 0.32, 0.24], [0.30, 0.40, 0.52]];
    let hi = 0;
    for (const hs of scatterPoints(cx, cz, 2500, 56, 'house')) {
      const s = hs.scale * 1.5;
      g.box([hs.x, hs.h + 3.4 * s, hs.z], [6 * s, 3.4 * s, 5 * s], walls[hi % walls.length], hs.turn);
      g.box([hs.x, hs.h + 7.6 * s, hs.z], [6.8 * s, 1.1 * s, 5.8 * s], roofs[hi % roofs.length], hs.turn);
      g.box([hs.x, hs.h + 3.6 * s, hs.z], [6.15 * s, 1.5 * s, 5.15 * s], [1.0, 0.82, 0.45], hs.turn);
      hi++;
    }
    if (this.scatterChunk) this.freeMesh(this.scatterChunk);
    this.scatterChunk = this.upload(g);
    this.chunkCentre = [cx, cz];
  }

  freeMesh(m) {
    const gl = this.gl;
    for (const k of ['pos', 'col', 'nor', 'idx']) if (m[k]) gl.deleteBuffer(m[k]);
  }

  drawMesh(mesh, vp, model, opts = {}) {
    const gl = this.gl;
    const { p, uniforms: u } = this.mesh;
    gl.useProgram(p);
    const bind = (name, buf) => {
      const loc = gl.getAttribLocation(p, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    };
    bind('aPos', mesh.pos); bind('aCol', mesh.col); bind('aNor', mesh.nor);
    gl.uniformMatrix4fv(u.uMVP, false, multiply(vp, model));
    gl.uniformMatrix4fv(u.uModel, false, model);
    gl.uniform3fv(u.uSun, SUN_DIR);
    gl.uniform3fv(u.uFog, FOG_COLOUR);
    gl.uniform3fv(u.uCam, this.camPos);
    gl.uniform1f(u.uEmissive, opts.emissive || 0);
    gl.uniform1f(u.uAlpha, opts.alpha === undefined ? 1 : opts.alpha);
    gl.uniform1f(u.uWater, opts.water ? 1 : 0);
    gl.uniform1f(u.uTime, this.time || 0);
    if (mesh.indexed) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idx);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    } else {
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }
  }

  drawSky(camBasis, fovY) {
    const gl = this.gl;
    const { p, uniforms: u } = this.sky;
    gl.useProgram(p);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    const loc = gl.getAttribLocation(p, 'aXY');
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyQuad.buf);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.uniform3fv(u.uRight, camBasis.r);
    gl.uniform3fv(u.uUp, camBasis.u);
    gl.uniform3fv(u.uFwd, camBasis.f);
    gl.uniform3fv(u.uSun, SUN_DIR);
    gl.uniform1f(u.uTan, Math.tan(fovY / 2));
    gl.uniform1f(u.uAspect, this.aspect);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  }

  drawClouds(vp, camBasis) {
    const gl = this.gl;
    const sorted = this.clouds
      .map((c) => ({ c, d: (c.x - this.camPos[0]) ** 2 + (c.z - this.camPos[2]) ** 2 }))
      .sort((a, b) => b.d - a.d);
    const data = [];
    for (const { c } of sorted) {
      // Wrap clouds around the camera so the sky never empties.
      let x = c.x, z = c.z;
      const span = 11000;
      x = this.camPos[0] + ((x - this.camPos[0] + span * 1.5) % span) - span / 2;
      z = this.camPos[2] + ((z - this.camPos[2] + span * 1.5) % span) - span / 2;
      const w = c.w / 2, h = c.w * 0.19;
      const corners = [
        add(add([x, c.y, z], scale(camBasis.r, -w)), scale(camBasis.u, -h)),
        add(add([x, c.y, z], scale(camBasis.r, w)), scale(camBasis.u, -h)),
        add(add([x, c.y, z], scale(camBasis.r, -w)), scale(camBasis.u, h)),
        add(add([x, c.y, z], scale(camBasis.r, w)), scale(camBasis.u, h)),
      ];
      const uvs = [[0, 0], [1, 0], [0, 1], [1, 1]];
      const order = [0, 1, 2, 2, 1, 3];
      for (const i of order) data.push(...corners[i], ...uvs[i], c.a);
    }
    const { p, uniforms: u } = this.bill;
    gl.useProgram(p);
    gl.depthMask(false);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynamic);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
    const stride = 6 * 4;
    const bind = (name, size, off) => {
      const loc = gl.getAttribLocation(p, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off);
    };
    bind('aPos', 3, 0); bind('aUV', 2, 12); bind('aAlpha', 1, 20);
    gl.uniformMatrix4fv(u.uVP, false, vp);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.cloudTex);
    gl.uniform1i(u.uTex, 0);
    gl.drawArrays(gl.TRIANGLES, 0, data.length / 6);
    gl.depthMask(true);
  }

  drawParticles(vp, particles) {
    if (!particles.length) return;
    const gl = this.gl;
    const data = [];
    for (const pt of particles) data.push(pt.x, pt.y, pt.z, pt.r, pt.g, pt.b, pt.a, pt.size);
    const { p, uniforms: u } = this.points;
    gl.useProgram(p);
    gl.depthMask(false);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynamic);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
    const stride = 8 * 4;
    const bind = (name, size, off) => {
      const loc = gl.getAttribLocation(p, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off);
    };
    bind('aPos', 3, 0); bind('aCol', 4, 12); bind('aSize', 1, 28);
    gl.uniformMatrix4fv(u.uVP, false, vp);
    gl.drawArrays(gl.POINTS, 0, particles.length);
    gl.depthMask(true);
  }

  /**
   * scene: { time, camPos, camLook, camUp, fovY, plane:{pos,heading,pitch,roll,propAngle},
   *          rings:[{pos,heading,done}], nextRing, crate:{pos,visible},
   *          particles:[], beaconAngle, showPlane }
   */
  render(scene) {
    const gl = this.gl;
    this.resize();
    this.time = scene.time;
    this.camPos = scene.camPos;
    const fovY = scene.fovY || 1.12;
    const proj = perspective(fovY, this.aspect, 0.4, 15000);
    const view = lookAt(scene.camPos, scene.camLook, scene.camUp || [0, 1, 0]);
    const vp = multiply(proj, view);
    const camF = normalize([scene.camLook[0] - scene.camPos[0], scene.camLook[1] - scene.camPos[1], scene.camLook[2] - scene.camPos[2]]);
    const camR = normalize(cross(camF, scene.camUp || [0, 1, 0]));
    const camBasis = { f: camF, r: camR, u: cross(camR, camF) };

    gl.clearColor(FOG_COLOUR[0], FOG_COLOUR[1], FOG_COLOUR[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.drawSky(camBasis, fovY);

    const plane = scene.plane;
    this.ensureChunk(plane.pos[0], plane.pos[2]);

    // Sea: one vast quad that follows the plane, sparkle in the shader.
    if (!this.sea) {
      const g = new Geo();
      const S = 9000;
      g.quad([-S, 0, -S], [S, 0, -S], [S, 0, S], [-S, 0, S], [0.05, 0.42, 0.62]);
      this.sea = this.upload(g);
    }
    const seaPos = [Math.round(plane.pos[0] / 500) * 500, 0.35, Math.round(plane.pos[2] / 500) * 500];
    this.drawMesh(this.sea, vp, translationMatrix(seaPos), { water: true });

    const identity = translationMatrix([0, 0, 0]);
    this.drawMesh(this.terrainChunk, vp, identity);
    if (this.scatterChunk) this.drawMesh(this.scatterChunk, vp, identity);
    this.drawMesh(this.landmarks, vp, identity);

    // Lighthouse beam sweeping the dusk.
    if (scene.beaconAngle !== undefined) {
      if (!this.beam) {
        const g = new Geo();
        g.cone([0, 0, 0], 60, 900, [1.0, 0.88, 0.55], 14);
        this.beam = this.upload(g);
      }
      const lh = terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z) + 58;
      const basis = flightBasis(scene.beaconAngle, Math.PI / 2 - 0.06, 0);
      // Cone points +Y in local space; lay it along the beam heading.
      const m = new Float32Array([
        basis.r[0], basis.r[1], basis.r[2], 0,
        basis.f[0], basis.f[1], basis.f[2], 0,
        basis.u[0], basis.u[1], basis.u[2], 0,
        LIGHTHOUSE.x, lh, LIGHTHOUSE.z, 1,
      ]);
      gl.depthMask(false);
      this.drawMesh(this.beam, vp, m, { emissive: 1, alpha: 0.10 });
      gl.depthMask(true);
    }

    // Delivery rings: the next one burns gold with a light pillar, the
    // rest wait in teal, finished ones fade away.
    scene.rings.forEach((ring, i) => {
      if (ring.done) return;
      const isNext = i === scene.nextRing;
      const basis = flightBasis(ring.heading, 0, 0);
      const pulse = isNext ? 1 + Math.sin(scene.time * 3.2) * 0.035 : 1;
      this.drawMesh(isNext ? this.ringGold : this.ringTeal, vp,
        modelMatrix(ring.pos, basis, pulse), { emissive: isNext ? 0.85 : 0.35 });
      if (isNext) {
        if (!this.pillar) {
          const g = new Geo();
          g.cylinder([0, -1, 0], 1, 1, 1, [1.0, 0.78, 0.30], 14);
          this.pillar = this.upload(g);
        }
        const groundY = Math.max(terrainHeight(ring.pos[0], ring.pos[2]), 0);
        const height = ring.pos[1] - groundY;
        const m = new Float32Array([
          3.2, 0, 0, 0, 0, height, 0, 0, 0, 0, 3.2, 0,
          ring.pos[0], groundY, ring.pos[2], 1,
        ]);
        gl.depthMask(false);
        this.drawMesh(this.pillar, vp, m, { emissive: 1, alpha: 0.16 });
        gl.depthMask(true);
      }
    });

    // The parcel under its parachute.
    if (scene.crate && scene.crate.visible) {
      this.drawMesh(this.crate, vp, translationMatrix(scene.crate.pos, 2.7));
    }

    // The mail plane herself, propeller a translucent blur with blades.
    if (scene.showPlane !== false) {
      const basis = flightBasis(plane.heading, plane.pitch, plane.roll);
      this.drawMesh(this.aircraft, vp, modelMatrix(plane.pos, basis));
      const propBasis = {
        f: basis.f,
        r: add(scale(basis.r, Math.cos(plane.propAngle)), scale(basis.u, Math.sin(plane.propAngle))),
        u: add(scale(basis.u, Math.cos(plane.propAngle)), scale(basis.r, -Math.sin(plane.propAngle))),
      };
      const nose = add(plane.pos, add(scale(basis.f, 5.6), scale(basis.u, 0.35)));
      gl.depthMask(false);
      this.drawMesh(this.propDisc, vp, modelMatrix(nose, propBasis), { alpha: scene.cockpit ? 0.10 : 0.15 });
      if (!scene.cockpit) this.drawMesh(this.prop, vp, modelMatrix(nose, propBasis), { alpha: 0.94 });
      gl.depthMask(true);
    }

    this.drawClouds(vp, camBasis);
    this.drawParticles(vp, scene.particles || []);
  }
}
