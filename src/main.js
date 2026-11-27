import { PoseLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import './style.css';
import { ACTIVITY, GOALS, profileOk, energy, burned, bmiClass } from './calories.js';
import { cfg, setCfg, listModels } from './ollama.js';
import { saveFile } from './files.js';
import { buildReport } from './report.js';

/* ---------- helpers & storage ---------- */
const $ = s => document.querySelector(s);
const BASE = import.meta.env.BASE_URL;
const KEY = 'rehabquest.v1';
const db = JSON.parse(localStorage.getItem(KEY) || '{"patients":[],"sessions":[],"cur":null}');
const save = () => localStorage.setItem(KEY, JSON.stringify(db));
const uid = () => Math.random().toString(36).slice(2, 9);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ang = (a, b, c) => {
  const r = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
  const d = Math.abs(r * 180 / Math.PI);
  return d > 180 ? 360 - d : d;
};
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const seen = (...p) => p.every(q => q && q.v > 0.4);

const W = 960, H = 540;
const cv = $('#stage'), ctx = cv.getContext('2d');
cv.width = W; cv.height = H;
const GOLD = '#f4b73a', BLUE = '#3d8fe6', NAVY = '#0a2342';
const logo = new Image(); logo.src = BASE + 'logo.png';

/* ---------- camera + pose ---------- */
const video = $('#cam');
let landmarker = null, camOn = false, lm = null, lastVT = -1;

async function modelUrl() {
  const local = BASE + 'models/pose_landmarker_lite.task';
  try {
    const r = await fetch(local, { method: 'HEAD' });
    if (r.ok && !(r.headers.get('content-type') || '').includes('html')) return local;
  } catch {}
  return 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
}

async function wasmBase() {
  try {
    const r = await fetch(BASE + 'wasm/vision_wasm_internal.js', { method: 'HEAD' });
    if (r.ok && !(r.headers.get('content-type') || '').includes('html')) return BASE + 'wasm';
  } catch {}
  return 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
}

async function startCamera() {
  if (camOn) return true;
  try {
    msg('Starting camera and loading pose model…');
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 640, height: 480 }, audio: false });
    video.srcObject = stream;
    await video.play();
    const fileset = await FilesetResolver.forVisionTasks(await wasmBase());
    const opts = url => ({ baseOptions: { modelAssetPath: url, delegate: 'GPU' }, runningMode: 'VIDEO', numPoses: 1 });
    const url = await modelUrl();
    try { landmarker = await PoseLandmarker.createFromOptions(fileset, opts(url)); }
    catch { landmarker = await PoseLandmarker.createFromOptions(fileset, { ...opts(url), baseOptions: { modelAssetPath: url, delegate: 'CPU' } }); }
    camOn = true; msg('');
    return true;
  } catch (e) {
    camOn = false;
    msg('Camera not available. City Runner still works with arrow keys or by tapping the left, middle or right of the stage.');
    return false;
  }
}

const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
function drawCam(c, x, y, w, h) {
  c.save();
  c.beginPath(); c.roundRect(x, y, w, h, 14); c.clip();
  c.fillStyle = '#000'; c.fillRect(x, y, w, h);
  if (camOn && video.readyState >= 2) {
    c.save(); c.translate(x + w, y); c.scale(-1, 1); c.globalAlpha = .75; c.drawImage(video, 0, 0, w, h); c.restore();
  }
  if (lm) {
    c.strokeStyle = GOLD; c.lineWidth = 3; c.fillStyle = '#fff';
    for (const [a, b] of BONES) if (seen(lm[a], lm[b])) {
      c.beginPath(); c.moveTo(x + lm[a].x * w, y + lm[a].y * h); c.lineTo(x + lm[b].x * w, y + lm[b].y * h); c.stroke();
    }
    for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) if (seen(lm[i])) {
      c.beginPath(); c.arc(x + lm[i].x * w, y + lm[i].y * h, 4, 0, 7); c.fill();
    }
  }
  c.restore();
  c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 2; c.beginPath(); c.roundRect(x, y, w, h, 14); c.stroke();
}

