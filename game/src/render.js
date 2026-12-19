// Hand-rolled WebGL renderer: no library, no assets. Static terrain/forest/runway buffers are
// built once from world.js; the plane, rings, beacon and clouds are rebuilt per frame (small).
import { RUNWAY, terrainHeight, seededTrees } from './world.js';

const VS = `
attribute vec3 aPos; attribute vec3 aCol;
uniform mat4 uMvp; uniform mat4 uView;
varying vec3 vCol; varying float vDist;
void main(){ vCol=aCol; vDist=-(uView*vec4(aPos,1.0)).z; gl_Position=uMvp*vec4(aPos,1.0); }`;
const FS = `
precision mediump float;
varying vec3 vCol; varying float vDist;
uniform float uAlpha; uniform vec3 uFog;
void main(){ float f=smoothstep(1500.0,6800.0,vDist);
  gl_FragColor=vec4(mix(vCol,uFog,f*0.78),uAlpha); }`;

function matMul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
function perspective(fov, aspect, near, far) {
  const t = 1 / Math.tan(fov / 2), o = new Float32Array(16);
  o[0] = t / aspect; o[5] = t; o[10] = (far + near) / (near - far); o[11] = -1;
  o[14] = 2 * far * near / (near - far);
  return o;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

function lookAt(eye, target, upHint) {
  const f = norm(sub(target, eye));
  const r = norm(cross(f, upHint));
  const u = cross(r, f);
  const o = new Float32Array(16);
  o[0] = r[0]; o[4] = r[1]; o[8] = r[2];
  o[1] = u[0]; o[5] = u[1]; o[9] = u[2];
  o[2] = -f[0]; o[6] = -f[1]; o[10] = -f[2];
  o[12] = -(r[0] * eye[0] + r[1] * eye[1] + r[2] * eye[2]);
  o[13] = -(u[0] * eye[0] + u[1] * eye[1] + u[2] * eye[2]);
  o[14] = f[0] * eye[0] + f[1] * eye[1] + f[2] * eye[2];
  o[15] = 1;
  return { view: o, right: r, up: u, fwd: f };
}

export function planeBasis(heading, pitch, roll) {
  const f = [Math.sin(heading) * Math.cos(pitch), Math.sin(pitch), -Math.cos(heading) * Math.cos(pitch)];
  let r = norm(cross(f, [0, 1, 0]));
  let u = cross(r, f);
  const c = Math.cos(roll), s = Math.sin(roll);
  const r2 = add(r, u, 0).map((v, i) => v * c + u[i] * s);
  const u2 = u.map((v, i) => v * c - r[i] * s);
  return { f, r: r2, u: u2 };
}

class Mesh {
  constructor() { this.data = []; }
  tri(a, b, c, col, shade = 1) {
    const n = norm(cross(sub(b, a), sub(c, a)));
    const sun = norm([-0.55, 0.75, -0.35]);
    const lit = shade * (0.62 + 0.5 * Math.max(0, n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2]));
    for (const p of [a, b, c]) this.data.push(p[0], p[1], p[2], col[0] * lit, col[1] * lit, col[2] * lit);
  }
  quad(a, b, c, d, col, shade = 1) { this.tri(a, b, c, col, shade); this.tri(a, c, d, col, shade); }
  box(center, r, u, f, w, h, d, col) {
    const P = (sr, su, sf) => add(add(add(center, r, sr * w / 2), u, su * h / 2), f, sf * d / 2);
    const c = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]].map(v => P(...v));
    const faces = [[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[3,2,6,7],[4,5,1,0]];
    for (const [a,b,cc,d2] of faces) this.quad(c[a], c[b], c[cc], c[d2], col);
  }
}

function terrainColor(h, slope) {
  if (h < 1.5) return [0.30, 0.52, 0.50];            // shallow lagoon sand under water
  if (h < 7) return [0.85, 0.71, 0.47];              // beach
  if (slope > 0.95) return [0.46, 0.40, 0.37];       // bare rock on steep faces
  if (h > 232) return [0.92, 0.91, 0.94];            // snow only on the highest tips
  if (h > 165) return [0.42, 0.46, 0.34];            // high moor
  if (h > 85) return [0.20, 0.48, 0.25];             // forest green
  if (h > 35) return [0.27, 0.58, 0.28];             // pasture
  return [0.34, 0.64, 0.30];                         // low meadow
}

