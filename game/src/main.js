// Ember Isles Sky Courier — game state, arcade flight model, input and the mission loop.
// Fly the mail through twelve rings before dusk, then land on the island runway.
import { Renderer, drawSky, planeBasis } from './render.js';
import { drawHud, fmtTime } from './hud.js';
import { Sound } from './audio.js';
import { RUNWAY, START, WORLD, makeRings, onRunway, seededClouds, terrainHeight } from './world.js';

const skyCanvas = document.getElementById('sky');
const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const statusEl = document.getElementById('status');
const renderer = new Renderer(glCanvas);
const sound = new Sound();
const params = new URLSearchParams(location.search);
const shot = params.get('shot');

const ISLAND_DOTS = [
  [-1150,1050,720],[250,1250,620],[1250,850,700],[-350,250,560],[950,-150,760],
  [-1250,-250,640],[150,-850,700],[1400,-1050,620],[-850,-1250,700],[-1750,250,520],
  [1850,250,560],[350,2050,640],[-450,-2050,680],[1650,1750,520],[-1850,-1450,560],
];

const s = {
  screen: 'title', time: 0, cockpit: false, islandDots: ISLAND_DOTS,
  plane: {}, rings: makeRings(), nextRing: 0, cleared: 0,
  score: 0, ringScore: 0, timeBonus: 0, landingBonus: 0, landingGrade: '', grade: '',
  timeLeft: 240, hull: 100, stall: false, banner: null, marker: null,
  clouds: seededClouds(), best: 0, crashReason: '', camera: null, _cam: null,
};
try { s.best = Number(localStorage.getItem('ember-isles-best') || 0) || 0; } catch { /* private mode */ }

function resetPlane() {
  s.plane = { ...START, roll: 0, throttle: 0.72, vspeed: 0 };
}
resetPlane();

function startRun() {
  resetPlane();
  s.rings = makeRings(); s.nextRing = 0; s.cleared = 0;
  s.score = 0; s.ringScore = 0; s.timeBonus = 0; s.landingBonus = 0;
  s.timeLeft = 240; s.hull = 100; s.crashReason = ''; s.camera = null;
  s.screen = 'fly';
  banner('The mail must fly!', 'Thread the golden ring — follow the marker', 3.2);
  statusEl.textContent = 'Run started. Fly through the golden ring.';
  sound.start();
}
function banner(text, sub, seconds = 2.4) {
  s.banner = { text, sub, until: s.time + seconds };
}

