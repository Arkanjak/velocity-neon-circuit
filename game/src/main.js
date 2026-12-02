// Velocity Neon Circuit - a complete offline top-down racing game.
// Closed circuit, player + 5 AI rivals, 3 laps, live position, speedometer and results.
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 1280;
const H = 720;
const TOTAL_LAPS = 3;
const ROAD_HALF = 46;

// Closed circuit control points (screen/world coordinates, whole track visible).
const CONTROL = [
  [250, 540], [190, 400], [230, 250], [380, 150], [580, 120], [760, 170],
  [900, 120], [1060, 170], [1110, 300], [1020, 410], [1060, 540], [920, 620],
  [720, 580], [560, 640], [400, 610],
];

// Sample the closed Catmull-Rom spline into a polyline with cumulative lengths.
function sampleTrack() {
  const pts = [];
  const n = CONTROL.length;
  const per = 28;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i + n - 1) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < per; j++) {
      const t = j / per;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      pts.push([x, y]);
    }
  }
  const cum = [0];
  for (let i = 1; i <= pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i % pts.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return { pts, cum, length: cum[pts.length] };
}
const track = sampleTrack();

// Position + heading at arc distance s (wraps), with lateral offset.
function atDistance(s, lateral = 0) {
  const L = track.length;
  let d = ((s % L) + L) % L;
  let lo = 0;
  let hi = track.pts.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.cum[mid + 1] < d) lo = mid + 1; else hi = mid;
  }
  const i = lo % track.pts.length;
  const a = track.pts[i];
  const b = track.pts[(i + 1) % track.pts.length];
  const segLen = Math.max(0.0001, track.cum[i + 1] - track.cum[i]);
  const f = (d - track.cum[i]) / segLen;
  const x = a[0] + (b[0] - a[0]) * f;
  const y = a[1] + (b[1] - a[1]) * f;
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  return { x: x + nx * lateral, y: y + ny * lateral, angle, index: i };
}

// Nearest arc distance for a free position (used for player lap tracking + off-track check).
function nearestDistance(x, y) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < track.pts.length; i += 2) {
    const p = track.pts[i];
    const d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
    if (d < bestD) { bestD = d; best = i; }
  }
  return { s: track.cum[best], dist: Math.sqrt(bestD) };
}

const CAR_COLORS = ['#ffd23f', '#ff5d5d', '#4fc3f7', '#ba68c8', '#81c784', '#ffb74d'];
const NAMES = ['YOU', 'RIVAL 1', 'RIVAL 2', 'RIVAL 3', 'RIVAL 4', 'RIVAL 5'];

function makeRacers() {
  const racers = [];
  for (let i = 0; i < 6; i++) {
    const row = Math.floor(i / 2);
    const col = i % 2;
    const startS = -30 - row * 42;
    const lateral = col === 0 ? -20 : 20;
    const pose = atDistance(startS, lateral);
    racers.push({
      id: i, name: NAMES[i], color: CAR_COLORS[i], isPlayer: i === 0,
      x: pose.x, y: pose.y, angle: pose.angle, speed: 0,
      s: startS, lateral, total: startS, lap: 1, finished: false, finishTime: 0,
      aiSpeed: 300 + i * 14, wobble: i * 1.7,
    });
  }
  return racers;
}

const params = new URLSearchParams(location.search);
const shot = params.get('shot');

const state = {
  racers: makeRacers(),
  phase: 'countdown', // countdown | racing | finished
  countdown: 3.2,
  time: 0,
  banner: '',
  results: null,
};

function player() { return state.racers[0]; }

function poseShot() {
  const p = player();
  if (shot === 'start') {
    state.phase = 'countdown';
    state.countdown = 3;
    state.time = 0;
    return;
  }
  if (shot === 'play') {
    state.phase = 'racing';
    state.time = 74.6;
    const offsets = [0, 180, -140, 320, -300, 60];
    state.racers.forEach((r, i) => {
      r.total = track.length * 1 + track.length * 0.38 + offsets[i];
      r.s = r.total;
      const pose = atDistance(r.s, r.lateral);
      r.x = pose.x; r.y = pose.y; r.angle = pose.angle;
      r.speed = r.isPlayer ? 390 : 320 + i * 10;
      r.lap = 2;
    });
    p.speed = 390;
    return;
  }
  if (shot === 'finish') {
    state.phase = 'racing';
    state.time = 171.2;
    const offsets = [0, -260, -420, 140, -560, -90];
    state.racers.forEach((r, i) => {
      r.total = track.length * TOTAL_LAPS + offsets[i];
      r.s = r.total;
      const pose = atDistance(r.s, r.lateral);
      r.x = pose.x; r.y = pose.y; r.angle = pose.angle;
      r.speed = r.isPlayer ? 360 : 310 + i * 8;
      r.lap = TOTAL_LAPS;
    });
    state.banner = 'FINISH';
    return;
  }
  if (shot === 'end') {
    state.phase = 'finished';
    state.time = 182.4;
    const order = [0, 2, 1, 4, 3, 5];
    const times = [171.2, 174.8, 177.1, 181.6, 185.9, 190.3];
    state.results = order.map((id, k) => ({ id, name: NAMES[id], time: times[k] }));
    state.racers.forEach((r, i) => {
      r.total = track.length * TOTAL_LAPS - i * 90;
      r.s = r.total;
      const pose = atDistance(r.s, r.lateral);
      r.x = pose.x; r.y = pose.y; r.angle = pose.angle;
      r.speed = 0;
      r.lap = TOTAL_LAPS;
      r.finished = true;
    });
    state.banner = 'FINISH';
  }
}

