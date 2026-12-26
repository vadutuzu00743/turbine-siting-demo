/* Turbine siting engine. Runs in the page and in Node. Site, terrain and turbine are invented.
   Units: metres. x = east, y = north. */
(function (root) {
"use strict";
const W = 3600, H = 2400, C = 5, NX = W / C + 1, NY = H / C + 1;
const RULES = { rotor: 150, tip: 190, homes: 600, mainRoad: 210, power: 210, farmRoad: 80, along: 750, across: 450, roadM3: 5 };

/* repeatable random numbers */
function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/* ---- the site ---- */
const mainRoad = [[0, 240], [1200, 285], [2400, 330], [3600, 420]];
const farmRoads = [[[1750, 306], [1750, 1321]], [[0, 1350], [3600, 1290]]];
const powerLine = [[2250, 2400], [3600, 1560]];
const homes = [];
{ const r = rng(4); for (let i = 0; i < 26; i++) homes.push([50 + (i % 7) * 52 + r() * 18, 330 + Math.floor(i / 7) * 62 + r() * 18]); }

const BLOCKS = [
  { q: [[0, 1356], [1744, 1327], [1744, 2400], [0, 2400]], w: [30, 66] },
  { q: [[1756, 1327], [1756, 2400], [3600, 2400], [3600, 1296]], w: [32, 70] },
  { q: [[0, 250], [0, 1344], [1744, 1315], [1744, 312]], w: [30, 64] },
  { q: [[1756, 312], [3600, 430], [3600, 1284], [1756, 1315]], w: [32, 68] }
];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const parcels = [];
{
  const r = rng(21);
  BLOCKS.forEach(b => {
    const [p0, p1, p2, p3] = b.q, L = dist(p0, p1); let s = 0, ours = r() < .5, left = 1 + Math.floor(r() * 3);
    while (s < L - 1) {
      let e = s + b.w[0] + r() * (b.w[1] - b.w[0]); if (L - e < b.w[0]) e = L;
      const f0 = s / L, f1 = e / L;
      parcels.push({ id: parcels.length + 1, ours, p: [lerp(p0, p1, f0), lerp(p0, p1, f1), lerp(p3, p2, f1), lerp(p3, p2, f0)] });
      if (--left <= 0) { ours = !ours; left = ours ? 1 + Math.floor(r() * 2.3) : 2 + Math.floor(r() * 3); }
      s = e;
    }
  });
}
const inside = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
/* parcel number under every 5 m cell; 0 = road or outside */
const pid = new Uint16Array(NX * NY);
parcels.forEach(p => {
  const xs = p.p.map(q => q[0]), ys = p.p.map(q => q[1]);
  for (let j = Math.max(0, Math.floor(Math.min(...ys) / C)); j <= Math.min(NY - 1, Math.ceil(Math.max(...ys) / C)); j++)
    for (let i = Math.max(0, Math.floor(Math.min(...xs) / C)); i <= Math.min(NX - 1, Math.ceil(Math.max(...xs) / C)); i++)
      if (inside(p.p, i * C, j * C)) pid[j * NX + i] = p.id;
});
const ours = new Uint8Array(parcels.length + 1); parcels.forEach(p => { ours[p.id] = p.ours ? 1 : 0; });

/* ---- terrain: the real ground, a coarse satellite model, and the corrected model ---- */
const hills = [[620, 1950, 34, 420], [1500, 1650, 26, 330], [2300, 2000, 38, 460], [3150, 1150, 32, 400], [2450, 820, 24, 330], [1150, 850, 27, 380], [3350, 2150, 20, 300], [250, 1250, -16, 300], [1950, 1330, -20, 320], [2850, 1650, -14, 260]];
function ground(x, y) {
  let z = 150 + .008 * y + .004 * x;
  for (const [a, b, h, s] of hills) z += h * Math.exp(-((x - a) ** 2 + (y - b) ** 2) / (2 * s * s));
  return z + 4.2 * Math.sin(x / 95 + y / 160) + 3.2 * Math.sin(y / 78 - x / 210) + .8 * Math.sin(x / 41) * Math.cos(y / 47);
}
const terrain = (() => {
  const r = rng(99), G = 30, gx = W / G + 1, gy = H / G + 1, sat = new Float32Array(gx * gy);
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) sat[j * gx + i] = ground(i * G, j * G) - 4.1 + 1.3 * Math.sin(i / 17) * Math.cos(j / 13) + gauss(r) * .7;
  const satAt = (x, y) => { const u = Math.min(gx - 1.001, Math.max(0, x / G)), v = Math.min(gy - 1.001, Math.max(0, y / G)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * gx + i; return (sat[k] * (1 - a) + sat[k + 1] * a) * (1 - b) + (sat[k + gx] * (1 - a) + sat[k + gx + 1] * a) * b; };
  /* survey points exist only on the client's own parcels; one in five is hidden to test the result */
  const pts = [];
  parcels.filter(p => p.ours).forEach(p => { for (let k = 0; k < 40; k++) { const t = r(), s = .1 + .8 * r(), q = lerp(lerp(p.p[0], p.p[1], s), lerp(p.p[3], p.p[2], s), t); pts.push({ x: q[0], y: q[1], z: ground(q[0], q[1]) + gauss(r) * .04, test: r() < .2 }); } });
  const B = 150, bins = new Map(), key = (i, j) => i * 1000 + j; let mean = 0, n = 0;
  pts.forEach(p => { p.d = p.z - satAt(p.x, p.y); if (p.test) return; mean += p.d; n++; const k = key(p.x / B | 0, p.y / B | 0); (bins.get(k) || bins.set(k, []).get(k)).push(p); });
  mean /= n;
  const corr = (x, y) => { let sw = .02, s = .02 * mean; const bi = x / B | 0, bj = y / B | 0; for (let i = bi - 1; i <= bi + 1; i++) for (let j = bj - 1; j <= bj + 1; j++) { const b = bins.get(key(i, j)); if (b) for (const p of b) { const d2 = (p.x - x) ** 2 + (p.y - y) ** 2, w = Math.exp(-d2 / 1800) + .02 * Math.exp(-d2 / 12000); sw += w; s += w * p.d; } } return s / sw; };
  const z = new Float32Array(NX * NY);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) z[j * NX + i] = satAt(i * C, j * C) + corr(i * C, j * C);
  const med = a => { a = a.map(Math.abs).sort((p, q) => p - q); return a[a.length >> 1]; }, test = pts.filter(p => p.test);
  const at = (x, y) => { const u = Math.min(NX - 1.001, Math.max(0, x / C)), v = Math.min(NY - 1.001, Math.max(0, y / C)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * NX + i; return (z[k] * (1 - a) + z[k + 1] * a) * (1 - b) + (z[k + NX] * (1 - a) + z[k + NX + 1] * a) * b; };
  return { z, at, pts, before: med(test.map(p => p.d)), after: med(test.map(p => p.z - at(p.x, p.y))), used: n, hidden: test.length };
})();

/* ---- distances ---- */
function segD(x, y, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); }
const lineD = (P, x, y) => { let m = 1e9; for (let i = 1; i < P.length; i++) m = Math.min(m, segD(x, y, P[i - 1], P[i])); return m; };
const DIST = [
  { k: "homes", t: "homes", need: RULES.homes, d: (x, y) => { let m = 1e9; for (const h of homes) m = Math.min(m, Math.hypot(x - h[0], y - h[1])); return m; } },
  { k: "mainRoad", t: "the main road", need: RULES.mainRoad, d: (x, y) => lineD(mainRoad, x, y) },
  { k: "power", t: "the power line", need: RULES.power, d: (x, y) => lineD(powerLine, x, y) },
  { k: "farmRoad", t: "a farm road", need: RULES.farmRoad, d: (x, y) => Math.min(lineD(farmRoads[0], x, y), lineD(farmRoads[1], x, y)) }
];

/* ---- the assembly: what has to be levelled around one turbine ---- */
const SHAPES = [
  { n: "foundation", c: [0, 0, 12], perm: true },
  { n: "crane pad", r: [8, 48, -18, 18], perm: true },
  { n: "blade laydown", r: [-35, 45, 22, 38], perm: false },
  { n: "crane boom strip", r: [48, 108, -6, 6], perm: false }
];
const S = 5, PTS = [];
SHAPES.forEach(s => { const [x0, x1, y0, y1] = s.c ? [-12, 12, -12, 12] : s.r; for (let x = x0 + S / 2; x < x1; x += S) for (let y = y0 + S / 2; y < y1; y += S) { if (s.c && Math.hypot(x, y) > 12) continue; if (!s.c && s.perm && Math.hypot(x, y) <= 12) continue; PTS.push([x, y, s.perm ? 1 : 0]); } });
PTS.sort((a, b) => b[2] - a[2] || Math.hypot(b[0], b[1]) - Math.hypot(a[0], a[1]));
const NP = PTS.length, NPERM = PTS.filter(p => p[2]).length, STEP = 15, NR = 360 / STEP;
const OFF = []; /* offsets for every rotation and mirror */
for (let m = 0; m < 2; m++) for (let k = 0; k < NR; k++) { const a = k * STEP * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), o = new Float32Array(NP * 2); PTS.forEach((p, i) => { const y = m ? -p[1] : p[1]; o[2 * i] = p[0] * c - y * s; o[2 * i + 1] = p[0] * s + y * c; }); OFF.push(o); }
const zs = new Float32Array(NP), near = [0, 0, 0, 0, 0, 0, 0, 0];
/* one placement: earth in m³ (cut + fill at the balanced level) and the neighbours it touches; null = not allowed */
function measure(x, y, o, full) {
  let sum = 0, nn = 0;
  for (let i = 0; i < NP; i++) {
    const gx = Math.round((x + o[2 * i]) / C), gy = Math.round((y + o[2 * i + 1]) / C);
    if (gx < 0 || gy < 0 || gx >= NX || gy >= NY) return null;
    const k = gy * NX + gx, p = pid[k]; if (!p) return null;
    if (!ours[p]) { if (i < NPERM) return null; let j = 0; while (j < nn && near[j] !== p) j++; if (j === nn) { if (nn > 2) return null; near[nn++] = p; } }
    sum += zs[i] = terrain.z[k];
  }
  const h = sum / NP; let e = 0; for (let i = 0; i < NP; i++) e += Math.abs(zs[i] - h);
  return full ? { e: e * S * S, n: nn, h, ids: near.slice(0, nn) } : (measure.n = nn, e * S * S);
}