function buildStatic() {
  const m = new Mesh();
  // Ocean: broad quad with a sunset tint baked into its corners.
  const E = 9000;
  m.quad([-E,0,E],[E,0,E],[E,0,-E],[-E,0,-E],[0.07,0.34,0.52],1.15);
  // Terrain grid.
  const step = 36, ext = 3380, n = Math.floor(ext * 2 / step);
  const H = [];
  for (let j = 0; j <= n; j++) { H.push([]); for (let i = 0; i <= n; i++)
    H[j].push(terrainHeight(-ext + i * step, -ext + j * step)); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -ext + i * step, z = -ext + j * step;
    const a=[x,H[j][i],z], b=[x+step,H[j][i+1],z], c=[x+step,H[j+1][i+1],z+step], d=[x,H[j+1][i],z+step];
    const slope = Math.max(Math.abs(H[j][i+1]-H[j][i]), Math.abs(H[j+1][i]-H[j][i])) / step;
    const base = terrainColor((H[j][i]+H[j+1][i+1])/2, slope);
    const hash = Math.abs(Math.sin(i * 127.1 + j * 311.7)) % 1;
    const col = base.map(v => v * (0.94 + hash * 0.12)); // per-facet variation, low-poly patchwork
    m.tri(a, d, c, col); m.tri(a, c, b, col);
  }
  // Runway slab, centreline dashes and threshold bars.
  const dir = [Math.sin(RUNWAY.heading), 0, -Math.cos(RUNWAY.heading)];
  const side = [Math.cos(RUNWAY.heading), 0, Math.sin(RUNWAY.heading)];
  const C = [RUNWAY.x, RUNWAY.elev + 0.7, RUNWAY.z];
  const pt = (along, across, lift=0) => add(add(C, dir, along), side, across).map((v,i)=> i===1? v+lift : v);
  const L = RUNWAY.length/2, W = RUNWAY.width/2;
  m.quad(pt(-L,-W), pt(-L,W), pt(L,W), pt(L,-W), [0.16,0.17,0.20], 1.25);
  for (let a = -L + 30; a < L - 20; a += 52)
    m.quad(pt(a,-1.6,0.25), pt(a,1.6,0.25), pt(a+26,1.6,0.25), pt(a+26,-1.6,0.25), [0.95,0.93,0.85], 1.3);
  for (const end of [-L + 12, L - 12])
    for (let k = -3; k <= 3; k++)
      m.quad(pt(end-7,k*6-1.8,0.25), pt(end-7,k*6+1.8,0.25), pt(end+7,k*6+1.8,0.25), pt(end+7,k*6-1.8,0.25), [0.95,0.93,0.85], 1.3);
  // Edge lights: little amber posts the pilot can pick out on final.
  for (let a = -L; a <= L; a += 65) for (const s of [-W - 3, W + 3]) {
    const p = pt(a, s); m.box([p[0], p[1] + 2.2, p[2]], side, [0,1,0], dir, 1.6, 4.4, 1.6, [1.0, 0.62, 0.15]);
  }
  // Forest: six-sided cones in two greens.
  for (const t of seededTrees()) {
    const hgt = 15 * t.s, rad = 6.5 * t.s, top = [t.x, t.h + hgt, t.z];
    const col = t.s > 1.15 ? [0.13,0.40,0.20] : [0.18,0.50,0.24];
    for (let k = 0; k < 6; k++) {
      const a1 = t.lean + k * Math.PI/3, a2 = t.lean + (k+1) * Math.PI/3;
      m.tri([t.x+Math.cos(a1)*rad, t.h, t.z+Math.sin(a1)*rad],
            [t.x+Math.cos(a2)*rad, t.h, t.z+Math.sin(a2)*rad], top, col);
    }
  }
  return new Float32Array(m.data);
}