/* ---------- drawing utils ---------- */
const text = (c, t, x, y, size, color = '#fff', align = 'left', weight = 700) => {
  c.font = `${weight} ${size}px "Avenir Next","Trebuchet MS","Segoe UI",system-ui,sans-serif`;
  c.fillStyle = color; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillText(t, x, y);
};
const bg = c => {
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0a2342'); g.addColorStop(1, '#10386a');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
};
const vbar = (c, x, y, h, v, label) => { // vertical form-score bar, like the reference screenshots
  c.fillStyle = 'rgba(255,255,255,.15)'; c.beginPath(); c.roundRect(x, y, 22, h, 11); c.fill();
  c.fillStyle = GOLD; const fh = Math.max(22, h * clamp(v)); c.beginPath(); c.roundRect(x, y + h - fh, 22, fh, 11); c.fill();
  text(c, label, x + 11, y - 10, 22, '#fff', 'center');
};
const ticks = (c, x, y, n, done) => { // rep ticks along the bottom
  const w = Math.min(18, 460 / n);
  for (let i = 0; i < n; i++) { c.fillStyle = i < done ? GOLD : 'rgba(255,255,255,.2)'; c.fillRect(x + i * (w + 4), y, w, 26); }
};

/* ---------- games ---------- */
function Runner() {
  let lane = 1, pl = 1, jump = 0, jcool = 0, base = null, objs = [], sp = 0, speed = .55, dist = 0;
  let score = 0, coins = 0, hits = 0, reps = 0, lives = 3, t = 0, flash = 0;
  const K = f => .1 + .9 * f;
  const hor = H * .3;
  const pos = (ln, z) => { const f = z * z; return { f, k: K(f), x: W / 2 + W * (ln - 1) * .3 * K(f), y: hor + (H - hor) * f }; };
  const setLane = n => { n = clamp(n, 0, 2); if (n !== lane) { lane = n; reps++; } };
  const doJump = () => { if (jcool <= 0) { jump = .6; jcool = .8; reps++; } };
  return {
    id: 'runner', title: 'City Runner', blurb: 'Lean left and right, hop over hurdles, grab coins.', dur: 60,
    key(e) { if (e === 'ArrowLeft') setLane(lane - 1); if (e === 'ArrowRight') setLane(lane + 1); if (e === 'ArrowUp' || e === ' ') doJump(); },
    tap(nx) { nx < .33 ? setLane(lane - 1) : nx > .67 ? setLane(lane + 1) : doJump(); },
    update(lm, dt) {
      t += dt; jcool -= dt; flash -= dt; speed = .55 + t * .005; dist += dt * speed * 4;
      if (lm && seen(lm[23], lm[24])) {
        const h = mid(lm[23], lm[24]);
        setLane(h.x < .42 ? 0 : h.x > .58 ? 2 : 1);
        base = base == null ? h.y : base + (h.y - base) * .01;
        if (h.y < base - .045) doJump();
      }
      if (jump > 0) jump -= dt;
      pl += (lane - pl) * Math.min(1, dt * 12);
      sp -= dt;
      if (sp <= 0) {
        sp = .8 + Math.random() * .5;
        const r = Math.random(), ln = Math.floor(Math.random() * 3);
        if (r < .5) for (let i = 0; i < 3; i++) objs.push({ lane: ln, z: -i * .12, type: 'coin' });
        else objs.push({ lane: ln, z: 0, type: r < .8 ? 'block' : 'hurdle' });
      }
      for (const o of objs) {
        o.z += speed * dt;
        if (!o.done && o.z > .86 && o.z < 1) {
          const same = Math.abs(o.lane - pl) < .55;
          if (same && o.type === 'coin') { o.done = true; coins++; score += 10; }
          else if (same && (o.type === 'block' || (o.type === 'hurdle' && jump <= 0))) { o.done = true; hits++; lives--; flash = .4; }
          else if (same && o.type === 'hurdle') { o.done = true; score += 5; }
        }
      }
      objs = objs.filter(o => o.z < 1.1);
    },
    over: () => lives <= 0,
    result: () => ({ score, reps, quality: (coins + 1) / (coins + hits * 3 + 1), extra: `${coins} coins, ${hits} hits` }),
    hud: () => `Coins ${coins}   Lives ${'♥'.repeat(Math.max(0, lives))}`,
    draw(c) {
      const g = c.createLinearGradient(0, 0, 0, hor); g.addColorStop(0, '#071a33'); g.addColorStop(1, '#2a5f9e');
      c.fillStyle = g; c.fillRect(0, 0, W, hor);
      c.fillStyle = '#0d2c4d'; c.fillRect(0, hor, W, H - hor);
      c.fillStyle = '#16406a'; c.beginPath();
      c.moveTo(W / 2 - W * .045, hor); c.lineTo(W / 2 + W * .045, hor); c.lineTo(W / 2 + W * .45, H); c.lineTo(W / 2 - W * .45, H); c.fill();
      c.strokeStyle = 'rgba(244,183,58,.55)'; c.lineWidth = 3;
      for (const off of [-.15, .15]) for (let i = 0; i < 8; i++) {
        const f0 = ((i + (dist % 1)) / 8) ** 2, f1 = ((i + (dist % 1) + .45) / 8) ** 2;
        const a = hor + (H - hor) * f0, b = hor + (H - hor) * Math.min(1, f1);
        c.beginPath(); c.moveTo(W / 2 + W * off * K(f0), a); c.lineTo(W / 2 + W * off * K(f1), b); c.stroke();
      }
      const items = objs.filter(o => o.z > 0 && !(o.done && o.type === 'coin')).sort((a, b) => a.z - b.z);
      for (const o of items) {
        const p = pos(o.lane, o.z), s = 110 * p.k;
        if (o.type === 'coin') { c.fillStyle = GOLD; c.beginPath(); c.arc(p.x, p.y - s * .3, s * .2, 0, 7); c.fill(); }
        else if (o.type === 'block') { c.fillStyle = '#2f6fb8'; c.beginPath(); c.roundRect(p.x - s * .45, p.y - s * .85, s * .9, s * .85, 8); c.fill(); c.strokeStyle = '#8fc2ff'; c.lineWidth = 2; c.stroke(); }
        else { c.fillStyle = GOLD; c.fillRect(p.x - s * .55, p.y - s * .35, s * 1.1, s * .16); c.fillRect(p.x - s * .55, p.y - s * .35, s * .08, s * .35); c.fillRect(p.x + s * .47, p.y - s * .35, s * .08, s * .35); }
      }
      const p = pos(pl, .96), s = 120 * p.k, jh = jump > 0 ? Math.sin((1 - jump / .6) * Math.PI) * s * .9 : 0;
      c.save(); if (flash > 0) c.globalAlpha = .5 + .5 * Math.sin(t * 60);
      c.fillStyle = BLUE; c.beginPath(); c.roundRect(p.x - s * .22, p.y - s * .75 - jh, s * .44, s * .6, s * .2); c.fill();
      c.fillStyle = GOLD; c.beginPath(); c.arc(p.x, p.y - s * .9 - jh, s * .17, 0, 7); c.fill();
      c.restore();
    },
    big: false
  };
}