// ---------- input ----------
const keys = new Set();
let drag = null, dragPitch = 0, dragRoll = 0;
addEventListener('keydown', e => {
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.code === 'Enter' || e.code === 'Space') {
    if (s.screen === 'title' || s.screen === 'crashed' || s.screen === 'won') startRun();
    else if (s.screen === 'pause') s.screen = 'fly';
  }
  if (e.code === 'KeyP') {
    if (s.screen === 'fly') s.screen = 'pause';
    else if (s.screen === 'pause') s.screen = 'fly';
  }
  if (e.code === 'KeyC' && s.screen === 'fly') s.cockpit = !s.cockpit;
  if (e.code === 'KeyM') banner(sound.toggleMute() ? 'Sound off' : 'Sound on', '', 1.2);
  if (e.code === 'KeyR' && (s.screen === 'fly' || s.screen === 'pause')) startRun();
});
addEventListener('keyup', e => keys.delete(e.code));
hudCanvas.addEventListener('pointerdown', e => {
  sound.start();
  if (s.screen === 'title' || s.screen === 'crashed' || s.screen === 'won') { startRun(); return; }
  drag = { x: e.clientX, y: e.clientY };
  hudCanvas.setPointerCapture(e.pointerId);
});
hudCanvas.addEventListener('pointermove', e => {
  if (!drag) return;
  dragRoll += (e.clientX - drag.x) * 0.004;    // drag right = bank right
  dragPitch += (drag.y - e.clientY) * 0.004;   // drag up = climb
  drag = { x: e.clientX, y: e.clientY };
});
addEventListener('pointerup', () => { drag = null; });
addEventListener('wheel', e => {
  if (s.screen === 'fly') s.plane.throttle = clamp(s.plane.throttle - Math.sign(e.deltaY) * 0.06, 0, 1);
}, { passive: true });

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- flight model ----------
let scrapeCooldown = 0;
function stepFlight(dt) {
  const p = s.plane;
  const pitchIn = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0)
                - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const rollIn = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0)
               - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
  if (keys.has('ShiftLeft') || keys.has('ShiftRight')) p.throttle = clamp(p.throttle + dt * 0.55, 0, 1);
  if (keys.has('ControlLeft') || keys.has('ControlRight')) p.throttle = clamp(p.throttle - dt * 0.55, 0, 1);

  // Mouse drag acts like a stick: it nudges attitude, then bleeds away.
  p.pitch = clamp(p.pitch + (pitchIn * 0.85 + dragPitch * 6) * dt, -0.85, 0.75);
  dragPitch *= Math.pow(0.02, dt);
  const targetRoll = clamp(rollIn * 0.95 - dragRoll * 4, -1.15, 1.15);
  dragRoll *= Math.pow(0.02, dt);
  p.roll = lerp(p.roll, targetRoll, 1 - Math.pow(0.0015, dt));
  if (!pitchIn) p.pitch = lerp(p.pitch, 0, 1 - Math.pow(0.45, dt)); // gentle self-level

  s.stall = p.speed < 36;
  if (s.stall) p.pitch = clamp(p.pitch - dt * 0.55, -0.85, 0.75);   // nose drops in a stall

  const targetSpeed = Math.min(118, 25 + p.throttle * p.throttle * 105 - Math.sin(p.pitch) * 46);
  p.speed = lerp(p.speed, Math.max(14, targetSpeed), 1 - Math.pow(0.22, dt));
  p.heading -= Math.sin(p.roll) * (26 / Math.max(30, p.speed)) * dt * 1.55;

  const basis = planeBasis(p.heading, p.pitch, 0);
  const sink = s.stall ? (36 - p.speed) * 0.55 : 0;
  p.vspeed = basis.f[1] * p.speed - sink;
  const prev = { x: p.x, y: p.y, z: p.z };
  p.x += basis.f[0] * p.speed * dt;
  p.y += p.vspeed * dt;
  p.z += basis.f[2] * p.speed * dt;
  if (p.y > 1150) { p.y = 1150; p.pitch = Math.min(p.pitch, 0); }
  // Soft world edge: a firm headwind pushes the courier home.
  const edge = Math.hypot(p.x, p.z);
  if (edge > WORLD) {
    p.x *= WORLD / edge; p.z *= WORLD / edge;
    banner('Open ocean — turn back!', 'The mail route stays over the Ember Isles', 1.6);
  }
  s.timeLeft -= dt;
  if (s.timeLeft <= 0) return endRun(false, 'Dusk fell with mail still aboard. The islands light their lamps without you.');
  checkRing(prev);
  checkGround(dt);
}

function checkRing(prev) {
  const ring = s.rings[s.nextRing];
  if (!ring) return;
  const p = s.plane;
  const normal = [Math.sin(ring.heading), 0, -Math.cos(ring.heading)];
  const dotPrev = (prev.x - ring.x) * normal[0] + (prev.z - ring.z) * normal[2];
  const dotNow = (p.x - ring.x) * normal[0] + (p.z - ring.z) * normal[2];
  if (dotPrev === 0 || Math.sign(dotPrev) === Math.sign(dotNow)) return;
  // Where the flight path pierced the ring's plane, measured from its centre.
  const t = dotPrev / (dotPrev - dotNow);
  const hx = prev.x + (p.x - prev.x) * t, hy = prev.y + (p.y - prev.y) * t, hz = prev.z + (p.z - prev.z) * t;
  const dist = Math.hypot(hx - ring.x, hy - ring.y, hz - ring.z);
  if (dist > ring.radius) return;
  ring.state = 'done';
  s.cleared++; s.nextRing++;
  const centreBonus = Math.round(500 * (1 - dist / ring.radius));
  const points = 1000 + centreBonus;
  s.ringScore += points; s.score += points;
  sound.chime(centreBonus > 320);
  if (s.nextRing >= s.rings.length) {
    banner('All twelve rings — mail aboard!', 'Now land on the runway, slow and gentle', 3.6);
    statusEl.textContent = 'All rings cleared. Land on the runway.';
  } else {
    banner(centreBonus > 320 ? 'Dead centre!' : `Ring ${s.cleared} threaded`,
           `+${points.toLocaleString('en-US')} · ${s.rings.length - s.cleared} to go`, 2.0);
    statusEl.textContent = `Ring ${s.cleared} of ${s.rings.length} cleared.`;
  }
}

