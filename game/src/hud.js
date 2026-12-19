// Cockpit instruments and screens, drawn on the 2D canvas above the WebGL view.
import { RUNWAY, WORLD } from './world.js';

const INK = '#fff4e0', DIM = 'rgba(255,244,224,0.72)', GOLD = '#ffc95e', TEAL = '#5fe3e0';
const PANEL = 'rgba(16,24,44,0.66)', EDGE = 'rgba(255,201,94,0.55)';

function panel(ctx, x, y, w, h, r = 14) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL; ctx.fill();
  ctx.strokeStyle = EDGE; ctx.lineWidth = 1.5; ctx.stroke();
}
function text(ctx, s, x, y, size, color = INK, align = 'left', font = 'Georgia,serif', weight = '') {
  ctx.font = `${weight} ${size}px ${font}`.trim();
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}
const mono = (ctx, s, x, y, size, color = INK, align = 'left') =>
  text(ctx, s, x, y, size, color, align, 'ui-monospace,Menlo,monospace', 'bold');
export const fmtTime = sec => {
  sec = Math.max(0, Math.ceil(sec));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};
export const headingDeg = h => ((Math.round(h * 180 / Math.PI) % 360) + 360) % 360;

function compass(ctx, w, heading) {
  const cw = Math.min(460, w * 0.44), x = w / 2 - cw / 2, y = 16;
  panel(ctx, x, y, cw, 40, 10);
  const deg = headingDeg(heading);
  ctx.save(); ctx.beginPath(); ctx.roundRect(x + 6, y + 4, cw - 12, 32, 8); ctx.clip();
  for (let val = Math.floor((deg - 60) / 5) * 5; val <= deg + 60; val += 5) {
    const d = val - deg;
    const val360 = ((val % 360) + 360) % 360;
    const px = w / 2 + d * (cw / 130);
    const major = val360 % 30 === 0;
    ctx.strokeStyle = major ? GOLD : DIM; ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(px, y + 30); ctx.lineTo(px, y + (major ? 18 : 24)); ctx.stroke();
    if (major) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[val360] || String(val360 / 10).padStart(2, '0');
      mono(ctx, label, px, y + 12, 13, val360 % 90 === 0 ? GOLD : INK, 'center');
    }
  }
  ctx.restore();
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.moveTo(w/2 - 7, y + 2); ctx.lineTo(w/2 + 7, y + 2); ctx.lineTo(w/2, y + 12); ctx.fill();
}

function minimap(ctx, s, x, y, size) {
  panel(ctx, x, y, size, size, 12);
  const map = (wx, wz) => [x + (wx / WORLD * 0.5 + 0.5) * size, y + (wz / WORLD * 0.5 + 0.5) * size];
  ctx.save(); ctx.beginPath(); ctx.roundRect(x + 3, y + 3, size - 6, size - 6, 10); ctx.clip();
  ctx.fillStyle = 'rgba(24,70,96,0.85)'; ctx.fillRect(x, y, size, size);
  ctx.fillStyle = 'rgba(94,160,92,0.9)';
  for (const [ix, iz, r] of s.islandDots) {
    const [px, py] = map(ix, iz);
    ctx.beginPath(); ctx.arc(px, py, r / WORLD * size * 0.36, 0, Math.PI * 2); ctx.fill();
  }
  const [rx, ry] = map(RUNWAY.x, RUNWAY.z);
  ctx.save(); ctx.translate(rx, ry); ctx.rotate(RUNWAY.heading);
  ctx.fillStyle = '#e8e2d0'; ctx.fillRect(-2, -11, 4, 22); ctx.restore();
  s.rings.forEach((ring, i) => {
    const [px, py] = map(ring.x, ring.z);
    ctx.strokeStyle = ring.state === 'done' ? '#57e389' : i === s.nextRing ? GOLD : TEAL;
    ctx.lineWidth = i === s.nextRing ? 3 : 2;
    ctx.beginPath(); ctx.arc(px, py, i === s.nextRing ? 6 : 4.5, 0, Math.PI * 2); ctx.stroke();
  });
  const [px, py] = map(s.plane.x, s.plane.z);
  ctx.save(); ctx.translate(px, py); ctx.rotate(s.plane.heading);
  ctx.fillStyle = '#fff'; ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill();
  ctx.restore(); ctx.restore();
  text(ctx, 'EMBER ISLES', x + size / 2, y + size + 13, 11, DIM, 'center');
}

function horizon(ctx, s, cx, cy, r) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy); ctx.rotate(-s.plane.roll);
  const off = Math.max(-r, Math.min(r, s.plane.pitch * r * 1.7));
  ctx.fillStyle = '#4a7fb5'; ctx.fillRect(-r * 1.6, -r * 1.6 + off, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a5a33'; ctx.fillRect(-r * 1.6, off, r * 3.2, r * 1.6);
  ctx.strokeStyle = INK; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, off); ctx.lineTo(r * 1.6, off); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = EDGE; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.2, cy); ctx.lineTo(cx, cy + r * 0.16);
  ctx.lineTo(cx + r * 0.2, cy); ctx.lineTo(cx + r * 0.62, cy); ctx.stroke();
}