/* ---- stage 1–3: every spot on the client's land, every rotation ---- */
const GRID = 12;
function* search() {
  const cand = [], spots = [], count = { spots: 0, homes: 0, mainRoad: 0, power: 0, farmRoad: 0, shape: 0, tried: 0, valid: 0 };
  for (let y = GRID; y < H; y += GRID) {
    for (let x = GRID; x < W; x += GRID) {
      const p = pid[Math.round(y / C) * NX + Math.round(x / C)]; if (!p || !ours[p]) continue;
      count.spots++;
      const bad = DIST.find(r => r.d(x, y) < r.need); if (bad) { count[bad.k]++; spots.push([x, y, bad.k]); continue; }
      const best = [null, null, null, null]; let any = 0;
      for (let q = 0; q < OFF.length; q++) { count.tried++; const e = measure(x, y, OFF[q]); if (e === null) continue; any++; const n = measure.n; if (!best[n] || e < best[n][0]) best[n] = [e, q]; }
      if (!any) { count.shape++; spots.push([x, y, "shape"]); continue; }
      count.valid += any; spots.push([x, y, "ok"]); cand.push({ x, y, best });
    }
    if (y % (GRID * 6) === 0) yield y / H;
  }
  return { cand, spots, count };
}

/* ---- access roads: shortest network on a 20 m grid, no segment steeper than the limit ---- */
const R = 20, RX = W / R + 1, RY = H / R + 1, RN = RX * RY, rz = new Float32Array(RN), rk = new Float32Array(RN), isRoad = new Uint8Array(RN);
for (let j = 0; j < RY; j++) for (let i = 0; i < RX; i++) {
  const x = i * R, y = j * R, k = j * RX + i, p = pid[Math.min(NY - 1, y / C) * NX + Math.min(NX - 1, x / C)]; rz[k] = terrain.at(x, y); rk[k] = p && !ours[p] ? 1.6 : 1;
  if (Math.min(lineD(mainRoad, x, y), lineD(farmRoads[0], x, y), lineD(farmRoads[1], x, y)) <= R * .75) isRoad[k] = 1;
  if (homes.some(h => Math.hypot(h[0] - x, h[1] - y) < 25)) rk[k] = Infinity;
}
const NB = []; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if ((a || b) && !(Math.abs(a) !== 1 && Math.abs(b) !== 1 && !(a === 0 && Math.abs(b) === 1) && !(b === 0 && Math.abs(a) === 1))) NB.push([a, b, Math.hypot(a, b) * R]);
function dijkstra(src, grade, stop) {
  const d = new Float64Array(RN).fill(Infinity), prev = new Int32Array(RN).fill(-1), hk = [], hv = [];
  const push = (k, v) => { let i = hk.length; hk.push(k); hv.push(v); while (i) { const p = (i - 1) >> 1; if (hv[p] <= v) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; };
  const pop = () => { const k = hk[0], v = hv[0], lk = hk.pop(), lv = hv.pop(), n = hk.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hv[c + 1] < hv[c]) c++; if (hv[c] >= lv) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = lk; hv[i] = lv; } return [k, v]; };
  src.forEach(k => { d[k] = 0; push(k, 0); });
  while (hk.length) {
    const [k, v] = pop(); if (v > d[k]) continue; if (stop && stop.has(k)) return { d, prev, hit: k };
    const i = k % RX, j = (k / RX) | 0;
    for (const [a, b, l] of NB) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= RX || y >= RY) continue; const q = y * RX + x; if (Math.abs(rz[q] - rz[k]) > grade * l) continue; const c = v + l * (rk[q] + rk[k]) / 2; if (c < d[q]) { d[q] = c; prev[q] = k; push(q, c); } }
  }
  return { d, prev, hit: -1 };
}
const roadSrc = []; isRoad.forEach((v, k) => { if (v) roadSrc.push(k); });
const node = (x, y) => Math.round(y / R) * RX + Math.round(x / R), xy = k => [(k % RX) * R, ((k / RX) | 0) * R];
const fields = new Map();
const field = grade => { if (!fields.has(grade)) fields.set(grade, dijkstra(roadSrc, grade).d); return fields.get(grade); };
const plen = P => { let s = 0; for (let i = 1; i < P.length; i++) s += dist(P[i - 1], P[i]); return s; };
/* join the turbine nearest to the network first; every new road can then be shared by the next one */
function roads(T, grade) {
  const src = roadSrc.slice(), todo = new Map(); T.forEach((t, i) => { const k = node(t.x, t.y); (todo.get(k) || todo.set(k, []).get(k)).push(i); });
  const out = [], failed = [], cross = new Set();
  while (todo.size) {
    const r = dijkstra(src, grade, todo); if (r.hit < 0) { todo.forEach(v => failed.push(...v)); break; }
    const P = []; for (let k = r.hit; k >= 0; k = r.prev[k]) { P.push(xy(k)); src.push(k); const c = xy(k), p = pid[Math.min(NY - 1, c[1] / C) * NX + Math.min(NX - 1, c[0] / C)]; if (p && !ours[p]) cross.add(p); }
    out.push({ i: todo.get(r.hit)[0], p: P }); todo.delete(r.hit);
  }
  const alone = T.reduce((s, t) => { const r = dijkstra([node(t.x, t.y)], grade, new Set(roadSrc)); if (r.hit < 0) return s; const P = []; for (let k = r.hit; k >= 0; k = r.prev[k]) P.push(xy(k)); return s + plen(P); }, 0);
  return { paths: out, failed, km: out.reduce((s, p) => s + plen(p.p), 0) / 1000, aloneKm: alone / 1000, cross: [...cross] };
}