const keys = {};
addEventListener('keydown', (e) => {
  keys[e.key.toLowerCase()] = true;
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase())) e.preventDefault();
  if (e.key.toLowerCase() === 'r') resetRace();
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

function resetRace() {
  state.racers = makeRacers();
  state.phase = 'countdown';
  state.countdown = 3.2;
  state.time = 0;
  state.banner = '';
  state.results = null;
  if (shot) poseShot();
}

function fmtTime(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function currentPosition() {
  const sorted = [...state.racers].sort((a, b) => b.total - a.total);
  return sorted.findIndex((r) => r.isPlayer) + 1;
}

function update(dt) {
  if (shot) return; // posed scenes stay deterministic for screenshots
  if (state.phase === 'countdown') {
    state.countdown -= dt;
    if (state.countdown <= 0) state.phase = 'racing';
    return;
  }
  if (state.phase !== 'racing') return;
  state.time += dt;
  const p = player();
  const up = keys['arrowup'] || keys['w'];
  const down = keys['arrowdown'] || keys['s'];
  const left = keys['arrowleft'] || keys['a'];
  const right = keys['arrowright'] || keys['d'];
  const near = nearestDistance(p.x, p.y);
  const offTrack = near.dist > ROAD_HALF;
  const maxSpeed = offTrack ? 150 : 430;
  if (up) p.speed += 260 * dt;
  if (down) p.speed -= 340 * dt;
  p.speed -= p.speed * (offTrack ? 1.1 : 0.35) * dt;
  p.speed = Math.max(-90, Math.min(maxSpeed, p.speed));
  const steer = 2.4 * Math.min(1, Math.abs(p.speed) / 160) * Math.sign(p.speed || 1);
  if (left) p.angle -= steer * dt;
  if (right) p.angle += steer * dt;
  p.x += Math.cos(p.angle) * p.speed * dt;
  p.y += Math.sin(p.angle) * p.speed * dt;
  p.x = Math.max(24, Math.min(W - 24, p.x));
  p.y = Math.max(24, Math.min(H - 24, p.y));
  // Unwrapped progress for laps/position.
  const now = nearestDistance(p.x, p.y);
  let delta = now.s - (p.lastS ?? now.s);
  if (delta < -track.length / 2) delta += track.length;
  if (delta > track.length / 2) delta -= track.length;
  p.lastS = now.s;
  p.total += delta;
  p.lap = Math.max(1, Math.min(TOTAL_LAPS, Math.floor(p.total / track.length) + 1));

  for (const r of state.racers) {
    if (r.isPlayer) continue;
    const target = r.aiSpeed + Math.sin(state.time * 0.7 + r.wobble) * 22;
    r.speed += Math.max(-120 * dt, Math.min(120 * dt, (target - r.speed) * dt));
    r.total += r.speed * dt;
    r.s = r.total;
    const lat = r.lateral + Math.sin(state.time * 0.5 + r.wobble) * 8;
    const pose = atDistance(r.s, lat);
    r.x = pose.x; r.y = pose.y; r.angle = pose.angle;
    r.lap = Math.max(1, Math.min(TOTAL_LAPS, Math.floor(r.total / track.length) + 1));
    if (!r.finished && r.total >= track.length * TOTAL_LAPS) {
      r.finished = true;
      r.finishTime = state.time;
    }
  }
  if (!p.finished && p.total >= track.length * TOTAL_LAPS) {
    p.finished = true;
    p.finishTime = state.time;
    state.phase = 'finished';
    state.banner = 'FINISH';
    const sorted = [...state.racers].sort((a, b) => {
      const ta = a.finished ? a.finishTime : state.time + (track.length * TOTAL_LAPS - a.total) / 320;
      const tb = b.finished ? b.finishTime : state.time + (track.length * TOTAL_LAPS - b.total) / 320;
      return ta - tb;
    });
    state.results = sorted.map((r) => ({
      id: r.id, name: r.name,
      time: r.finished ? r.finishTime : state.time + (track.length * TOTAL_LAPS - r.total) / 320,
    }));
  }
}

function drawTrack() {
  ctx.fillStyle = '#0d3b26';
  ctx.fillRect(0, 0, W, H);
  // subtle infield panels
  ctx.fillStyle = '#0f4630';
  ctx.fillRect(330, 250, 620, 280);
  const path = () => {
    ctx.beginPath();
    track.pts.forEach((p, i) => { if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); });
    ctx.closePath();
  };
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  path(); ctx.strokeStyle = '#e8f2ff'; ctx.lineWidth = ROAD_HALF * 2 + 12; ctx.stroke();
  path(); ctx.strokeStyle = '#d23b3b'; ctx.lineWidth = ROAD_HALF * 2 + 6; ctx.stroke();
  path(); ctx.strokeStyle = '#2b3242'; ctx.lineWidth = ROAD_HALF * 2; ctx.stroke();
  // center dashes
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([18, 22]);
  path(); ctx.stroke();
  ctx.setLineDash([]);
  // start / finish line
  const f = atDistance(0, 0);
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.rotate(f.angle);
  const sq = 11;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 2; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#111111';
      ctx.fillRect(-sq + c * sq, -ROAD_HALF + r * sq, sq, sq);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px Arial';
  ctx.fillText('START / FINISH', f.x - 70, f.y + 74);
}