function Squat() {
  let st = 'up', mn = 180, reps = 0, qs = [], angle = 170, t = 0;
  return {
    id: 'squat', title: 'Strength Levels', blurb: 'Squats with depth tracking. Each level adds reps.', dur: 60, big: true, needsCam: true,
    update(lm, dt) {
      t += dt;
      if (!lm || !seen(lm[23], lm[25], lm[27], lm[24], lm[26], lm[28])) return;
      angle = (ang(lm[23], lm[25], lm[27]) + ang(lm[24], lm[26], lm[28])) / 2;
      if (st === 'up' && angle < 120) { st = 'down'; mn = angle; }
      else if (st === 'down') {
        mn = Math.min(mn, angle);
        if (angle > 160) { st = 'up'; reps++; qs.push(clamp((165 - mn) / 75)); }
      }
    },
    over: () => false,
    result: () => ({ score: reps * 10 + Math.round(qs.reduce((a, b) => a + b, 0) * 5), reps, quality: qs.length ? qs.reduce((a, b) => a + b, 0) / qs.length : 0, extra: `${reps} squats` }),
    hud: () => `Reps ${reps}`,
    draw(c) {
      bg(c); drawCam(c, 40, 90, 560, 420);
      text(c, `${reps}`, 780, 300, 150, GOLD, 'center'); text(c, 'reps', 780, 340, 28, '#9bb4d3', 'center', 600);
      vbar(c, 650, 130, 340, clamp((175 - angle) / 85), Math.round(clamp((175 - angle) / 85) * 100));
      text(c, st === 'up' ? 'Bend your knees' : 'Now stand tall', 780, 420, 28, '#fff', 'center');
      ticks(c, 700, 470, 20, reps);
    }
  };
}