/* ---- stage 4: which spots together ---- */
function clash(a, b, wind) { const t = wind * Math.PI / 180, ux = Math.sin(t), uy = Math.cos(t), dx = a.x - b.x, dy = a.y - b.y, p = dx * ux + dy * uy, q = dx * uy - dy * ux; return (p / RULES.along) ** 2 + (q / RULES.across) ** 2 < 1; }
function pickTier(best, price) { let w = -1, c = Infinity; for (let n = 0; n < 4; n++) if (best[n]) { const v = best[n][0] + (n ? price * n : 0); if (v < c) { c = v; w = n; } } return [w, c]; }
const make = (x, y, b, n) => { const m = measure(x, y, OFF[b[1]], true); return { x, y, q: b[1], rot: (b[1] % NR) * STEP, mirror: b[1] >= NR, earth: m.e, n, level: m.h, ids: m.ids }; };
function solve(cand, o) {
  const f = field(o.grade), pinned = o.pinned || [];
  const L = []; for (const c of cand) { const d = f[node(c.x, c.y)]; if (d === Infinity) continue; const [n, v] = pickTier(c.best, o.price); L.push({ x: c.x, y: c.y, best: c.best, n, v: v + d * RULES.roadM3 }); }
  /* one spot per 36 m square is enough to choose from */
  const sq = new Map(); for (const c of L) { const k = (c.x / 36 | 0) * 1000 + (c.y / 36 | 0), b = sq.get(k); if (!b || c.v < b.v) sq.set(k, c); }
  const usable = L.length; L.length = 0; L.push(...sq.values()); L.sort((a, b) => a.v - b.v);
  const free = L.filter(c => !pinned.some(p => clash(c, p, o.wind))), want = Math.max(0, o.count - pinned.length), r = rng(7);
  let top = null; const total = s => s.reduce((a, c) => a + c.v, 0);
  const better = (a, b) => !b || a.length > b.length || a.length === b.length && total(a) < total(b) - 1e-6;
  for (let run = 0; run < 70 && want; run++) {
    const order = run ? free.map(c => [c.v * (1 + r() * (run % 5 + 1) * .25), c]).sort((a, b) => a[0] - b[0]).map(c => c[1]) : free, s = [];
    for (const c of order) { if (s.every(t => !clash(c, t, o.wind))) s.push(c); if (s.length === want) break; }
    for (let again = true, g = 0; again && g < 6; g++) { again = false; for (let i = 0; i < s.length; i++) { const c = free.find(c => c.v < s[i].v && s.every((t, j) => j === i || !clash(c, t, o.wind))); if (c) { s[i] = c; again = true; } } }
    if (better(s, top)) top = s;
  }
  const T = pinned.map(p => ({ ...p })).concat((top || []).map(c => make(c.x, c.y, c.best[c.n], c.n)));
  return { T, usable };
}
/* several layouts from few to many neighbours; each price then takes the best layout anyone found */
const costAt = (T, o) => { const f = field(o.grade); return T.reduce((s, t) => s + t.earth + Math.min(o.price, 1e6) * t.n + Math.min(f[node(t.x, t.y)], 1e5) * RULES.roadM3, 0); };
const PRICES = [0, 60, 120, 200, 300, 450, 700, 1200, 1e6];
function choose(pool, o) { let b = null, v = Infinity; const n = Math.max(...pool.map(T => T.length)); for (const T of pool) if (T.length === n) { const c = costAt(T, o); if (c < v - 1e-6) { v = c; b = T; } } return b; }
/* best placement at any point, or every reason why there is none */
function place(x, y, o) {
  const why = DIST.map(r => ({ t: r.t, d: r.d(x, y), need: r.need })).filter(r => r.d < r.need).map(r => `${Math.round(r.d)} m from ${r.t}, needs ${r.need} m`);
  const p = pid[Math.max(0, Math.min(NY - 1, Math.round(y / C))) * NX + Math.max(0, Math.min(NX - 1, Math.round(x / C)))];
  const best = [null, null, null, null];
  if (!p) why.push("on a road"); else if (!ours[p]) why.push("on a neighbour's parcel");
  else { for (let q = 0; q < OFF.length; q++) { const e = measure(x, y, OFF[q]); if (e !== null) { const n = measure.n; if (!best[n] || e < best[n][0]) best[n] = [e, q]; } } if (!best.some(Boolean)) why.push("the crane pad does not fit on the client's land"); }
  (o.others || []).forEach(t => { if (clash({ x, y }, t, o.wind)) why.push(`too close to turbine ${t.name}`); });
  if (field(o.grade)[node(x, y)] === Infinity) why.push(`no road under ${Math.round(o.grade * 100)}% can reach it`);
  if (best.some(Boolean)) { const [n] = pickTier(best, o.price); return { ...make(x, y, best[n], n), why }; }
  return { x, y, q: 0, rot: 0, mirror: false, earth: 0, n: 0, level: terrain.at(x, y), ids: [], why };
}
const total = T => ({ n: T.length, earth: T.reduce((s, t) => s + t.earth, 0), near: T.reduce((s, t) => s + t.n, 0) });
const outline = (t, s) => { const a = t.rot * Math.PI / 180, c = Math.cos(a), n = Math.sin(a), f = (x, y) => { y = t.mirror ? -y : y; return [t.x + x * c - y * n, t.y + x * n + y * c]; }; if (s.c) return Array.from({ length: 32 }, (_, i) => f(12 * Math.cos(i * Math.PI / 16), 12 * Math.sin(i * Math.PI / 16))); const [x0, x1, y0, y1] = s.r; return [f(x0, y0), f(x1, y0), f(x1, y1), f(x0, y1)]; };