function checkGround(dt) {
  const p = s.plane;
  scrapeCooldown = Math.max(0, scrapeCooldown - dt);
  const ground = Math.max(terrainHeight(p.x, p.z), 0);
  if (p.y > ground + 3.2) return;
  const gentle = p.vspeed > -10 && Math.abs(p.pitch) < 0.22 && Math.abs(p.roll) < 0.5;
  if (onRunway(p.x, p.z, 6) && s.nextRing >= s.rings.length) {
    if (gentle && p.speed < 62) return land();
    if (p.vspeed <= -16) return endRun(false, 'You arrived on the runway all at once. The mail survived; the seaplane did not.');
    // A fast or steep arrival bounces back into the air for another circuit.
    p.y = ground + 9; p.pitch = 0.14; p.speed *= 0.9;
    s.hull -= 12; sound.thud();
    banner('Bounced!', 'Slower and flatter on the next approach', 2.2);
    if (s.hull <= 0) endRun(false, 'One bounce too many — the undercarriage gave up.');
    return;
  }
  if (ground <= 0.5 && gentle && p.speed < 54) {
    return endRun(false, s.nextRing >= s.rings.length
      ? 'A tidy ditching, but the postmaster wanted the runway.'
      : 'You ditched in the lagoon with mail still aboard.');
  }
  if (p.vspeed <= -18 || p.speed > 105) {
    return endRun(false, ground <= 0.5 ? 'You hit the water far too fast.' : 'You flew into the island. The island won.');
  }
  // A scrape: damage, a bounce skyward, and a lesson.
  p.y = ground + 8; p.pitch = Math.max(p.pitch, 0.16); p.speed *= 0.84;
  if (scrapeCooldown === 0) {
    s.hull -= 16; scrapeCooldown = 1.2; sound.thud();
    banner('Hull scrape!', `${Math.max(0, Math.ceil(s.hull))}% hull remaining`, 2.0);
    if (s.hull <= 0) endRun(false, 'The hull finally gave up over the Ember Isles.');
  }
}

function land() {
  const p = s.plane;
  s.timeBonus = Math.round(s.timeLeft) * 15;
  const softness = clamp(1 - Math.abs(p.vspeed) / 10, 0, 1);
  const slowness = clamp(1 - Math.max(0, p.speed - 34) / 30, 0, 1);
  s.landingBonus = Math.round(400 + 1100 * softness * 0.65 + 700 * slowness * 0.35);
  s.landingGrade = softness > 0.82 ? 'Feather-soft' : softness > 0.55 ? 'Tidy' : softness > 0.3 ? 'Firm' : 'Arrived';
  s.score += s.timeBonus + s.landingBonus;
  s.grade = s.score >= 21000 ? 'S — Postmaster General' : s.score >= 18500 ? 'A — Island Ace'
          : s.score >= 16000 ? 'B — Reliable Courier' : 'C — Mail Delivered';
  endRun(true);
}

function endRun(won, reason = '') {
  s.screen = won ? 'won' : 'crashed';
  s.crashReason = reason;
  if (won) sound.fanfare(); else sound.thud();
  if (s.score > s.best) {
    s.best = s.score;
    try { localStorage.setItem('ember-isles-best', String(s.best)); } catch { /* ignore */ }
  }
  statusEl.textContent = won ? `Mail delivered. Final score ${s.score}.` : reason;
}

// ---------- marker projection ----------
function updateMarker(w, h) {
  s.marker = null;
  if (s.screen !== 'fly' || !s._cam) return;
  const ring = s.rings[s.nextRing];
  const target = ring ? [ring.x, ring.y, ring.z] : [RUNWAY.x, RUNWAY.elev + 12, RUNWAY.z];
  const p = s.plane;
  const v = [target[0] - p.x, target[1] - p.y, target[2] - p.z];
  const dist = Math.hypot(...v);
  const { fwd, right, up } = s._cam;
  const df = v[0]*fwd[0] + v[1]*fwd[1] + v[2]*fwd[2];
  const dr = v[0]*right[0] + v[1]*right[1] + v[2]*right[2];
  const du = v[0]*up[0] + v[1]*up[1] + v[2]*up[2];
  const scale = (h / 2) / Math.tan(0.54);
  if (df > 4) s.marker = { x: w/2 + dr / df * scale, y: h/2 - du / df * scale, dist, behind: false };
  else s.marker = { x: w/2 + (dr >= 0 ? w : -w), y: h/2 - Math.sign(du || 1) * h * 0.3, dist, behind: true };
}

// ---------- title orbit & screenshot poses ----------
function titlePose(dt) {
  const p = s.plane, t = s.time;
  p.x = 320 + Math.cos(t * 0.11) * 430;
  p.z = 1520 + Math.sin(t * 0.11) * 430;
  p.y = 365 + Math.sin(t * 0.5) * 24;
  p.heading = -t * 0.11 + Math.PI; // tangent to the circle, nose into the turn
  p.pitch = 0.03; p.roll = 0.42; p.speed = 64; p.throttle = 0.7; p.vspeed = 0;
  const a = t * 0.07 + 2.2;
  s.camera = {
    eye: [p.x + Math.cos(a) * 56, p.y + 16, p.z + Math.sin(a) * 56],
    target: [p.x, p.y + 2, p.z],
  };
}