function Balance() {
  let hold = 0, cur = 0, best = 0, holds = 0, pts = [], counted = false, sway = 0, lifted = false, t = 0, qs = [];
  return {
    id: 'balance', title: 'Balance Game', blurb: 'Stand on one leg and keep the ring steady.', dur: 45, big: true, needsCam: true,
    update(lm, dt) {
      t += dt;
      if (!lm || !seen(lm[27], lm[28], lm[23], lm[24])) return;
      lifted = Math.abs(lm[27].y - lm[28].y) > .06;
      if (lifted) {
        cur += dt; hold += dt; best = Math.max(best, cur);
        pts.push(mid(lm[23], lm[24]).x); if (pts.length > 60) pts.shift();
        const m = pts.reduce((a, b) => a + b, 0) / pts.length;
        sway = Math.sqrt(pts.reduce((a, b) => a + (b - m) ** 2, 0) / pts.length);
        if (cur >= 3 && !counted) { counted = true; holds++; qs.push(clamp(1 - sway / .04)); }
      } else { cur = 0; pts = []; counted = false; sway = 0; }
    },
    over: () => false,
    result: () => ({ score: Math.round(hold * 10), reps: holds, quality: qs.length ? qs.reduce((a, b) => a + b, 0) / qs.length : 0, extra: `best hold ${best.toFixed(1)} s` }),
    hud: () => `Hold ${cur.toFixed(1)} s`,
    draw(c) {
      bg(c); drawCam(c, 40, 90, 560, 420);
      const cx = 780, cy = 260;
      c.lineWidth = 12; c.strokeStyle = 'rgba(255,255,255,.15)'; c.beginPath(); c.arc(cx, cy, 110, 0, 7); c.stroke();
      c.strokeStyle = lifted ? GOLD : BLUE; c.beginPath(); c.arc(cx, cy, 110, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(cur / 10)); c.stroke();
      text(c, cur.toFixed(1), cx, cy + 25, 72, '#fff', 'center'); text(c, 'seconds', cx, cy + 58, 22, '#9bb4d3', 'center', 600);
      text(c, lifted ? (sway < .015 ? 'Very steady' : 'Find your centre') : 'Lift one foot', cx, 430, 28, '#fff', 'center');
      text(c, `Best ${best.toFixed(1)} s   Holds ≥3 s: ${holds}`, cx, 470, 22, '#9bb4d3', 'center', 600);
    }
  };
}