function bar(ctx, x, y, w, frac, color, label, value) {
  text(ctx, label, x, y, 11, DIM);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(x + 80, y - 6, w, 12, 6); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.roundRect(x + 80, y - 6, Math.max(0, Math.min(1, frac)) * w, 12, 6); ctx.fill();
  mono(ctx, value, x + 88 + w, y, 12, INK);
}

export function drawHud(ctx, w, h, s) {
  ctx.clearRect(0, 0, w, h);
  if (s.screen === 'title') return drawTitle(ctx, w, h, s);
  const p = s.plane;
  compass(ctx, w, p.heading);
  // Mission card
  panel(ctx, 18, 16, 302, 104);
  text(ctx, 'SKY MAIL RUN', 34, 38, 13, GOLD, 'left', 'Georgia,serif', 'bold');
  mono(ctx, `RINGS  ${s.cleared} / ${s.rings.length}`, 34, 64, 21);
  mono(ctx, `SCORE  ${s.score.toLocaleString('en-US')}`, 34, 90, 16, TEAL);
  mono(ctx, fmtTime(s.timeLeft), 304, 64, 21, s.timeLeft < 30 ? '#ff8a70' : INK, 'right');
  text(ctx, 'to dusk', 304, 90, 12, DIM, 'right');
  minimap(ctx, s, w - 178, 16, 160);
  // Flight data, bottom left
  panel(ctx, 18, h - 168, 300, 150);
  const knots = Math.round(p.speed * 1.944), feet = Math.max(0, Math.round(p.y * 3.281));
  mono(ctx, `${knots}`, 36, h - 132, 34); text(ctx, 'knots', 118, h - 124, 13, DIM);
  mono(ctx, `${feet.toLocaleString('en-US')}`, 178, h - 132, 30); text(ctx, 'feet', 272, h - 124, 13, DIM);
  mono(ctx, `HDG ${String(headingDeg(p.heading)).padStart(3, '0')}°`, 36, h - 100, 16, TEAL);
  mono(ctx, `VSI ${p.vspeed >= 0 ? '+' : ''}${Math.round(p.vspeed * 196.85)}`, 168, h - 100, 16, TEAL);
  bar(ctx, 36, h - 70, 132, p.throttle, GOLD, 'THROTTLE', `${Math.round(p.throttle * 100)}%`);
  bar(ctx, 36, h - 42, 132, s.hull / 100, s.hull > 45 ? '#57e389' : '#ff8a70', 'HULL', `${Math.ceil(s.hull)}%`);
  horizon(ctx, s, w - 98, h - 98, 62);
  text(ctx, s.cockpit ? 'COCKPIT · C' : 'CHASE · C', w - 98, h - 20, 11, DIM, 'center');
  // Centre reticle
  ctx.strokeStyle = 'rgba(255,244,224,0.85)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(w/2, h/2, 16, 0, Math.PI*2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w/2 - 30, h/2); ctx.lineTo(w/2 - 20, h/2);
  ctx.moveTo(w/2 + 20, h/2); ctx.lineTo(w/2 + 30, h/2); ctx.stroke();
  // Next-ring marker / edge arrow
  if (s.marker && s.screen === 'fly') {
    const m = s.marker;
    const mx = Math.max(46, Math.min(w - 46, m.x)), my = Math.max(80, Math.min(h - 60, m.y));
    const offscreen = mx !== m.x || my !== m.y || m.behind;
    ctx.save(); ctx.translate(mx, my);
    if (offscreen) ctx.rotate(Math.atan2(my - h/2, mx - w/2) + Math.PI / 2);
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3;
    ctx.beginPath();
    if (offscreen) { ctx.moveTo(0, -14); ctx.lineTo(10, 8); ctx.lineTo(-10, 8); ctx.closePath(); }
    else { ctx.moveTo(0, -15); ctx.lineTo(12, 0); ctx.lineTo(0, 15); ctx.lineTo(-12, 0); ctx.closePath(); }
    ctx.stroke(); ctx.restore();
    mono(ctx, `${Math.round(m.dist)} m`, mx, my + 28, 13, GOLD, 'center');
  }
  if (s.stall && s.screen === 'fly') {
    const blink = Math.sin(s.time * 9) > -0.2;
    if (blink) {
      panel(ctx, w/2 - 120, h * 0.24, 240, 46, 10);
      mono(ctx, '⚠ STALL — NOSE DOWN', w/2, h * 0.24 + 23, 17, '#ff8a70', 'center');
    }
  }
  if (s.banner && s.time < s.banner.until) {
    ctx.globalAlpha = Math.min(1, (s.banner.until - s.time) / 0.5);
    text(ctx, s.banner.text, w/2, h * 0.17, 34, GOLD, 'center', 'Georgia,serif', 'bold');
    if (s.banner.sub) text(ctx, s.banner.sub, w/2, h * 0.17 + 36, 17, INK, 'center');
    ctx.globalAlpha = 1;
  }
  text(ctx, 'W/S pitch · A/D bank · SHIFT/CTRL throttle · drag mouse to steer · wheel throttle · P pause · M mute',
       w/2, h - 14, 12, 'rgba(255,244,224,0.55)', 'center');
  if (s.screen === 'pause') drawOverlay(ctx, w, h, 'Paused', ['The mail can wait a moment.'], 'P or Enter to fly on');
  if (s.screen === 'crashed') drawOverlay(ctx, w, h, 'Down in the Ember Isles',
    [`Rings cleared: ${s.cleared} of ${s.rings.length}`, `Score: ${s.score.toLocaleString('en-US')}`,
     s.crashReason || 'The little seaplane came to grief.'], 'Enter to try the run again');
  if (s.screen === 'won') drawWin(ctx, w, h, s);
}