function applyShot(name) {
  s.time = 14;
  if (name === 'title') { titlePose(0); return; }
  s.screen = 'fly'; s.camera = null;
  if (name === 'flight') {
    Object.assign(s.plane, { x: -60, y: 300, z: 930, heading: 1.28, pitch: 0.05, roll: -0.38, speed: 88, throttle: 0.82, vspeed: 3 });
    s.cleared = 2; s.nextRing = 2; s.score = 2850; s.ringScore = 2850; s.timeLeft = 196;
    s.rings[0].state = s.rings[1].state = 'done';
    banner('Ring 2 threaded', '+1,420 · 10 to go', 99);
  } else if (name === 'ring') {
    const ring = s.rings[7];
    Object.assign(s.plane, {
      x: ring.x - Math.sin(ring.heading) * 215, y: ring.y + 10,
      z: ring.z + Math.cos(ring.heading) * 215,
      heading: ring.heading, pitch: -0.02, roll: 0.18, speed: 92, throttle: 0.86, vspeed: -1,
    });
    s.cleared = 7; s.nextRing = 7; s.score = 10480; s.ringScore = 10480; s.timeLeft = 118;
    s.rings.forEach((r, i) => { if (i < 7) r.state = 'done'; });
  } else if (name === 'landing') {
    const dir = [Math.sin(RUNWAY.heading), -Math.cos(RUNWAY.heading)];
    Object.assign(s.plane, {
      x: RUNWAY.x - dir[0] * 440, y: RUNWAY.elev + 84, z: RUNWAY.z - dir[1] * 440,
      heading: RUNWAY.heading, pitch: -0.07, roll: 0.04, speed: 39, throttle: 0.30, vspeed: -3.2,
    });
    s.cleared = 12; s.nextRing = 12; s.score = 17240; s.ringScore = 17240; s.timeLeft = 74;
    s.rings.forEach(r => { r.state = 'done'; });
    banner('All twelve rings — mail aboard!', 'Now land on the runway, slow and gentle', 99);
  } else if (name === 'won') {
    applyShot('landing');
    s.screen = 'won'; s.timeBonus = 1110; s.landingBonus = 1380;
    s.landingGrade = 'Feather-soft'; s.score = 19730; s.grade = 'A — Island Ace'; s.banner = null;
  }
}
if (shot) applyShot(shot);
if (params.get('autostart')) startRun();

// ---------- main loop ----------
let last = performance.now(), shotFrames = 0, skyCache = null;
function frame(now) {
  if (shot && ++shotFrames > 4) return; // screenshot poses render a few frames, then hold still
  requestAnimationFrame(frame);
  const dt = Math.min(0.12, (now - last) / 1000);
  last = now;
  if (!shot) s.time += dt;
  for (const c of s.clouds) { c.x += c.drift * dt; if (c.x > 3300) c.x = -3300; }
  if (s.screen === 'title' && !shot) titlePose(dt);
  if (s.screen === 'fly' && !shot) {
    const steps = Math.max(1, Math.min(4, Math.ceil(dt / 0.033)));
    for (let i = 0; i < steps && s.screen === 'fly'; i++) stepFlight(dt / steps);
  }
  sound.update(s.plane.throttle, s.plane.speed, s.screen === 'fly');

  const w = innerWidth, h = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
  for (const canvas of [skyCanvas, hudCanvas]) {
    if (canvas.width !== Math.floor(w * dpr)) { canvas.width = Math.floor(w * dpr); canvas.height = Math.floor(h * dpr); }
  }
  if (!skyCache || skyCache.w !== w || skyCache.h !== h
      || Math.abs(skyCache.heading - s.plane.heading) > 0.012 || s.time - skyCache.at > 0.5) {
    const c = skyCache?.canvas || document.createElement('canvas');
    c.width = Math.floor(w * dpr); c.height = Math.floor(h * dpr);
    const cctx = c.getContext('2d');
    cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSky(cctx, w, h, s.plane.heading, s.time);
    skyCache = { canvas: c, w, h, heading: s.plane.heading, at: s.time };
  }
  const skyCtx = skyCanvas.getContext('2d');
  skyCtx.setTransform(1, 0, 0, 1, 0, 0);
  skyCtx.drawImage(skyCache.canvas, 0, 0);
  renderer.draw(s);
  updateMarker(w, h);
  const hudCtx = hudCanvas.getContext('2d');
  hudCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawHud(hudCtx, w, h, s);
}
requestAnimationFrame(frame);
window.__emberIsles = { state: s, startRun, fmtTime };