function Walk() {
  const GOAL = 40; let steps = 0, last = -1, up = [false, false], t = 0;
  return {
    id: 'walk', title: 'Walking Mission', blurb: 'March on the spot to reach the flag.', dur: 90, big: true, needsCam: true,
    update(lm, dt) {
      t += dt;
      if (!lm) return;
      [[25, 23], [26, 24]].forEach(([k, h], i) => {
        if (!seen(lm[k], lm[h])) return;
        const lift = lm[k].y < lm[h].y + .075;
        if (lift && !up[i]) { up[i] = true; if (last !== i) { steps++; last = i; } } else if (!lift) up[i] = false;
      });
    },
    over: () => steps >= GOAL,
    result: () => ({ score: steps * 5, reps: steps, quality: clamp(steps / GOAL), extra: `${(steps * .7).toFixed(0)} m, ${steps >= GOAL ? 'mission complete' : 'mission open'}` }),
    hud: () => `Steps ${steps}/${GOAL}`,
    draw(c) {
      bg(c); drawCam(c, 40, 90, 560, 420);
      const x = 780, y0 = 480, y1 = 130, p = clamp(steps / GOAL);
      c.strokeStyle = 'rgba(255,255,255,.2)'; c.lineWidth = 8; c.setLineDash([2, 18]); c.lineCap = 'round';
      c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1); c.stroke(); c.setLineDash([]);
      c.strokeStyle = GOLD; c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y0 + (y1 - y0) * p); c.stroke();
      c.strokeStyle = '#9bb4d3'; c.lineWidth = 4; c.beginPath(); c.moveTo(x, y1); c.lineTo(x, y1 - 50); c.stroke();
      c.fillStyle = GOLD; c.beginPath(); c.moveTo(x, y1 - 50); c.lineTo(x + 42, y1 - 38); c.lineTo(x, y1 - 26); c.fill();
      c.fillStyle = BLUE; c.beginPath(); c.arc(x, y0 + (y1 - y0) * p, 16, 0, 7); c.fill();
      text(c, `${steps}`, 880, 300, 90, '#fff', 'center'); text(c, `of ${GOAL} steps`, 880, 335, 22, '#9bb4d3', 'center', 600);
      text(c, 'Lift your knees, alternate legs', 780, 520, 22, '#fff', 'center', 600);
    }
  };
}

const CATALOG = { runner: Runner, squat: Squat, balance: Balance, walk: Walk };
const META = Object.fromEntries(Object.entries(CATALOG).map(([k, f]) => { const g = f(); return [k, { title: g.title, blurb: g.blurb }]; }));

/* ---------- session flow ---------- */
let sel = 'runner', game = null, phase = 'idle', cd = 0, time = 0, last = null, prev = performance.now();
const msg = t => { $('#msg').textContent = t; };

async function begin() {
  const p = db.patients.find(x => x.id === db.cur);
  if (!p) { msg('Add a patient first, so results can be saved.'); $('#newName').focus(); return; }
  game = CATALOG[sel]();
  const ok = await startCamera();
  if (game.needsCam && !ok) { game = null; return; }
  if (ok) msg(''); last = null; time = 0; cd = 3; phase = 'count';
  $('#start').disabled = true; $('#stop').disabled = false;
}

function finish() {
  if (phase !== 'run') return;
  const r = game.result();
  db.sessions.push({ id: uid(), pid: db.cur, game: sel, ts: Date.now(), dur: Math.round(time), score: r.score, reps: r.reps, quality: Math.round(r.quality * 100), extra: r.extra });
  save(); last = r; phase = 'done';
  $('#start').disabled = false; $('#stop').disabled = true;
  renderDash();
}

function frame(t) {
  const dt = Math.min(.05, (t - prev) / 1000); prev = t;
  if (camOn && landmarker && video.readyState >= 2 && video.currentTime !== lastVT) {
    lastVT = video.currentTime;
    try {
      const p = landmarker.detectForVideo(video, t).landmarks[0];
      lm = p ? p.map(q => ({ x: 1 - q.x, y: q.y, v: q.visibility ?? 1 })) : null;
    } catch {}
  }
  if (phase === 'count') { cd -= dt; if (cd <= 0) phase = 'run'; }
  else if (phase === 'run') { time += dt; game.update(lm, dt); if (game.over() || time >= game.dur) finish(); }
  render();
  requestAnimationFrame(frame);
}