function drawOverlay(ctx, w, h, title, lines, foot) {
  ctx.fillStyle = 'rgba(10,16,32,0.55)'; ctx.fillRect(0, 0, w, h);
  const pw = Math.min(560, w * 0.86), ph = 150 + lines.length * 34;
  panel(ctx, w/2 - pw/2, h/2 - ph/2, pw, ph, 18);
  text(ctx, title, w/2, h/2 - ph/2 + 52, 34, GOLD, 'center', 'Georgia,serif', 'bold');
  lines.forEach((line, i) => text(ctx, line, w/2, h/2 - ph/2 + 104 + i * 34, 18, INK, 'center'));
  text(ctx, foot, w/2, h/2 + ph/2 - 30, 15, TEAL, 'center');
}

function drawWin(ctx, w, h, s) {
  ctx.fillStyle = 'rgba(10,16,32,0.45)'; ctx.fillRect(0, 0, w, h);
  const pw = Math.min(600, w * 0.88), ph = 430;
  panel(ctx, w/2 - pw/2, h/2 - ph/2, pw, ph, 18);
  text(ctx, 'Mail delivered before dusk', w/2, h/2 - ph/2 + 54, 36, GOLD, 'center', 'Georgia,serif', 'bold');
  const rows = [
    ['Rings threaded', `${s.cleared} / ${s.rings.length}`],
    ['Ring points', s.ringScore.toLocaleString('en-US')],
    ['Time to spare', `${fmtTime(s.timeLeft)}  (+${s.timeBonus.toLocaleString('en-US')})`],
    ['Landing', `${s.landingGrade}  (+${s.landingBonus.toLocaleString('en-US')})`],
    ['Hull remaining', `${Math.ceil(s.hull)}%`],
  ];
  rows.forEach(([k, v], i) => {
    const y = h/2 - ph/2 + 122 + i * 40;
    text(ctx, k, w/2 - pw/2 + 52, y, 18, DIM);
    mono(ctx, v, w/2 + pw/2 - 52, y, 18, INK, 'right');
  });
  text(ctx, `FINAL SCORE  ${s.score.toLocaleString('en-US')}`, w/2, h/2 + ph/2 - 92, 28, TEAL, 'center', 'Georgia,serif', 'bold');
  text(ctx, `Postmaster's grade: ${s.grade}`, w/2, h/2 + ph/2 - 54, 20, GOLD, 'center');
  text(ctx, 'Enter to fly the run again', w/2, h/2 + ph/2 - 24, 15, DIM, 'center');
}

function drawTitle(ctx, w, h, s) {
  const pw = Math.min(540, w * 0.5), x = 40, y = Math.max(24, h * 0.06), ph = Math.min(600, h - y - 24);
  panel(ctx, x, y, pw, ph, 20);
  text(ctx, 'EMBER ISLES', x + 38, y + 58, 20, TEAL, 'left', 'Georgia,serif', 'bold');
  text(ctx, 'Sky Courier', x + 36, y + 112, 62, GOLD, 'left', 'Georgia,serif', 'bold');
  const lines = [
    'Dusk is coming and the island post must fly.',
    'Thread all twelve golden rings over the',
    'archipelago, then put the little seaplane',
    'down on the runway — gently, if you can.',
  ];
  lines.forEach((line, i) => text(ctx, line, x + 38, y + 162 + i * 26, 18, INK));
  const controls = [
    ['W / S or ↑ / ↓', 'pitch the nose'],
    ['A / D or ← / →', 'bank and turn'],
    ['SHIFT / CTRL', 'throttle up / down'],
    ['Mouse drag', 'steer like a stick'],
    ['Mouse wheel', 'throttle'],
    ['C', 'chase / cockpit camera'],
    ['P · M', 'pause · mute'],
  ];
  controls.forEach(([k, v], i) => {
    const cy = y + 286 + i * 29;
    mono(ctx, k, x + 38, cy, 15, GOLD);
    text(ctx, v, x + 238, cy, 15, DIM);
  });
  const pulse = 0.75 + Math.sin(s.time * 3) * 0.25;
  ctx.globalAlpha = pulse;
  text(ctx, '▶  Click or press Enter to take off', x + 38, y + ph - 42, 22, TEAL, 'left', 'Georgia,serif', 'bold');
  ctx.globalAlpha = 1;
  mono(ctx, `BEST  ${s.best.toLocaleString('en-US')}`, w - 40, 34, 16, GOLD, 'right');
}