/* ---- drawing file (DXF R12) ---- */
function dxf(T, net) {
  const o = ["0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1009", "0", "ENDSEC"], layers = { PARCELS_CLIENT: 40, PARCELS_NEIGHBOURS: 8, ROADS_EXISTING: 7, POWER_LINE: 1, HOMES: 30, ROADS_NEW: 5, PADS_PERMANENT: 3, PADS_TEMPORARY: 4, TURBINES: 2 };
  o.push("0", "SECTION", "2", "TABLES", "0", "TABLE", "2", "LAYER", "70", String(Object.keys(layers).length)); for (const l in layers) o.push("0", "LAYER", "2", l, "70", "0", "62", String(layers[l]), "6", "CONTINUOUS"); o.push("0", "ENDTAB", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES");
  const f = v => v.toFixed(3), pl = (l, P, closed) => { o.push("0", "POLYLINE", "8", l, "66", "1", "10", "0", "20", "0", "30", "0", "70", closed ? "1" : "0"); P.forEach(p => o.push("0", "VERTEX", "8", l, "10", f(p[0]), "20", f(p[1]), "30", "0")); o.push("0", "SEQEND", "8", l); };
  parcels.forEach(p => pl(p.ours ? "PARCELS_CLIENT" : "PARCELS_NEIGHBOURS", p.p, true)); [mainRoad, ...farmRoads].forEach(r => pl("ROADS_EXISTING", r)); pl("POWER_LINE", powerLine);
  homes.forEach(h => pl("HOMES", [[h[0] - 7, h[1] - 5], [h[0] + 7, h[1] - 5], [h[0] + 7, h[1] + 5], [h[0] - 7, h[1] + 5]], true));
  net.paths.forEach(p => pl("ROADS_NEW", p.p));
  T.forEach(t => { SHAPES.forEach(s => pl(s.perm ? "PADS_PERMANENT" : "PADS_TEMPORARY", outline(t, s), true)); o.push("0", "CIRCLE", "8", "TURBINES", "10", f(t.x), "20", f(t.y), "30", "0", "40", "2.5", "0", "TEXT", "8", "TURBINES", "10", f(t.x + 16), "20", f(t.y + 16), "30", "0", "40", "12", "1", `${t.name} level ${t.level.toFixed(2)}${t.why && t.why.length ? " BREAKS A RULE" : ""}`); });
  o.push("0", "ENDSEC", "0", "EOF"); return o.join("\r\n") + "\r\n";
}
const cheapest = best => pickTier(best, 0)[0], turn = q => ({ rot: (q % NR) * STEP, mirror: q >= NR });
const api = { cheapest, turn, W, H, C, NX, NY, RULES, SHAPES, parcels, homes, mainRoad, farmRoads, powerLine, terrain, pid, ours, search, solve, choose, costAt, PRICES, place, roads, clash, total, outline, dxf, DIST, GRID, ground };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Siting = api;
})(typeof self !== "undefined" ? self : this);