function render() {
  const c = ctx;
  if (!game || phase === 'idle') {
    bg(c);
    if (logo.complete) c.drawImage(logo, W / 2 - 110, 90, 220, 220);
    text(c, 'RehabQuest', W / 2, 370, 54, '#fff', 'center'); text(c, 'Pick a game and press Start', W / 2, 415, 26, '#9bb4d3', 'center', 500);
    return;
  }
  game.draw(c);
  if (!game.big) drawCam(c, W - 220, 70, 200, 150);
  c.fillStyle = 'rgba(6,24,47,.7)'; c.fillRect(0, 0, W, 56);
  text(c, game.title, 24, 37, 26, GOLD);
  text(c, game.hud(), W / 2, 37, 24, '#fff', 'center', 600);
  const left = Math.max(0, Math.ceil(game.dur - time));
  text(c, phase === 'run' ? `${left}s` : '', W - 24, 37, 26, '#fff', 'right');
  if (phase === 'count') {
    c.fillStyle = 'rgba(6,24,47,.6)'; c.fillRect(0, 56, W, H);
    text(c, `${Math.ceil(cd)}`, W / 2, H / 2 + 40, 160, GOLD, 'center');
    if (game.needsCam) text(c, 'Step back until your whole body is visible', W / 2, H / 2 + 100, 26, '#fff', 'center', 500);
  }
  if (phase === 'done' && last) {
    c.fillStyle = 'rgba(6,24,47,.88)'; c.fillRect(0, 56, W, H);
    const p = db.patients.find(x => x.id === db.cur);
    text(c, 'Session saved', W / 2, 170, 44, '#fff', 'center');
    text(c, p ? p.name : '', W / 2, 205, 24, '#9bb4d3', 'center', 500);
    text(c, `${last.score}`, W / 2 - 220, 330, 96, GOLD, 'center'); text(c, 'score', W / 2 - 220, 365, 22, '#9bb4d3', 'center', 600);
    text(c, `${last.reps}`, W / 2, 330, 96, '#fff', 'center'); text(c, 'movements', W / 2, 365, 22, '#9bb4d3', 'center', 600);
    text(c, `${Math.round(last.quality * 100)}%`, W / 2 + 220, 330, 96, BLUE, 'center'); text(c, 'quality', W / 2 + 220, 365, 22, '#9bb4d3', 'center', 600);
    text(c, last.extra, W / 2, 430, 26, '#fff', 'center', 500);
  }
}

/* ---------- UI: patients, games, dashboard ---------- */
function renderPatients() {
  $('#patient').innerHTML = db.patients.map(p => `<option value="${p.id}" ${p.id === db.cur ? 'selected' : ''}>${esc(p.name)}</option>`).join('') || '<option value="">No patients yet</option>';
}
function renderGames() {
  $('#games').innerHTML = Object.entries(META).map(([k, m]) => `<button class="game" data-g="${k}" aria-pressed="${k === sel}"><b>${m.title}</b><span>${m.blurb}</span></button>`).join('');
}
const fmt = ts => new Date(ts).toLocaleDateString(undefined, { day: '2-digit', month: '2-digit' }) + ' ' + new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