function buildDynamic(s, camRight, camUp) {
  const solid = new Mesh(), glow = new Mesh(), pillar = new Mesh();
  const p = s.plane, basis = planeBasis(p.heading, p.pitch, p.roll);
  const pos = [p.x, p.y, p.z];
  if (!s.cockpit) {
    const cream=[0.96,0.90,0.78], red=[0.82,0.22,0.16], teal=[0.10,0.45,0.52], dark=[0.16,0.18,0.24];
    solid.box(pos, basis.r, basis.u, basis.f, 2.6, 2.6, 11, cream);                       // fuselage
    solid.box(add(pos, basis.f, 4.6), basis.r, basis.u, basis.f, 2.2, 2.2, 2.4, red);      // cowling
    solid.box(add(add(pos, basis.u, 1.5), basis.f, 0.6), basis.r, basis.u, basis.f, 2.0, 1.5, 3.4, teal); // canopy
    solid.box(add(add(pos, basis.u, 0.7), basis.f, 0.4), basis.r, basis.u, basis.f, 15.5, 0.45, 3.0, red); // wing
    solid.box(add(add(pos, basis.u, 0.4), basis.f, -5.2), basis.r, basis.u, basis.f, 6.4, 0.4, 2.0, red); // tailplane
    solid.box(add(add(pos, basis.u, 1.7), basis.f, -5.2), basis.r, basis.u, basis.f, 0.4, 3.2, 2.0, teal); // fin
    for (const sd of [-1, 1]) { // floats: it is a seaplane mail run, after all
      const fp = add(add(pos, basis.r, sd * 2.6), basis.u, -2.6);
      solid.box(fp, basis.r, basis.u, basis.f, 1.1, 1.1, 9.5, dark);
      solid.box(add(add(pos, basis.r, sd * 1.8), basis.u, -1.4), basis.r, basis.u, basis.f, 0.35, 2.4, 0.35, dark);
    }
    // Propeller: two blades spinning about the thrust axis.
    const hub = add(pos, basis.f, 6.1);
    const pa = s.time * 55;
    const bladeDir = add(basis.r, basis.u, 0).map((v,i)=> v*Math.cos(pa) + basis.u[i]*Math.sin(pa));
    const bladeSide = norm(cross(basis.f, bladeDir));
    solid.box(hub, bladeDir, bladeSide, basis.f, 8.6, 0.85, 0.25, dark);
    solid.box(hub, basis.r, basis.u, basis.f, 1.1, 1.1, 1.2, red);
  }
  // Rings: torus tubes; next is gold and pulses, waiting teal, cleared green.
  s.rings.forEach((ring, idx) => {
    const isNext = idx === s.nextRing;
    const col = ring.state === 'done' ? [0.25,0.95,0.45] : isNext ? [1.0,0.72,0.12] : [0.15,0.75,0.80];
    const radius = ring.radius * (isNext ? 1 + Math.sin(s.time * 3.2) * 0.035 : 1);
    const tube = isNext ? 2.6 : 1.8, seg = 30, tseg = 7;
    const rf = [Math.sin(ring.heading), 0, -Math.cos(ring.heading)];
    const rr = [Math.cos(ring.heading), 0, Math.sin(ring.heading)];
    const ringPt = (a, b) => {
      const centre = [ring.x + rr[0]*Math.cos(a)*radius, ring.y + Math.sin(a)*radius, ring.z + rr[2]*Math.cos(a)*radius];
      const out = [rr[0]*Math.cos(a), Math.sin(a), rr[2]*Math.cos(a)];
      return centre.map((v,i)=> v + out[i]*Math.cos(b)*tube + rf[i]*Math.sin(b)*tube);
    };
    for (let i = 0; i < seg; i++) for (let j = 0; j < tseg; j++) {
      const a1=i/seg*Math.PI*2, a2=(i+1)/seg*Math.PI*2, b1=j/tseg*Math.PI*2, b2=(j+1)/tseg*Math.PI*2;
      glow.quad(ringPt(a1,b1), ringPt(a2,b1), ringPt(a2,b2), ringPt(a1,b2), col, 1.5);
    }
    if (isNext) { // light pillar so the target reads from across the archipelago
      for (const axis of [rr, rf]) {
        const w = 9;
        pillar.quad([ring.x-axis[0]*w, 0, ring.z-axis[2]*w], [ring.x+axis[0]*w, 0, ring.z+axis[2]*w],
                  [ring.x+axis[0]*w, ring.y+190, ring.z+axis[2]*w], [ring.x-axis[0]*w, ring.y+190, ring.z-axis[2]*w],
                  [1.0,0.78,0.30], 1.35);
      }
    }
  });
  return { pillar: new Float32Array(pillar.data), solid: new Float32Array(solid.data), glow: new Float32Array(glow.data) };
}