function drawCar(r) {
  ctx.save();
  ctx.translate(r.x, r.y);
  ctx.rotate(r.angle);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(-16, -7, 36, 16);
  ctx.fillStyle = r.color;
  ctx.beginPath();
  ctx.roundRect(-18, -9, 36, 18, 5);
  ctx.fill();
  ctx.fillStyle = '#16202e';
  ctx.fillRect(-6, -6, 12, 12);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(12, -7, 4, 4);
  ctx.fillRect(12, 3, 4, 4);
  ctx.restore();
  if (r.isPlayer) {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('YOU', r.x, r.y - 20);
    ctx.textAlign = 'left';
  }
}

function panel(x, y, w, h) {
  ctx.fillStyle = 'rgba(5,10,24,0.82)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,180,255,0.7)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawHud() {
  const p = player();
  const kmh = Math.round(Math.abs(p.speed) * 0.55);
  panel(18, 16, 300, 118);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px Arial';
  ctx.fillText(`LAP ${p.lap}/${TOTAL_LAPS}`, 36, 56);
  ctx.font = 'bold 24px Arial';
  ctx.fillText(`POS ${currentPosition()}/6`, 36, 90);
  ctx.font = '20px Arial';
  ctx.fillText(`TIME ${fmtTime(state.time)}`, 170, 90);
  ctx.font = '15px Arial';
  ctx.fillStyle = '#9fb6dd';
  ctx.fillText('VELOCITY NEON CIRCUIT', 36, 116);

  panel(1010, 16, 252, 118);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 54px Arial';
  ctx.textAlign = 'right';
  ctx.fillText(String(kmh), 1190, 76);
  ctx.font = 'bold 20px Arial';
  ctx.fillText('km/h', 1246, 76);
  ctx.textAlign = 'left';
  ctx.font = '15px Arial';
  ctx.fillStyle = '#9fb6dd';
  ctx.fillText('SPEED', 1030, 108);
  // speed bar
  ctx.fillStyle = '#22304d';
  ctx.fillRect(1030, 86, 210, 10);
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(1030, 86, Math.min(210, (kmh / 240) * 210), 10);

  panel(18, 600, 330, 102);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px Arial';
  ctx.fillText('STANDINGS', 36, 626);
  ctx.font = '16px Arial';
  const sorted = [...state.racers].sort((a, b) => b.total - a.total);
  sorted.slice(0, 3).forEach((r, i) => {
    ctx.fillStyle = r.isPlayer ? '#ffd23f' : '#dbe7ff';
    ctx.fillText(`${i + 1}. ${r.name}  LAP ${r.lap}`, 36, 650 + i * 20);
  });

  if (state.phase === 'countdown') {
    ctx.fillStyle = 'rgba(5,10,24,0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 120px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(String(Math.max(1, Math.ceil(state.countdown))), W / 2, H / 2 - 10);
    ctx.font = 'bold 30px Arial';
    ctx.fillText('GET READY - 3 LAPS', W / 2, H / 2 + 44);
    ctx.textAlign = 'left';
  }
  if (state.banner) {
    ctx.fillStyle = 'rgba(5,10,24,0.6)';
    ctx.fillRect(340, 270, 600, 110);
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 84px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(state.banner, W / 2, 352);
    ctx.textAlign = 'left';
  }
  if (state.phase === 'finished' && state.results) {
    panel(390, 150, 500, 380);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 38px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('RACE RESULTS', W / 2, 206);
    ctx.font = '22px Arial';
    state.results.forEach((r, i) => {
      ctx.fillStyle = r.id === 0 ? '#ffd23f' : '#dbe7ff';
      ctx.fillText(`${i + 1}.  ${r.name}   ${fmtTime(r.time)}`, W / 2, 256 + i * 38);
    });
    ctx.font = '17px Arial';
    ctx.fillStyle = '#9fb6dd';
    ctx.fillText('Press R to race again', W / 2, 500);
    ctx.textAlign = 'left';
  }
}

function draw() {
  drawTrack();
  const sorted = [...state.racers].sort((a, b) => a.y - b.y);
  sorted.forEach(drawCar);
  drawHud();
}

if (shot) poseShot();
draw();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