function renderDash() {
  renderProfile();
  const box = $('#dash'), p = db.patients.find(x => x.id === db.cur);
  if (!p) { box.innerHTML = '<p class="empty">Add a patient to start tracking progress.</p>'; return; }
  const ss = db.sessions.filter(s => s.pid === p.id).sort((a, b) => b.ts - a.ts);
  if (!ss.length) { box.innerHTML = `<p class="empty">No sessions for ${esc(p.name)} yet. Play a game to see progress here.</p>${actions()}`; return; }
  const reps = ss.reduce((a, s) => a + s.reps, 0), avgQ = Math.round(ss.reduce((a, s) => a + s.quality, 0) / ss.length);
  const recent = ss.slice(0, 12).reverse(), mx = Math.max(...recent.map(s => s.score), 1);
  box.innerHTML = `
    <div class="stats">
      <div class="stat"><b>${ss.length}</b><span>sessions</span></div>
      <div class="stat"><b>${reps}</b><span>movements</span></div>
      <div class="stat"><b>${avgQ}%</b><span>avg. quality</span></div>
    </div>
    <div class="bars" role="img" aria-label="Score of the last sessions">${recent.map(s => `<i style="height:${Math.round(s.score / mx * 100)}%" title="${META[s.game].title}: ${s.score}"></i>`).join('')}</div>
    <table><tr><th>When</th><th>Game</th><th>Score</th><th>Quality</th></tr>
      ${ss.slice(0, 6).map(s => `<tr><td>${fmt(s.ts)}</td><td>${META[s.game].title}</td><td>${s.score}</td><td>${s.quality}%</td></tr>`).join('')}
    </table>${actions()}`;
}
const actions = () => `<div class="row"><button class="ghost" data-a="csv">Export CSV</button><button class="ghost" data-a="json">Export all data</button><button class="ghost" data-a="del">Delete patient</button></div>`;

function download(name, mime, data) { return saveFile(name, new Blob([data], { type: mime })); }

$('#patient').addEventListener('change', e => { db.cur = e.target.value || null; save(); renderDash(); });
$('#addP').addEventListener('click', () => {
  const name = $('#newName').value.trim(); if (!name) return;
  const p = { id: uid(), name, created: Date.now() }; db.patients.push(p); db.cur = p.id; save();
  $('#newName').value = ''; renderPatients(); renderDash(); msg('');
});
$('#newName').addEventListener('keydown', e => { if (e.key === 'Enter') $('#addP').click(); });
$('#games').addEventListener('click', e => {
  const b = e.target.closest('[data-g]'); if (!b || phase === 'run' || phase === 'count') return;
  sel = b.dataset.g; renderGames(); phase = 'idle'; game = null;
});
$('#start').addEventListener('click', begin);
$('#stop').addEventListener('click', () => { if (phase === 'run') finish(); else { phase = 'idle'; game = null; $('#start').disabled = false; $('#stop').disabled = true; } });
$('#dash').addEventListener('click', e => {
  const a = e.target.dataset.a; if (!a) return;
  const p = db.patients.find(x => x.id === db.cur); if (!p) return;
  if (a === 'csv') {
    const rows = [['patient', 'date', 'game', 'seconds', 'score', 'movements', 'quality_percent', 'details']];
    db.sessions.filter(s => s.pid === p.id).forEach(s => rows.push([p.name, new Date(s.ts).toISOString(), META[s.game].title, s.dur, s.score, s.reps, s.quality, s.extra]));
    download(`rehabquest-${p.name.replace(/\W+/g, '_')}.csv`, 'text/csv', rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n'));
  }
  if (a === 'json') download('rehabquest-data.json', 'application/json', JSON.stringify(db, null, 2));
  if (a === 'del' && confirm(`Delete ${p.name} and all their sessions?`)) {
    db.sessions = db.sessions.filter(s => s.pid !== p.id); db.patients = db.patients.filter(x => x.id !== p.id);
    db.cur = db.patients[0]?.id ?? null; save(); renderPatients(); renderDash();
  }
});
window.addEventListener('keydown', e => { if (phase === 'run' && game?.key && !/INPUT|SELECT/.test(e.target.tagName)) { game.key(e.key); if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); } });
cv.addEventListener('pointerdown', e => { if (phase === 'run' && game?.tap) game.tap((e.clientX - cv.getBoundingClientRect().left) / cv.clientWidth); });