export class Renderer {
  constructor(canvas) {
    this.gl = canvas.getContext('webgl', { alpha: true, antialias: true });
    const gl = this.gl;
    const compile = (type, src) => {
      const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      return sh;
    };
    this.prog = gl.createProgram();
    gl.attachShader(this.prog, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(this.prog, compile(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(this.prog); gl.useProgram(this.prog);
    this.aPos = gl.getAttribLocation(this.prog, 'aPos');
    this.aCol = gl.getAttribLocation(this.prog, 'aCol');
    this.uMvp = gl.getUniformLocation(this.prog, 'uMvp');
    this.uView = gl.getUniformLocation(this.prog, 'uView');
    this.uAlpha = gl.getUniformLocation(this.prog, 'uAlpha');
    this.uFog = gl.getUniformLocation(this.prog, 'uFog');
    this.staticBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.staticBuf);
    gl.bufferData(gl.ARRAY_BUFFER, buildStatic(), gl.STATIC_DRAW);
    this.staticCount = buildStaticCount(this.staticBuf, gl);
    this.dynBuf = gl.createBuffer();
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
  }
  drawBuffer(data, count, alpha) {
    const gl = this.gl;
    if (data) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dynBuf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    } else gl.bindBuffer(gl.ARRAY_BUFFER, this.staticBuf);
    gl.enableVertexAttribArray(this.aPos); gl.enableVertexAttribArray(this.aCol);
    gl.vertexAttribPointer(this.aPos, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(this.aCol, 3, gl.FLOAT, false, 24, 12);
    gl.uniform1f(this.uAlpha, alpha);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }
  draw(s) {
    const gl = this.gl, canvas = gl.canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.floor(canvas.clientWidth * dpr), h = Math.floor(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const p = s.plane, basis = planeBasis(p.heading, p.pitch, p.roll);
    const pos = [p.x, p.y, p.z];
    let eye, target, upHint = [0, 1, 0];
    if (s.camera) { eye = s.camera.eye; target = s.camera.target; }
    else if (s.cockpit) {
      eye = add(add(pos, basis.u, 2.4), basis.f, 2.5);
      target = add(eye, basis.f, 120); upHint = basis.u;
    } else {
      eye = add(add(pos, basis.f, -36), basis.u, 11);
      const ground = terrainHeight(eye[0], eye[2]) + 4;
      if (eye[1] < ground) eye[1] = ground;
      target = add(add(pos, basis.f, 70), basis.u, 2);
      upHint = add([0,1,0], basis.u, 0.35);
    }
    const cam = lookAt(eye, target, upHint);
    const mvp = matMul(perspective(1.08, w / h, 0.5, 12000), cam.view);
    gl.uniformMatrix4fv(this.uMvp, false, mvp);
    gl.uniformMatrix4fv(this.uView, false, cam.view);
    gl.uniform3f(this.uFog, 0.94, 0.60, 0.43);
    gl.disable(gl.BLEND); gl.depthMask(true);
    this.drawBuffer(null, this.staticCount, 1);
    const dyn = buildDynamic(s, cam.right, cam.up);
    this.drawBuffer(dyn.solid, dyn.solid.length / 6, 1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    this.drawBuffer(dyn.pillar, dyn.pillar.length / 6, 0.11);
    this.drawBuffer(dyn.glow, dyn.glow.length / 6, 0.95);
    gl.depthMask(true); gl.disable(gl.BLEND);
    s._cam = { eye, fwd: cam.fwd, right: cam.right, up: cam.up };
  }
}
function buildStaticCount(buf, gl) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  return gl.getBufferParameter(gl.ARRAY_BUFFER, gl.BUFFER_SIZE) / 24;
}

// Sunset sky on the 2D canvas behind WebGL: gradient, low sun that swings with heading,
// early stars overhead and far cloud silhouettes.
export function drawSky(ctx, w, h, heading, time) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#16264f'); g.addColorStop(0.38, '#3d4a7d');
  g.addColorStop(0.62, '#b45a6e'); g.addColorStop(0.80, '#f08a4b'); g.addColorStop(1, '#f7b267');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // Sun sits in the west; heading 270deg faces it dead ahead.
  let rel = Math.atan2(Math.sin(-Math.PI/2 - heading), Math.cos(-Math.PI/2 - heading));
  const sx = w/2 + Math.tan(Math.max(-1.1, Math.min(1.1, rel))) * w * 0.62;
  const sy = h * 0.74;
  if (Math.abs(rel) < 1.25) {
    const glow = ctx.createRadialGradient(sx, sy, 10, sx, sy, h * 0.55);
    glow.addColorStop(0, 'rgba(255,214,140,0.95)'); glow.addColorStop(0.18, 'rgba(255,160,90,0.55)');
    glow.addColorStop(1, 'rgba(255,140,80,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffe9b8'; ctx.beginPath(); ctx.arc(sx, sy, h * 0.045, 0, Math.PI*2); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  let seed = 4242;
  for (let i = 0; i < 90; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const x = (seed % 1000) / 1000 * w;
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const y = (seed % 1000) / 1000 * h * 0.34;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.7 + i));
    ctx.globalAlpha = tw * (1 - y / (h * 0.4));
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.globalAlpha = 1;
  // Far cloud banks: soft ellipses drifting against the heading, lit pink from below.
  for (let i = 0; i < 8; i++) {
    const seedX = ((i * 7919) % 1400) / 1400;
    const cx = ((seedX - heading / (Math.PI * 2) + time * 0.0016) % 1 + 1) % 1 * (w * 1.3) - w * 0.15;
    const cy = h * (0.08 + (i % 4) * 0.075);
    const cw = w * (0.10 + (i % 4) * 0.035);
    for (let k = 0; k < 5; k++) {
      const ex = cx + (k - 2) * cw * 0.34, ey = cy + Math.sin(i * 3 + k) * 7;
      const grad = ctx.createRadialGradient(ex, ey, 2, ex, ey, cw * 0.42);
      grad.addColorStop(0, 'rgba(255,196,168,0.22)');
      grad.addColorStop(0.7, 'rgba(240,150,140,0.10)');
      grad.addColorStop(1, 'rgba(240,150,140,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.ellipse(ex, ey, cw * 0.42, cw * 0.13, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
}