/* ---------- profile, calories, reports, Ollama ---------- */
const curP = () => db.patients.find(x => x.id === db.cur);
$('#pfAct').innerHTML = ACTIVITY.map(a => `<option value="${a.id}">${a.label}</option>`).join('');
$('#pfGoal').innerHTML = GOALS.map(g => `<option value="${g.id}">${g.label}</option>`).join('');
const PF = { age: '#pfAge', sex: '#pfSex', height: '#pfH', weight: '#pfW', activity: '#pfAct', goal: '#pfGoal' };

function renderProfile() {
  const p = curP(), pr = p?.profile || {};
  for (const [k, sel] of Object.entries(PF)) { const el = $(sel); el.disabled = !p; if (document.activeElement !== el) el.value = pr[k] ?? (k === 'activity' ? 'light' : k === 'goal' ? 'keep' : ''); }
  const out = $('#calout');
  if (!p) { out.innerHTML = '<p class="empty">Add a patient first.</p>'; return; }
  if (!profileOk(pr)) { out.innerHTML = '<p class="empty">Fill in age, sex, height and weight to see the calorie calculation.</p>'; return; }
  const e = energy(pr), b = burned(db.sessions.filter(s => s.pid === p.id), pr);
  out.innerHTML = `<div class="stats">
      <div class="stat"><b>${e.bmr}</b><span>kcal basal (BMR)</span></div>
      <div class="stat"><b>${e.tdee}</b><span>kcal / day needed</span></div>
      <div class="stat"><b>${e.target}</b><span>kcal / day goal</span></div></div>
    <p class="hint">BMI ${e.bmi.toFixed(1)} (${bmiClass(e.bmi)}). Training burn: <b>${b.week} kcal</b> in the last 7 days, ${b.total} kcal in total.
    Estimates (Mifflin-St Jeor, MET values), not medical or nutrition advice.</p>`;
}
$('#profilePanel').addEventListener('change', () => {
  const p = curP(); if (!p) return;
  const v = {}; for (const [k, sel] of Object.entries(PF)) v[k] = ['sex', 'activity', 'goal'].includes(k) ? $(sel).value : parseFloat($(sel).value) || 0;
  p.profile = v; save(); renderProfile();
});

const oc = cfg();
$('#olUrl').value = oc.url; $('#olModel').value = oc.model; $('#olOn').checked = oc.enabled;
const saveOl = () => setCfg({ url: $('#olUrl').value.trim(), model: $('#olModel').value.trim(), enabled: $('#olOn').checked });
['#olUrl', '#olModel', '#olOn'].forEach(s => $(s).addEventListener('change', saveOl));
const rmsg = t => { $('#repMsg').textContent = t; };
$('#olTest').addEventListener('click', async () => {
  saveOl(); rmsg('Connecting …');
  try {
    const names = await listModels();
    $('#olModels').innerHTML = names.map(n => `<option value="${esc(n)}">`).join('');
    rmsg(names.length ? `Connected. Installed models: ${names.join(', ')}` : 'Connected, but no models installed. Run: ollama pull llama3.1:8b');
  } catch (e) { rmsg(`No connection (${e.message}). Is Ollama running? See README for network settings.`); }
});
async function report(kind) {
  const p = curP(); if (!p) return rmsg('Add a patient first.');
  const ss = db.sessions.filter(s => s.pid === p.id); if (!ss.length) return rmsg('No sessions yet. Play a game first.');
  saveOl(); const btns = [$('#repP'), $('#repM')]; btns.forEach(b => { b.disabled = true; });
  rmsg('Creating report …');
  try {
    const r = await buildReport(kind, p, ss, { logoUrl: BASE + 'logo.png', onStatus: rmsg });
    await saveFile(r.name, r.blob); rmsg(`Saved ${r.name}. ${r.note}`);
  } catch (e) { rmsg(`Report failed: ${e.message}`); } finally { btns.forEach(b => { b.disabled = false; }); }
}
$('#repP').addEventListener('click', () => report('progress'));
$('#repM').addEventListener('click', () => report('medical'));

renderPatients(); renderGames(); renderDash();
requestAnimationFrame(frame);
