// Зургийн метр — 3D скан хэмжих (skan.html). Нэг файлд гурван хэсэг бий:
//   I.   ТООЦОО  — файл унших, туяа тусгах, хавтгай тааруулах, өрөө таних. DOM, three.js хэрэггүй тул Node дээр тестлэгдэнэ.
//   II.  WORKER  — I-ийг дэлгэцээс тусад нь ажиллуулна: том файлд утас гацахгүй.
//   III. ДЭЛГЭЦ  — three.js, хуруу, хэмжээсийн зурвас.
// Тор = { pos: Float32Array x,y,z…, idx: Uint32Array, col?: Uint8Array r,g,b,a… }. Тооцоонд нэгж нь МЕТР, y тэнхлэг дээшээ.

// ═════════════════════════════ I. ТООЦОО ═════════════════════════════
export class ScanError extends Error { constructor(code) { super(code); this.code = code; } }        // code → дэлгэцийн мэдэгдэл (III хэсэг)
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = a => Math.hypot(a[0], a[1], a[2]), unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const random = (s = 7) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };   // давтагддаг санамсаргүй тоо

// ── 1. Файл унших ──
class Grow {                                                                                          // өөрөө томордог тоон жагсаалт
  constructor(T, n) { this.a = new T(Math.max(1024, n | 0)); this.n = 0; }
  push(x, y, z) { let a = this.a; if (this.n + 3 > a.length) { a = new a.constructor(a.length * 2); a.set(this.a); this.a = a; } a[this.n++] = x; a[this.n++] = y; a[this.n++] = z; }
  done() { return this.a.slice(0, this.n); }
}
const POW = Array.from({ length: 23 }, (_, i) => 10 ** i), pow10 = e => e < 23 ? POW[e] : 10 ** e;
class Text {                                                                                          // бичвэр доторх тоог байтаас нь шууд уншина: 100 МБ-ыг мөр мөрөөр хуваавал утасны санах ой хүрэхгүй
  constructor(b, i = 0) { this.b = b; this.i = i; }
  num() {                                                                                             // дараагийн тоо; тоо биш бол NaN
    const b = this.b; let i = this.i, c = b[i], neg = false, v = 0, e = 0; while (c === 32 || c === 9) c = b[++i]; if (c === 45) { neg = true; c = b[++i]; } else if (c === 43) c = b[++i]; const s = i;
    while (c >= 48 && c <= 57) { v = v * 10 + c - 48; c = b[++i]; } if (c === 46) { c = b[++i]; while (c >= 48 && c <= 57) { v = v * 10 + c - 48; e--; c = b[++i]; } }
    if (i === s) { this.i = i; return NaN; }
    if (c === 101 || c === 69) { c = b[++i]; let q = 1, x = 0; if (c === 45) { q = -1; c = b[++i]; } else if (c === 43) c = b[++i]; while (c >= 48 && c <= 57) { x = x * 10 + c - 48; c = b[++i]; } e += q * x; }
    this.i = i; if (e) v = e < 0 ? v / pow10(-e) : v * pow10(e); return neg ? -v : v;
  }
  word() { const b = this.b; while (this.i < b.length && b[this.i] > 32) this.i++; }                  // үгийн төгсгөл хүртэл
  gap() { const b = this.b; while (this.i < b.length && b[this.i] <= 32) this.i++; }                  // хоосон зай, шинэ мөрийг алгасна
  line() { const b = this.b, k = b.indexOf(10, this.i); this.i = k < 0 ? b.length : k + 1; }          // дараагийн мөр
}
export function parseOBJ(b, tick) {
  const s = new Text(b), V = new Grow(Float32Array, b.length / 12), F = new Grow(Uint32Array, b.length / 12), C = new Grow(Float32Array, 0), f = []; let lines = 0, top = 0;
  while (s.i < b.length) {
    s.gap(); const c = b[s.i], d = b[s.i + 1];
    if (c === 118 && d <= 32) {                                                                       // v x y z [r g b]
      s.i++; V.push(s.num(), s.num(), s.num()); const r = s.num(), g = s.num(), q = s.num(); if (q === q) { while (C.n < V.n - 3) C.push(1, 1, 1); C.push(r, g, q); top = Math.max(top, r, g, q); }
    } else if (c === 102 && d <= 32) {                                                                // f a/b/c …  (сөрөг дугаар = сүүлээс нь)
      s.i++; f.length = 0; for (;;) { const k = s.num(); if (k !== k) break; f.push(k < 0 ? V.n / 3 + k : k - 1); s.word(); } for (let j = 2; j < f.length; j++) F.push(f[0], f[j - 1], f[j]);
    }
    s.line(); if (tick && (++lines & 65535) === 0) tick(s.i / b.length);
  }
  if (!F.n && V.n) throw new ScanError('points'); return { pos: V.done(), idx: F.done(), col: C.n ? rgba(C.a, V.n / 3, top > 1 ? 1 : 255, C.n / 3) : null };
}
function rgba(C, n, k, have = n) { const c = new Uint8Array(n * 4).fill(255); for (let i = 0; i < have; i++) for (let j = 0; j < 3; j++) c[i * 4 + j] = Math.max(0, Math.min(255, C[i * 3 + j] * k)); return c; }

const SIZE = { char: 1, int8: 1, uchar: 1, uint8: 1, short: 2, int16: 2, ushort: 2, uint16: 2, int: 4, int32: 4, uint: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8 };
const GET = { char: 'getInt8', int8: 'getInt8', uchar: 'getUint8', uint8: 'getUint8', short: 'getInt16', int16: 'getInt16', ushort: 'getUint16', uint16: 'getUint16', int: 'getInt32', int32: 'getInt32', uint: 'getUint32', uint32: 'getUint32', float: 'getFloat32', float32: 'getFloat32', double: 'getFloat64', float64: 'getFloat64' };
export function parsePLY(b, tick) {
  const head = new TextDecoder('latin1').decode(b.subarray(0, 65536)), m = /end_header\r?\n/.exec(head); if (!head.startsWith('ply') || !m) throw new ScanError('broken');
  const els = []; let fmt = ''; for (const l of head.slice(0, m.index).split(/\r?\n/)) { const w = l.trim().split(/\s+/); if (w[0] === 'format') fmt = w[1]; if (w[0] === 'element') els.push({ name: w[1], n: +w[2], props: [] }); if (w[0] === 'property') els.at(-1).props.push(w[1] === 'list' ? { list: w[2], type: w[3], name: w[4] } : { type: w[1], name: w[2] }); }
  const ve = els.find(e => e.name === 'vertex'), fe = els.find(e => e.name === 'face'); if (!ve?.n) throw new ScanError('empty'); if (!fe?.n) throw new ScanError(ve.props.some(p => /^(f_dc|scale)_0$/.test(p.name)) ? 'splat' : 'points');
  const ascii = fmt === 'ascii', le = fmt !== 'binary_big_endian', dv = new DataView(b.buffer, b.byteOffset, b.byteLength), t = new Text(b, m.index + m[0].length), val = p => { if (ascii) { t.gap(); return t.num(); } const v = dv[GET[p]](t.i, le); t.i += SIZE[p]; return v; };
  const pos = new Float32Array(ve.n * 3), F = new Grow(Uint32Array, fe.n * 3), at = re => ve.props.findIndex(p => re.test(p.name)), slot = [/^x$/, /^y$/, /^z$/, /^(diffuse_)?red$|^r$/, /^(diffuse_)?green$|^g$/, /^(diffuse_)?blue$|^b$/].map(at), hasC = slot[3] >= 0, col = hasC ? new Uint8Array(ve.n * 4).fill(255) : null, k = hasC && /float|double/.test(ve.props[slot[3]].type) ? 255 : 1, row = [], f = [];
  if (slot[0] < 0 || slot[1] < 0 || slot[2] < 0) throw new ScanError('broken');
  try {
    for (const e of els) for (let i = 0; i < e.n; i++) {
      if (tick && (i & 65535) === 0) tick(t.i / b.length);
      if (e === ve) { e.props.forEach((p, j) => { if (p.list) for (let q = val(p.list); q > 0; q--) val(p.type); else row[j] = val(p.type); }); pos[i * 3] = row[slot[0]]; pos[i * 3 + 1] = row[slot[1]]; pos[i * 3 + 2] = row[slot[2]]; if (hasC) for (let j = 0; j < 3; j++) col[i * 4 + j] = row[slot[3 + j]] * k; }
      else for (const p of e.props) { if (!p.list) { val(p.type); continue; } const n = val(p.list); f.length = 0; for (let q = 0; q < n; q++) f.push(val(p.type)); if (e === fe && /^vertex_ind/.test(p.name)) for (let j = 2; j < n; j++) F.push(f[0], f[j - 1], f[j]); }
    }
  } catch { throw new ScanError('broken'); }
  return { pos, idx: F.done(), col };
}
export function parseSTL(b, tick) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), n = b.length >= 84 ? dv.getUint32(80, true) : 0; let P;
  if (n && 84 + n * 50 <= b.length + 1) { P = new Float32Array(n * 9); for (let i = 0; i < n; i++) { for (let j = 0; j < 9; j++) P[i * 9 + j] = dv.getFloat32(96 + i * 50 + j * 4, true); if (tick && (i & 262143) === 0) tick(i / n); } }
  else { const s = new Text(b), G = new Grow(Float32Array, b.length / 20); while (s.i < b.length) { s.gap(); if (b[s.i] === 118 && b[s.i + 1] === 101) { s.word(); G.push(s.num(), s.num(), s.num()); } s.line(); } P = G.done(); }                                 // «vertex x y z»
  if (P.length < 9) throw new ScanError('broken'); return weld(P);
}
// STL-д гурвалжин бүр тусдаа 3 оройтой байдаг: яг ижил оройнуудыг нийлүүлнэ
export function weld(P) {
  const n = P.length / 3, size = 1 << Math.ceil(Math.log2(n * 1.5 + 8)), H = new Int32Array(size).fill(-1), idx = new Uint32Array(n), O = new Float32Array(P.length), bits = new Uint32Array(P.buffer, P.byteOffset, P.length); let m = 0; for (let i = 0; i < P.length; i++) P[i] += 0;
  for (let i = 0; i < n; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let h = Math.imul(bits[i * 3], 73856093) ^ Math.imul(bits[i * 3 + 1], 19349663) ^ Math.imul(bits[i * 3 + 2], 83492791); h = (h ^ h >>> 15) & size - 1; for (;;) { const q = H[h]; if (q < 0) { H[h] = m; O[m * 3] = x; O[m * 3 + 1] = y; O[m * 3 + 2] = z; idx[i] = m++; break; } if (O[q * 3] === x && O[q * 3 + 1] === y && O[q * 3 + 2] === z) { idx[i] = q; break; } h = h + 1 & size - 1; } }
  return { pos: O.slice(0, m * 3), idx, col: null };
}
// Эвдэрсэн гурвалжнуудыг хаяна; юу ч үлдэхгүй бол алдаа
export function clean(m) {
  const { pos, idx } = m, n = pos.length / 3; let k = 0;
  for (let t = 0; t + 2 < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], c = idx[t + 2]; if (a >= n || b >= n || c >= n || a === b || b === c || a === c) continue; if (!isFinite(pos[a * 3] + pos[a * 3 + 1] + pos[a * 3 + 2] + pos[b * 3] + pos[b * 3 + 1] + pos[b * 3 + 2] + pos[c * 3] + pos[c * 3 + 1] + pos[c * 3 + 2])) continue; idx[k++] = a; idx[k++] = b; idx[k++] = c; }
  if (!k) throw new ScanError('empty'); if (k < idx.length) m.idx = idx.slice(0, k); for (let i = 0; i < pos.length; i++) if (!isFinite(pos[i])) pos[i] = 0; return m;
}
export const parse = (ext, b, tick) => clean(({ obj: parseOBJ, ply: parsePLY, stl: parseSTL })[ext](b, tick));
export function bounds(pos, idx) { const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; for (let t = 0; t < idx.length; t++) { const v = idx[t] * 3; for (let j = 0; j < 3; j++) { const q = pos[v + j]; if (q < lo[j]) lo[j] = q; if (q > hi[j]) hi[j] = q; } } return { lo, hi, size: sub(hi, lo) }; }

// Файлын нэгжийг хэмжээнээс нь таамаглана → 1 (м), 0,01 (см), 0,001 (мм). size = габарит (файлын нэгжээр)
export function guessUnit(size) {
  const m = Math.max(...size); if (m <= 40) return 1; const room = k => { const s = size.map(v => v * k).sort((a, b) => a - b); return s[2] <= 30 && s[2] >= 2 && s.some(v => v > 2 && v < 4.5); };          // өрөө шиг: нэг тал нь 2–4,5 м (өндөр)
  return room(.01) && m < 2000 ? .01 : .001;
}

// ── 2. Туяа хаана тусахыг хурдан олох мод (BVH) ── гурвалжнуудыг Мортоны дарааллаар эрэмбэлээд бүтэн хоёртын мод босгоно
export function buildBVH({ pos, idx }, tick) {
  const n = idx.length / 3, { lo, size } = bounds(pos, idx), k = 1023 / Math.max(...size, 1e-9), key = new Uint32Array(n), wide = v => { v = (v | v << 16) & 0x30000FF; v = (v | v << 8) & 0x300F00F; v = (v | v << 4) & 0x30C30C3; return (v | v << 2) & 0x9249249; };
  for (let t = 0; t < n; t++) { const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3, q = j => ((pos[a + j] + pos[b + j] + pos[c + j]) / 3 - lo[j]) * k; key[t] = wide(q(0)) | wide(q(1)) << 1 | wide(q(2)) << 2; }
  let order = new Uint32Array(n).map((_, i) => i), next = new Uint32Array(n); for (let s = 0; s < 30; s += 10) { const H = new Uint32Array(1025); for (let i = 0; i < n; i++) H[(key[i] >>> s & 1023) + 1]++; for (let i = 0; i < 1024; i++) H[i + 1] += H[i]; for (let i = 0; i < n; i++) { const t = order[i]; next[H[key[t] >>> s & 1023]++] = t; } [order, next] = [next, order]; }
  tick?.(.6); const leaves = 1 << Math.max(0, Math.ceil(Math.log2(n / 6))), box = new Float32Array((2 * leaves - 1) * 6);
  for (let i = 0; i < leaves; i++) { const o = (leaves - 1 + i) * 6; box[o] = box[o + 1] = box[o + 2] = 1e30; box[o + 3] = box[o + 4] = box[o + 5] = -1e30; for (let q = leafAt(i, n, leaves), e = leafAt(i + 1, n, leaves); q < e; q++) for (let j = 0; j < 3; j++) { const v = idx[order[q] * 3 + j] * 3; for (let a = 0; a < 3; a++) { const p = pos[v + a]; if (p < box[o + a]) box[o + a] = p; if (p > box[o + 3 + a]) box[o + 3 + a] = p; } } }
  for (let i = leaves - 2; i >= 0; i--) for (let a = 0; a < 3; a++) { const l = (2 * i + 1) * 6, r = l + 6; box[i * 6 + a] = Math.min(box[l + a], box[r + a]); box[i * 6 + 3 + a] = Math.max(box[l + 3 + a], box[r + 3 + a]); }
  return { pos, idx, order, box, leaves };
}
const leafAt = (i, n, leaves) => Math.floor(i * n / leaves);
// o цэгээс d чигт явсан туяаны хамгийн ойрын тусгал. cull: ар талаас нь харагдах гадаргууг алгасна (дэлгэцэнд ч тэгж зурдаг)
export function raycast(B, o, d, { cull = true, far = 1e9 } = {}) {
  const { pos, idx, order, box, leaves } = B, n = order.length, inv = d.map(v => 1 / (Math.abs(v) < 1e-12 ? 1e-12 : v)), stack = [0]; let best = far, tri = -1;
  const enter = i => { let a = 0, b = best; for (let j = 0; j < 3; j++) { const p = (box[i * 6 + j] - o[j]) * inv[j], q = (box[i * 6 + 3 + j] - o[j]) * inv[j]; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q)); } return a <= b ? a : Infinity; };
  while (stack.length) { const i = stack.pop(); if (enter(i) > best) continue;
    if (i < leaves - 1) { const l = 2 * i + 1, a = enter(l), b = enter(l + 1); if (a < b) { if (b < best) stack.push(l + 1); stack.push(l); } else { if (a < best) stack.push(l); if (b < best) stack.push(l + 1); } continue; }
    for (let q = leafAt(i - leaves + 1, n, leaves), e = leafAt(i - leaves + 2, n, leaves); q < e; q++) {
      const t = order[q] * 3, a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2], e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2];
      const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz; if (cull ? det < 1e-14 : Math.abs(det) < 1e-14) continue;
      const sx = o[0] - pos[a], sy = o[1] - pos[a + 1], sz = o[2] - pos[a + 2], u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) continue; const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (v < 0 || u + v > 1) continue; const h = (e2x * qx + e2y * qy + e2z * qz) / det; if (h > 1e-6 && h < best) { best = h; tri = order[q]; }
    } }
  if (tri < 0) return null; const a = idx[tri * 3] * 3, b = idx[tri * 3 + 1] * 3, c = idx[tri * 3 + 2] * 3, n3 = unit(cross([pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]], [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]])); return { p: add(o, d, best), t: best, n: n3, tri };
}

// Гурвалжныг step-ээс жижиг хэсгүүдэд хувааж төв цэг, нормаль, талбайг нь өгнө (том, жижиг гурвалжин хоёул адил жигнэгдэнэ)
function split(pos, idx, t, step, fn) {
  const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3, ax = pos[a], ay = pos[a + 1], az = pos[a + 2], ux = pos[b] - ax, uy = pos[b + 1] - ay, uz = pos[b + 2] - az, vx = pos[c] - ax, vy = pos[c + 1] - ay, vz = pos[c + 2] - az;
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, A2 = Math.sqrt(nx * nx + ny * ny + nz * nz); if (!(A2 > 1e-14)) return; const e = Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (ux - vx) ** 2 + (uy - vy) ** 2 + (uz - vz) ** 2)), m = Math.min(400, Math.max(1, Math.ceil(e / step))), w = A2 / 2 / (m * m), X = nx / A2, Y = ny / A2, Z = nz / A2;
  if (m === 1) return fn(ax + (ux + vx) / 3, ay + (uy + vy) / 3, az + (uz + vz) / 3, X, Y, Z, w);
  for (let i = 0; i < m; i++) for (let j = 0; j < m - i; j++) for (let k = 0; k < (i + j < m - 1 ? 2 : 1); k++) { const p = (i + (k + 1) / 3) / m, q = (j + (k + 1) / 3) / m; fn(ax + ux * p + vx * q, ay + uy * p + vy * q, az + uz * p + vz * q, X, Y, Z, w); }
}
// Цэгийн эргэн тойрны гадаргуу (r радиус) → цэгүүд p, нормаль n, жин w. toward: зөвхөн энэ зүг рүү харсан гадаргуу
export function patch(B, c, r, toward = null, max = 900, least = .08) {
  const { pos, idx, order, box, leaves } = B, N = order.length, P = [], n = [], w = [], stack = [0], step = r / 6;
  while (stack.length) { const i = stack.pop(); let d = 0; for (let j = 0; j < 3; j++) { const q = Math.max(box[i * 6 + j] - c[j], 0, c[j] - box[i * 6 + 3 + j]); d += q * q; } if (d > r * r) continue; if (i < leaves - 1) { stack.push(2 * i + 1, 2 * i + 2); continue; }
    for (let q = leafAt(i - leaves + 1, N, leaves), e = leafAt(i - leaves + 2, N, leaves); q < e; q++) split(pos, idx, order[q], step, (x, y, z, X, Y, Z, a) => { if ((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2 > r * r || toward && X * toward[0] + Y * toward[1] + Z * toward[2] < least) return; P.push([x, y, z]); n.push([X, Y, Z]); w.push(a); }); }
  if (P.length > max) { const k = P.length / max, T = [[], [], []]; for (let i = 0; i < max; i++) { const j = Math.floor(i * k); T[0].push(P[j]); T[1].push(n[j]); T[2].push(w[j]); } return { p: T[0], n: T[1], w: T[2] }; } return { p: P, n, w };
}

// ── 3. Хавтгай тааруулах ── хавтгай = { n: нормаль, d }: n·p = d
function eig3(xx, xy, xz, yy, yz, zz) {                                                               // тэгш хэмт 3×3 матрицын хамгийн бага хувийн утгын вектор (Якоби)
  const A = [[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]], V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let s = 0; s < 12; s++) for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) { if (Math.abs(A[p][q]) < 1e-18) continue; const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), k = t * c; for (let i = 0; i < 3; i++) { const a = A[i][p], b = A[i][q]; A[i][p] = c * a - k * b; A[i][q] = k * a + c * b; } for (let i = 0; i < 3; i++) { const a = A[p][i], b = A[q][i]; A[p][i] = c * a - k * b; A[q][i] = k * a + c * b; } for (let i = 0; i < 3; i++) { const a = V[i][p], b = V[i][q]; V[i][p] = c * a - k * b; V[i][q] = k * a + c * b; } }
  const m = [0, 1, 2].sort((a, b) => A[a][a] - A[b][b])[0]; return [V[0][m], V[1][m], V[2][m]];
}
// Хол цэгүүдийн жинг тэг болгож (Tukey) дахин дахин тааруулна. tol: хүлээн зөвшөөрөх хазайлт, м
export function fitPlane({ p: P, n: N, w: W }, pl, tol, iters = 8) {
  let { n, d } = pl, share = 0, rms = 0, all = 0; for (const w of W) all += w;
  for (let it = 0; it < iters; it++) {
    const wt = new Float64Array(P.length); let S = 0, x = 0, y = 0, z = 0, R = 0; for (let i = 0; i < P.length; i++) { const r = dot(P[i], n) - d; if (Math.abs(r) >= tol || N && dot(N[i], n) < .5) continue; const k = 1 - (r / tol) ** 2, q = W[i] * k * k; wt[i] = q; S += q; x += q * P[i][0]; y += q * P[i][1]; z += q * P[i][2]; R += q * r * r; }
    if (!(S > 0)) return null; x /= S; y /= S; z /= S; let a = 0, b = 0, c = 0, e = 0, f = 0, g = 0; for (let i = 0; i < P.length; i++) { const q = wt[i]; if (!q) continue; const u = P[i][0] - x, v = P[i][1] - y, w = P[i][2] - z; a += q * u * u; b += q * u * v; c += q * u * w; e += q * v * v; f += q * v * w; g += q * w * w; }
    let m = eig3(a, b, c, e, f, g); if (dot(m, n) < 0) m = m.map(v => -v); if (dot(m, n) < .8) break; n = m; d = dot(n, [x, y, z]); rms = Math.sqrt(R / S); share = S / all;
  }
  return { n, d, rms, share };
}
// RANSAC: 3 санамсаргүй цэгээр хавтгай таамаглаж, хамгийн олон цэг дэмжсэнийг нь авна. through: заавал ойролцоогоор дайрах цэг
export function ransac(S, tol, { through = null, iters = 90, seed = 3 } = {}) {
  const { p: P, n: N, w: W } = S, r = random(seed); let best = null, top = 0, all = 0; for (const w of W) all += w; if (P.length < 6) return null;
  for (let it = 0; it < iters; it++) { const a = P[r() * P.length | 0], i = r() * P.length | 0, b = P[i], c = P[r() * P.length | 0]; let n = cross(sub(b, a), sub(c, a)); if (len(n) < 1e-9) continue; n = unit(n); if (dot(n, N[i]) < 0) n = n.map(v => -v); const d = dot(n, a); if (through && Math.abs(dot(n, through) - d) > tol * 1.2) continue; let s = 0; for (let j = 0; j < P.length; j++) { const e = Math.abs(P[j][0] * n[0] + P[j][1] * n[1] + P[j][2] * n[2] - d); if (e < tol && N[j][0] * n[0] + N[j][1] * n[1] + N[j][2] * n[2] > .6) s += W[j] * (1 - e / tol * .5); } if (s > top) { top = s; best = { n, d }; } }
  return best && top > all * .04 ? fitPlane(S, best, tol * 1.5, 5) : null;
}
const onPlane = (pl, p) => add(p, pl.n, pl.d - dot(pl.n, p));
// Дарсан цэгийг цэгцэлнэ: ойр орчинд нь 2–3 хавтгай байвал огтлолцсон ирмэг, булан дээр нь, эс бөгөөс тэгшилсэн гадаргуу дээр нь
export function snap(B, hit, eye, { r, reach, tol, dir = unit(sub(hit.p, eye)) }) {
  const near0 = patch(B, hit.p, r * .4, unit(sub(eye, hit.p)), 200), n0 = near0.p.length ? unit(near0.n.reduce((v, m, i) => add(v, m, near0.w[i]), [0, 0, 0])) : hit.n, S = patch(B, hit.p, r, n0, 700, -.35), all = S.w.reduce((a, b) => a + b, 0), P = []; let R = S;
  for (let k = 0; k < 3 && R.p.length > 12; k++) { const f = ransac(R, tol, { seed: 3 + k }); if (!f) break; const inn = R.p.map((p, i) => Math.abs(dot(f.n, p) - f.d) < tol * 1.6 && dot(R.n[i], f.n) > .5), w = R.w.reduce((s, v, i) => s + (inn[i] ? v : 0), 0); if (w > all * .1 && P.every(q => Math.abs(dot(q.n, f.n)) < .9)) P.push(f); const keep = i => !inn[i]; R = { p: R.p.filter((_, i) => keep(i)), n: R.n.filter((_, i) => keep(i)), w: R.w.filter((_, i) => keep(i)) }; }
  if (!P.length) return { p: hit.p, n: hit.n, type: 'raw' };
  if (P.length === 3) { const [a, b, c] = P, D = dot(a.n, cross(b.n, c.n)); if (Math.abs(D) > .25) { const q = [0, 1, 2].map(i => (a.d * cross(b.n, c.n)[i] + b.d * cross(c.n, a.n)[i] + c.d * cross(a.n, b.n)[i]) / D); if (len(sub(q, hit.p)) < reach * 1.4) return { p: q, n: P[0].n, type: 'corner' }; } }
  let best = null; for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const a = P[i], b = P[j], t = cross(a.n, b.n), L = len(t); if (L < .35) continue; const u = unit(t), A = onPlane(a, hit.p), m = unit(cross(u, a.n)), k = (b.d - dot(b.n, A)) / dot(b.n, m), q0 = add(A, m, k), c = dot(dir, u), w = sub(eye, q0), den = 1 - c * c, t1 = den > .05 ? (dot(w, u) - c * dot(w, dir)) / den : 0, q = Math.abs(t1) < reach ? add(q0, u, t1) : q0, e = len(sub(q0, hit.p)); if (e < reach && (!best || e < best.e)) best = { p: q, n: a.n, type: 'edge', e, u }; }
  if (best) return best; const near = P.reduce((a, b) => Math.abs(dot(b.n, hit.p) - b.d) < Math.abs(dot(a.n, hit.p) - a.d) ? b : a), q = onPlane(near, hit.p); return len(sub(q, hit.p)) < tol * 2 ? { p: q, n: near.n, type: 'face', rms: near.rms } : { p: hit.p, n: hit.n, type: 'raw' };
}

// ── 4. Өрөө, биетийг таних ──
// Торыг cell хэмжээтэй шоонуудаар «цэгцэлнэ»: шоо бүрийн дундаж цэг p, дундаж нормаль n, талбай a. LiDAR-ын шуугиан дундажлагдаж арилна
export function surfels({ pos, idx }, cell, tick) {
  const { lo, hi, size } = bounds(pos, idx), X = Math.floor(size[0] / cell) + 2, Y = Math.floor(size[1] / cell) + 2, M = new Map(), S = [[], [], [], [], [], [], [], []], n = idx.length / 3; let last = -1, at = 0;
  const put = (x, y, z, a, b, c, w) => { const k = Math.floor((x - lo[0]) / cell) + X * (Math.floor((y - lo[1]) / cell) + Y * Math.floor((z - lo[2]) / cell)); if (k !== last) { last = k; at = M.get(k); if (at === undefined) { at = S[0].length; M.set(k, at); for (const s of S) s.push(0); } } S[0][at] += x * w; S[1][at] += y * w; S[2][at] += z * w; S[3][at] += a * w; S[4][at] += b * w; S[5][at] += c * w; S[6][at] += w; };
  for (let t = 0; t < n; t++) { split(pos, idx, t, cell * .7, put); if (tick && (t & 262143) === 0) tick(t / n); }
  // хоёр гадаргуу нэг шоонд орсон (ирмэг, булан) бол нормалиуд нь хоорондоо зөрнө → хаяна
  const G = { p: [], n: [], a: [], cell, lo, hi, size }; for (let i = 0; i < S[0].length; i++) { const w = S[6][i], l = Math.hypot(S[3][i], S[4][i], S[5][i]); if (l < w * .82 || w < cell * cell * .12) continue; G.p.push([S[0][i] / w, S[1][i] / w, S[2][i] / w]); G.n.push([S[3][i] / l, S[4][i] / l, S[5][i] / l]); G.a.push(w); } return G;
}
export const cellFor = size => Math.min(.1, Math.max(.03, Math.max(...size) / 50));

// Жигнэсэн гистограммын оргилууд: x[i] утга, w[i] жин → [{ x, w }] (том нь эхэндээ). half: оргилын хагас өргөн
function peaks(x, w, { half = .04, min = 0, bin = .01, clear = half * 1.6 } = {}) {
  if (!x.length) return []; let lo = Infinity, hi = -Infinity; for (const v of x) { if (v < lo) lo = v; if (v > hi) hi = v; } const n = Math.floor((hi - lo) / bin) + 1, H = new Float64Array(n), out = [], h = Math.round(half / bin); for (let i = 0; i < x.length; i++) H[Math.floor((x[i] - lo) / bin)] += w[i];
  const Q = new Float64Array(n); for (let i = 0; i < n; i++) for (let j = -h; j <= h; j++) Q[i] += (H[i + j] || 0) * (1 - Math.abs(j) / (h + 1));
  for (;;) { let b = -1; for (let i = 0; i < n; i++) if (Q[i] > 0 && (b < 0 || Q[i] > Q[b])) b = i; if (b < 0) break; const c = lo + (b + .5) * bin; let S = 0, X = 0; for (let i = 0; i < x.length; i++) if (Math.abs(x[i] - c) <= half) { S += w[i]; X += w[i] * x[i]; } if (S < min || !S) { if (Q[b] < min * .3 || !S) break; Q[b] = 0; continue; } out.push({ x: X / S, w: S }); const k = Math.round(clear / bin); for (let i = Math.max(0, b - k); i <= Math.min(n - 1, b + k); i++) Q[i] = 0; }
  return out.sort((a, b) => b.w - a.w);
}
// Босоо гадаргуунуудын зонхилох чиглэл (0…90°): нормалийн өнцгийг 90°-аар нугалсан гистограмм. share: тэр чиглэлтэй таарсан хувь
function heading(G, I, w) {
  const H = new Float64Array(180), ang = I.map(i => ((Math.atan2(G.n[i][2], G.n[i][0]) * 2 / Math.PI) % 1 + 1) % 1); I.forEach((i, k) => H[Math.min(179, Math.floor(ang[k] * 180))] += w[k]);
  let b = 0, top = -1; for (let i = 0; i < 180; i++) { let s = 0; for (let j = -6; j <= 6; j++) s += H[(i + j + 180) % 180] * (7 - Math.abs(j)); if (s > top) { top = s; b = i; } }
  let a = (b + .5) / 180, share = 0, all = 0; for (const v of w) all += v; for (let it = 0; it < 6; it++) { let S = 0, D = 0; const lim = it < 3 ? .08 : .045; for (let k = 0; k < I.length; k++) { let d = ang[k] - a; d -= Math.round(d); if (Math.abs(d) < lim) { S += w[k]; D += w[k] * d; } } if (!S) break; a += D / S; share = S / all; } return { yaw: a * Math.PI / 2, share };
}
const turn = yaw => { const c = Math.cos(yaw), s = Math.sin(yaw); return { u: p => p[0] * c + p[2] * s, v: p => -p[0] * s + p[2] * c, back: (u, v) => [u * c - v * s, u * s + v * c] }; };
// Шулуун тааруулна x = a + b·t (Tukey); шал, хана хоёуланд
function fitLine(t, x, w, tol) { let a = 0, b = 0, r = 0; { let S = 0, X = 0; const m = [...x.keys()].sort((i, j) => x[i] - x[j]); let h = 0; for (const v of w) h += v; h /= 2; for (const i of m) { S += w[i]; if (S >= h) { X = x[i]; break; } } a = X; } for (let it = 0; it < 12; it++) { let S = 0, T = 0, X = 0, TT = 0, TX = 0, R = 0; for (let i = 0; i < x.length; i++) { const e = x[i] - a - b * t[i]; if (Math.abs(e) >= tol) continue; const q = w[i] * (1 - (e / tol) ** 2) ** 2; S += q; T += q * t[i]; X += q * x[i]; TT += q * t[i] * t[i]; TX += q * t[i] * x[i]; R += q * e * e; } if (!S) return null; const D = S * TT - T * T; b = D > 1e-6 * S * S ? (S * TX - T * X) / D : 0; b = Math.max(-.05, Math.min(.05, b)); a = (X - b * T) / S; r = Math.sqrt(R / S); } return { a, b, rms: r }; }

const UP = .9, SIDE = .28;                                                                           // нормалийн босоо байдлаар: шал/тааз, хана
// Шал ба тааз: хэвтээ гадаргуунуудын өндрийн оргил
export function levels(G) {
  const up = [], dn = []; G.n.forEach((n, i) => { if (n[1] > UP) up.push(i); else if (n[1] < -UP) dn.push(i); }); const half = Math.min(.05, G.cell * .6), P = peaks(up.map(i => G.p[i][1]), up.map(i => G.a[i]), { half, min: G.cell ** 2 * 8 }), top = P.length ? P[0].w : 0; let floor = null; for (const p of P) if (p.w > top * .2 && (!floor || p.x < floor.x)) floor = p;
  if (!floor) return { floor: null, ceil: null }; const Q = peaks(dn.map(i => G.p[i][1]), dn.map(i => G.a[i]), { half, min: .4 }).filter(p => p.x > floor.x + 1.7); return { floor: floor.x, ceil: Q.length && Q[0].w > floor.w * .05 ? Q[0].x : null, floorArea: floor.w };
}
/* Өрөө. 1) шал, тааз; 2) ханын чиглэл; 3) зэрэгцээ гадаргуунууд = «шулуунууд»; 4) шулуунуудын хоорондох нүд бүр өрөөний дотор уу, гадна уу;
   5) дотор нүднүүдийн хүрээ = өрөөний хэлбэр (тэгш өнцөгт, L, …); 6) хана бүрийг дахин нарийн тааруулна.
   Тавилга таазанд хүрдэггүй тул ханыг тавилгаас таазны доорх бүсээр нь ялгана; хаалга, цонхны дээр хана үргэлжилдэг тул тэндээс гадагш «урсахгүй». */
export function findRoom(G) {
  const { floor, ceil, floorArea } = levels(G); if (floor === null || floorArea < 1.2) return null; const side = []; G.n.forEach((n, i) => { if (Math.abs(n[1]) < SIDE && G.p[i][1] > floor + .08) side.push(i); }); if (side.length < 40) return null;
  // хана хаана хүртэл бичигдсэн бэ (дээд ирмэг)
  const H = []; for (const i of side) { const k = Math.floor((G.p[i][1] - floor) / .1); H[k] = (H[k] || 0) + G.a[i]; } const mid = Array.from({ length: 11 }, (_, k) => H[k + 7] || 0).sort((a, b) => a - b)[5]; let zt = 0; for (let k = 0; k < H.length; k++) if ((H[k] || 0) > mid * .35) zt = (k + 1) * .1; if (ceil !== null) zt = Math.min(zt, ceil - floor - .02); if (zt < 1) return null;
  const zf = Math.max(zt - .55, Math.min(2.15, zt - .25)), hgt = i => G.p[i][1] - floor, { yaw, share } = heading(G, side, side.map(i => G.a[i] * (hgt(i) > zf ? 3 : 1))), T = turn(yaw), U = G.p.map(T.u), V = G.p.map(T.v), NU = G.n.map(T.u), NV = G.n.map(T.v), B = .1;
  // зэрэгцээ гадаргуунууд; ev: шулууны дагуух 10 см тутамд таазны доорх бүсэд хана байгаа эсэх
  const ext = a => { const q = [...a].sort((x, y) => x - y); return [q[Math.floor(q.length * .002)], q[Math.floor(q.length * .998)]]; }, box = [ext(U), ext(V)], L = [[], []];
  for (const ax of [0, 1]) for (const sg of [1, -1]) { const N = ax ? NV : NU, X = ax ? V : U, Y = ax ? U : V, I = side.filter(i => N[i] * sg > .9), found = [];
    for (const p of peaks(I.map(i => X[i]), I.map(i => G.a[i]), { half: .05, min: .22, clear: .09 })) { const l = { at: p.x, sg, w: p.w, hi: 0, ax }, n = Math.ceil((box[1 - ax][1] - box[1 - ax][0]) / B) + 1, z = new Float64Array(n), z2 = new Float64Array(n); for (const i of I) if (Math.abs(X[i] - p.x) < .07 && hgt(i) < zt + .1) { const j = Math.max(0, Math.min(n - 1, Math.floor((Y[i] - box[1 - ax][0]) / B))); if (hgt(i) > .3) z2[j] += G.a[i]; if (hgt(i) > zf) { z[j] += G.a[i]; l.hi += G.a[i]; } }
      // хэсэгхэн газартаа таазанд хүрсэн бол бусад өндөр хэсэг нь ч хана; 1,2 м хүртэлх завсрыг (хаалга, цоорхой) нөхнө
      const e = Array.from(z, v => v > B * (zt - zf) * .18), tall = e.filter(Boolean).length > 3; if (tall) z2.forEach((v, j) => { if (v > B * (zt - .3) * .4) e[j] = true; }); const k = e.map((v, i) => v ? i : -1).filter(i => i >= 0); for (let j = 1; j < k.length; j++) if (k[j] - k[j - 1] <= 12) for (let q = k[j - 1]; q < k[j]; q++) e[q] = true; l.ev = e; found.push(l); }
    // ойрхон зэрэгцээ хоёр гадаргуугаас (цонхны ухаас, хаалга, тавиур) таазны доор илүү үргэлжилсэн нь жинхэнэ хана
    found.sort((a, b) => b.hi - a.hi || b.w - a.w); const keep = []; for (const l of found) if (keep.every(k => Math.abs(k.at - l.at) > (k.hi > .15 && l.hi < k.hi * .5 ? .45 : .14))) keep.push(l); L[ax].push(...keep); }
  // шал, таазны бүрхэлт; дээш харсан бүх гадаргуу (ор, ширээ) шалны нотолгоо болно
  const RW = Math.ceil((box[0][1] - box[0][0]) / B) + 2, RH = Math.ceil((box[1][1] - box[1][0]) / B) + 2, ras = new Uint8Array(RW * RH), fu = [], fv = []; G.n.forEach((n, i) => { const h = hgt(i); if (!(n[1] > UP && h > -.12 && h < zt || n[1] < -UP && ceil !== null && Math.abs(G.p[i][1] - ceil) < .12)) return; const x = (U[i] - box[0][0]) / B, y = (V[i] - box[1][0]) / B; fu.push(U[i]); fv.push(V[i]); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const q = Math.floor(x) + a, r = Math.floor(y) + b; if (q >= 0 && r >= 0 && q < RW && r < RH && Math.hypot(q + .5 - x, r + .5 - y) < 1.15) ras[q + RW * r] = 1; } }); if (fu.length < 20) return null;
  // хана огт бичигдээгүй талд шалны захаар «нээлттэй» шулуун нэмнэ
  [ext(fu), ext(fv)].forEach((e, ax) => e.forEach((v, k) => { if (!L[ax].some(l => k ? l.at > v - .25 : l.at < v + .25)) L[ax].push({ at: v, sg: k ? -1 : 1, w: 0, hi: 0, ax, open: true, ev: [] }); })); L.forEach(l => l.sort((a, b) => a.at - b.at));
  const [LU, LV] = L, nu = LU.length - 1, nv = LV.length - 1; if (nu < 1 || nv < 1) return null;
  const cov = (i, j) => { const x0 = Math.round((LU[i].at - box[0][0]) / B), x1 = Math.max(x0 + 1, Math.round((LU[i + 1].at - box[0][0]) / B)), y0 = Math.round((LV[j].at - box[1][0]) / B), y1 = Math.max(y0 + 1, Math.round((LV[j + 1].at - box[1][0]) / B)); let s = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) s += ras[x + RW * y] || 0; return s / (x1 - x0) / (y1 - y0); };
  const wall = (l, M, k, ax) => { const a = M[k].at, b = M[k + 1].at, o = box[1 - ax][0], i0 = Math.floor((a + Math.min(.06, (b - a) / 3) - o) / B), i1 = Math.floor((b - Math.min(.06, (b - a) / 3) - o) / B); let s = 0; for (let i = i0; i <= i1; i++) s += l.ev[i] || l.ev[i - 1] || l.ev[i + 1] ? 1 : 0; return s / (i1 - i0 + 1) >= .5; };
  const C = [], id = (i, j) => i + nu * j; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) C.push({ i, j, area: (LU[i + 1].at - LU[i].at) * (LV[j + 1].at - LV[j].at), c: cov(i, j), room: -1 });
  const step = (c, [di, dj]) => { const i = c.i + di, j = c.j + dj, blocked = di ? wall(LU[di > 0 ? c.i + 1 : c.i], LV, c.j, 0) : wall(LV[dj > 0 ? c.j + 1 : c.j], LU, c.i, 1); return { blocked, to: i >= 0 && j >= 0 && i < nu && j < nv ? C[id(i, j)] : null }; }, DIR = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  // бүрхэлтгүй нүд ч шкафны ард (0,8 м дотор хана тулгарна) бол дотор талд тооцогдоно
  const backed = (c, d) => { let w = 0; for (let q = c; q;) { w += d[0] ? LU[q.i + 1].at - LU[q.i].at : LV[q.j + 1].at - LV[q.j].at; if (w > .8) return false; const s = step(q, d); if (s.blocked) return true; q = s.to; } return false; };
  const rooms = []; for (const s of [...C].sort((a, b) => b.c * b.area - a.c * a.area)) { if (s.room >= 0 || s.c < .5) continue; const k = rooms.length, R = [s]; s.room = k; for (let q = 0; q < R.length; q++) for (const d of DIR) { const { blocked, to } = step(R[q], d); if (!blocked && to && to.room < 0 && (to.c > .4 || backed(to, d))) { to.room = k; R.push(to); } } rooms.push(R); }
  // тойрог: дотор/гадна нүдний зааг ирмэгүүд
  const shape = R => {
    const k = R[0].room, E = new Map(), at = (i, j) => i + (nu + 1) * j; for (const c of R) for (const [d, a, b] of [[[0, -1], [0, 0], [1, 0]], [[1, 0], [1, 0], [1, 1]], [[0, 1], [1, 1], [0, 1]], [[-1, 0], [0, 1], [0, 0]]]) { const i = c.i + d[0], j = c.j + d[1], o = i >= 0 && j >= 0 && i < nu && j < nv ? C[id(i, j)] : null; if (o?.room === k) continue; const s = step(c, d), key = at(c.i + a[0], c.j + a[1]); if (!E.has(key)) E.set(key, []); E.get(key).push({ to: at(c.i + b[0], c.j + b[1]), ax: d[0] ? 0 : 1, l: d[0] ? (d[0] > 0 ? c.i + 1 : c.i) : d[1] > 0 ? c.j + 1 : c.j, solid: s.blocked }); }
    const loops = []; for (const [key, list] of E) while (list.length) { const P = []; let q = key; for (;;) { const e = E.get(q)?.pop(); if (!e) break; P.push({ ...e, from: q }); q = e.to; if (q === key) break; } loops.push(P); }
    const pt = q => [LU[q % (nu + 1)].at, LV[Math.floor(q / (nu + 1))].at], areaOf = P => P.reduce((s, e) => { const a = pt(e.from), b = pt(e.to); return s + (a[0] * b[1] - b[0] * a[1]) / 2; }, 0); loops.sort((a, b) => Math.abs(areaOf(b)) - Math.abs(areaOf(a)));
    const P = loops[0], M = []; for (const e of P) { const m = M.at(-1); if (m && m.ax === e.ax && m.l === e.l) { m.to = e.to; m.solid += e.solid ? 1 : 0; m.n++; } else M.push({ ...e, solid: e.solid ? 1 : 0, n: 1 }); } if (M.length > 1 && M[0].ax === M.at(-1).ax && M[0].l === M.at(-1).l) { const e = M.pop(); M[0].from = e.from; M[0].solid += e.solid; M[0].n += e.n; }
    // хана бүрийг өөрийнх нь хэсгээр дахин тааруулна
    const W = M.map(e => { const a = pt(e.from), b = pt(e.to), o = 1 - e.ax, line = (e.ax ? LV : LU)[e.l], lo = Math.min(a[o], b[o]), hi = Math.max(a[o], b[o]), N = e.ax ? NV : NU, X = e.ax ? V : U, Y = e.ax ? U : V, c = (lo + hi) / 2, t = [], x = [], w = []; if (!line.open) for (const i of side) if (N[i] * line.sg > .85 && Math.abs(X[i] - line.at) < .06 && Y[i] > lo - .02 && Y[i] < hi + .02 && hgt(i) > .15) { t.push(Y[i] - c); x.push(X[i]); w.push(G.a[i] * (hgt(i) > zf ? 2 : 1)); } const f = x.length > 5 ? fitLine(t, x, w, .035) : null; return { ax: e.ax, lo, hi, mid: c, at: f ? f.a : line.at, slope: f && hi - lo > .8 ? f.b : 0, solid: e.solid / e.n > .5, open: !!line.open || !f, seen: w.reduce((s, v) => s + v, 0) }; });
    return { R, W, area: Math.abs(areaOf(P)) };
  };
  const S = rooms.map(shape).filter(r => r.W.length >= 4).sort((a, b) => b.area - a.area); if (!S.length || S[0].area < 1) return null; const done = S.filter((r, i) => !i || r.area > 2 && r.area > S[0].area * .15 && r.W.filter(w => !w.open && w.solid).length >= 3).map(r => measure(r));
  function measure({ W }) {
    const n = W.length, P = W.map((w, i) => { const q = W[(i + n - 1) % n], [a, b] = w.ax ? [q, w] : [w, q]; let u = a.at, v = b.at; for (let k = 0; k < 3; k++) { u = a.at + a.slope * (v - a.mid); v = b.at + b.slope * (u - b.mid); } return [u, v]; }), area = Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % n]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    const span = ax => { const E = W.filter(w => w.ax === ax).sort((a, b) => a.at - b.at), a = E[0], b = E.at(-1); return { size: b.at - a.at, open: a.open || b.open, skew: Math.abs(b.slope - a.slope) * Math.min(a.hi - a.lo, b.hi - b.lo), range: [a.at, b.at] }; }, su = span(0), sv = span(1);
    const cx = P.reduce((s, p) => s + p[0], 0) / n, cy = P.reduce((s, p) => s + p[1], 0) / n, inside = i => inPoly(P, U[i], V[i]), plate = (y0, sg) => { const I = []; G.n.forEach((q, i) => { if (q[1] * sg > UP && Math.abs(G.p[i][1] - y0) < .09 && inside(i)) I.push(i); }); if (I.length < 6) return null; const f = fitPlane({ p: I.map(i => G.p[i]), n: null, w: I.map(i => G.a[i]) }, { n: [0, sg, 0], d: y0 * sg }, .05); return f && { ...f, w: I.reduce((s, i) => s + G.a[i], 0), y: (u, v) => { const [x, z] = T.back(u, v); return (f.d - f.n[0] * x - f.n[2] * z) / f.n[1]; } }; }, fp = plate(floor, 1), cp = ceil !== null ? plate(ceil, -1) : null, yf = fp ? fp.y(cx, cy) : floor, h = cp ? cp.y(cx, cy) - yf : null;
    const world = p => { const q = T.back(...p); return [q[0], q[1]]; }, per = P.reduce((s, p, i) => s + Math.hypot(p[0] - P[(i + 1) % n][0], p[1] - P[(i + 1) % n][1]), 0), height = h ?? zt;
    return { kind: 'room', yaw, share, poly: P.map(world), walls: W.map((w, i) => { const a = P[i], b = P[(i + 1) % n]; return { a: world(a), b: world(b), len: Math.hypot(a[0] - b[0], a[1] - b[1]), open: w.open }; }), U: su, V: sv, L: Math.max(su.size, sv.size), W: Math.min(su.size, sv.size), H: height, ceiling: cp !== null, floor: yf, area, perimeter: per, wallArea: per * height, volume: area * height, corners: n, open: W.some(w => w.open), cut: world([cx, cy]) };
  }
  return { ...done[0], rooms: done };
}
export const inPoly = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };

/* Биет (тоног төхөөрөмж, тавилга): шалнаас дээш тусдаа зогсож байгаа зүйлийн урт × өргөн × өндөр.
   at = [x, z]: тэр цэгт байгаа биетийг авна (байхгүй бол хамгийн томыг). room: өрөөний хана, таазыг хасна */
export function findObject(G, { room = null, at = null } = {}) {
  const lv = levels(G), all = G.a.reduce((s, v) => s + v, 0), c = G.cell, under = G.a.reduce((s, v, i) => s + (lv.floor !== null && G.p[i][1] < lv.floor - Math.max(.03, c * .8) ? v : 0), 0), floor = lv.floor !== null && under < all * .03 ? lv.floor : null;   // доороо олон гадаргуутай бол тэр нь шал биш
  const cut = floor === null ? -1e9 : floor + Math.max(.025, c * .6), edge = room?.walls, wallNear = p => edge?.some(w => { const d = [w.b[0] - w.a[0], w.b[1] - w.a[1]], l = Math.hypot(...d) || 1, x = p[0] - w.a[0], y = p[2] - w.a[1], t = (x * d[0] + y * d[1]) / l; return t > -.1 && t < l + .1 && Math.abs(x * d[1] - y * d[0]) / l < .07; });
  const I = []; G.p.forEach((p, i) => { if (p[1] < cut || room && (room.ceiling && p[1] > room.floor + room.H - .1 || !inPoly(room.poly, p[0], p[2]) || wallNear(p))) return; I.push(i); }); if (I.length < 12) return null;
  // дээрээс нь харахад залгаатай хэсгүүд = биетүүд
  const q = Math.max(.05, c * 1.25), key = p => Math.floor((p[0] - G.lo[0]) / q) + 65536 * Math.floor((p[2] - G.lo[2]) / q), M = new Map(); for (const i of I) { const k = key(G.p[i]); if (!M.has(k)) M.set(k, []); M.get(k).push(i); } const seen = new Set(), sets = [];
  for (const k0 of M.keys()) { if (seen.has(k0)) continue; seen.add(k0); const st = [k0], R = []; while (st.length) { const k = st.pop(); R.push(...M.get(k)); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const n = k + a + 65536 * b; if (M.has(n) && !seen.has(n)) { seen.add(n); st.push(n); } } } let A = 0, x = 0, z = 0; for (const i of R) { A += G.a[i]; x += G.a[i] * G.p[i][0]; z += G.a[i] * G.p[i][2]; } x /= A; z /= A; let out = 0; for (const i of R) out += G.a[i] * Math.sign((G.p[i][0] - x) * G.n[i][0] + (G.p[i][2] - z) * G.n[i][2] || 0) * Math.hypot(G.n[i][0], G.n[i][2]); sets.push({ R, A, out: out / A, near: at ? Math.min(...R.map(i => Math.hypot(G.p[i][0] - at[0], G.p[i][2] - at[1]))) : 0 }); }
  const best = at ? sets.filter(s => s.A > c * c * 12 && s.near < q * 3).sort((a, b) => a.near - b.near)[0] : sets.sort((a, b) => b.A * (b.out > 0 ? 1 : .3) - a.A * (a.out > 0 ? 1 : .3))[0]; if (!best) return null; const R = best.R, S = R.filter(i => Math.abs(G.n[i][1]) < .35);
  let h = S.length > 8 ? heading(G, S, S.map(i => G.a[i])) : { yaw: 0, share: 0 }; if (h.share < .4) h = { yaw: tight(R.map(i => [G.p[i][0], G.p[i][2]])), share: h.share };                                                                               // дугуй биетэд хамгийн багтаамжтай тэгш өнцөгт
  const T = turn(h.yaw), W = R.map(i => G.a[i]), A = best.A, tol = Math.max(.015, c * .3);
  // нэг тал: хамгийн захын том хавтгай; түүнээс 2,5 см-ээс илүү цухуйсан зүйл байвал цухуйлтын үзүүр
  const face = (X, N) => { const o = X.map((x, i) => [x, W[i]]).sort((a, b) => b[0] - a[0]); let s = 0, tip = o[0][0]; for (const [x, w] of o) { s += w; tip = x; if (s > A * .004) break; } const J = [...X.keys()].filter(i => N[i] > .85), P = peaks(J.map(i => X[i]), J.map(i => W[i]), { half: tol, min: A * .012 }), f = P.length ? mode(J.map(i => X[i]), J.map(i => W[i]), Math.max(...P.map(p => p.x)), tol) : -1e9; return tip - f > .025 ? tip : f; };
  const U = R.map(i => T.u(G.p[i])), V = R.map(i => T.v(G.p[i])), NU = R.map(i => T.u(G.n[i])), NV = R.map(i => T.v(G.n[i])), Y = R.map(i => G.p[i][1]), NY = R.map(i => G.n[i][1]), neg = a => a.map(v => -v);
  const u1 = face(U, NU), u0 = -face(neg(U), neg(NU)), v1 = face(V, NV), v0 = -face(neg(V), neg(NV)), top = face(Y, NY), mid = T.back((u0 + u1) / 2, (v0 + v1) / 2);
  let y0 = floor; if (floor !== null) { const F = []; G.n.forEach((n, i) => { if (n[1] > UP && Math.abs(G.p[i][1] - floor) < .06) F.push(i); }); const f = fitPlane({ p: F.map(i => G.p[i]), n: null, w: F.map(i => G.a[i]) }, { n: [0, 1, 0], d: floor }, .04); if (f) y0 = (f.d - f.n[0] * mid[0] - f.n[2] * mid[1]) / f.n[1]; } else y0 = -face(neg(Y), neg(NY));
  const a = u1 - u0, b = v1 - v0; if (!(a > 0 && b > 0 && top > y0)) return null; return { kind: 'object', yaw: h.yaw, share: h.share, out: best.out, L: Math.max(a, b), W: Math.min(a, b), H: top - y0, floor: y0, onFloor: floor !== null, poly: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(p => T.back(...p)), volume: a * b * (top - y0), area: a * b, cut: mid };
}
const mode = (x, w, c, tol) => { for (let it = 0; it < 12; it++) { let S = 0, X = 0; for (let i = 0; i < x.length; i++) { const e = (x[i] - c) / tol; if (Math.abs(e) < 1) { const q = w[i] * (1 - e * e) ** 2; S += q; X += q * x[i]; } } if (S) c = X / S; } return c; };   // оргилын яг төв
function tight(P) { let best = 1e9, yaw = 0; for (let d = 0; d < 90; d += 1) { const a = d * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, z] of P) { const u = x * c + z * s, v = -x * s + z * c; if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v; } const A = (x1 - x0) * (y1 - y0); if (A < best) { best = A; yaw = a; } } return yaw; }

// Өрөө юу, биет үү: босоо гадаргуунууд голоо харсан бол өрөө (дотроос нь бичсэн), гадагш харсан бол биет
export function inward(G) { let A = 0, x = 0, z = 0, s = 0; const I = []; G.n.forEach((n, i) => { if (Math.abs(n[1]) < SIDE) I.push(i); }); for (const i of I) { A += G.a[i]; x += G.a[i] * G.p[i][0]; z += G.a[i] * G.p[i][2]; } if (!A) return 0; x /= A; z /= A; for (const i of I) s += G.a[i] * Math.sign((x - G.p[i][0]) * G.n[i][0] + (z - G.p[i][2]) * G.n[i][2]); return s / A; }

/* Дарсан гадаргуугаас эсрэг талын параллель гадаргуу хүртэлх перпендикуляр зай.
   front: өмнөх гадаргуу (хана хооронд, шал–тааз), back: ар талынх (биетийн зузаан), up: шалнаас дээш өндөр → { a, b, dist, skew } */
export function across(B, G, hit, eye, { room = null, floor = null } = {}) {
  const tol = Math.min(.02, Math.max(.008, G.cell * .2)), S = patch(B, hit.p, Math.max(.07, G.cell * 2.4), unit(sub(eye, hit.p))), f0 = ransac(S, tol, { through: hit.p }) || { n: hit.n, d: dot(hit.n, hit.p) };
  const grow = (f, c, R) => { let q = f; for (const k of [2.2, 1.8]) { const I = []; G.p.forEach((p, i) => { if (dot(G.n[i], q.n) < .92) return; const e = dot(p, q.n) - q.d, r = len(sub(p, add(c, q.n, e))); if (r < R && Math.abs(e) < tol * k + r * .012) I.push(i); }); if (I.length < 6) return q; q = fitPlane({ p: I.map(i => G.p[i]), n: null, w: I.map(i => G.a[i]) }, q, tol * k) || q; } return q; };
  const R = G.cell * 16, f1 = grow(f0, hit.p, R), a = onPlane(f1, hit.p), flat = Math.abs(f1.n[1]) > .9, side = flat ? null : unit([-f1.n[2], 0, f1.n[0]]), O = []; G.n.forEach((n, i) => { if (dot(n, f1.n) < -.92) O.push(i); });
  const zf = room && !flat ? room.floor + Math.min(2.15, room.H - .25) : null, gap = Math.max(.02, G.cell * .5), find = s => {
    for (const win of [G.cell * 4, G.cell * 11, G.cell * 28]) { const I = O.filter(i => { const d = sub(G.p[i], a), t = dot(d, f1.n) * s; if (t < gap) return false; return flat ? Math.hypot(d[0], d[2]) < win : Math.abs(dot(d, side)) < win && (zf !== null && s > 0 || Math.abs(d[1]) < win); }), x = I.map(i => dot(sub(G.p[i], a), f1.n) * s), w = I.map(i => G.a[i]), P = peaks(x, w, { half: tol * 2, min: G.cell ** 2 * 12 }); if (!P.length) continue;
      for (const p of P) { p.hi = 0; if (zf !== null) I.forEach((i, k) => { if (Math.abs(x[k] - p.x) < tol * 2 && G.p[i][1] > zf) p.hi += w[k]; }); } const big = Math.max(...P.map(p => p.w)), hi = Math.max(...P.map(p => p.hi)); let q = hi > G.cell ** 2 * 4 ? P.filter(p => p.hi > hi * .4) : P.filter(p => p.w > big * (flat ? .5 : .4)); q = q.sort((m, n) => m.x - n.x)[0];
      const c = add(a, f1.n, q.x * s), f2 = grow({ n: f1.n.map(v => -v), d: -dot(f1.n, c) }, c, Math.max(R, win)); let m = unit(sub(f1.n, f2.n)); if (Math.abs(m[1]) < .1) m = unit([m[0], 0, m[2]]); else if (Math.abs(m[1]) > .99) m = [0, Math.sign(m[1]), 0]; const k = (f2.d - dot(f2.n, a)) / dot(f2.n, m); return { a, b: add(a, m, k), dist: Math.abs(k), skew: len(add(f1.n, f2.n)), n: f1.n, flat };
    } return null; };
  const y = f1.n[1] > .9 && floor !== null ? a[1] - floor : 0; return { front: find(1), back: find(-1), up: y > .03 ? { a, b: [a[0], floor, a[2]], dist: y, skew: 0, n: f1.n, flat } : null, n: f1.n, flat };
}
// h өндөрт хэвтээгээр зүсэхэд гарах шугамууд: [x1, z1, x2, z2, …]
export function section({ pos, idx }, h) {
  const o = []; for (let t = 0; t < idx.length; t += 3) { const v = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], s = v.map(q => pos[q + 1] > h); if (s[0] === s[1] && s[1] === s[2]) continue; for (let j = 0; j < 3; j++) { const k = (j + 1) % 3; if (s[j] === s[k]) continue; const a = v[j], b = v[k], r = (h - pos[a + 1]) / (pos[b + 1] - pos[a + 1]); o.push(pos[a] + (pos[b] - pos[a]) * r, pos[a + 2] + (pos[b + 2] - pos[a + 2]) * r); } } return new Float32Array(o);
}
// Аль тэнхлэг нь дээшээ вэ → [тэнхлэг 0–2, тэмдэг]. Шал, тааз хамгийн том талбайтай; ширээ, орны дээд тал дээшээ харна
export function findUp(G, prior = 1, trust = 1.3) {
  const A = [0, 0, 0]; G.n.forEach((n, i) => { for (let j = 0; j < 3; j++) if (Math.abs(n[j]) > .94) A[j] += G.a[i]; }); const small = G.size.indexOf(Math.min(...G.size)), Q = A.map((a, j) => a * (j === prior ? trust : 1) * (j === small ? 1.25 : 1)), j = Q.indexOf(Math.max(...Q)); if (!A[j]) return [prior, 1];
  let s = 0; G.n.forEach((n, i) => { const h = (G.p[i][j] - G.lo[j]) / G.size[j]; if (Math.abs(n[j]) > .94 && h > .08 && h < .85) s += G.a[i] * Math.sign(n[j]); }); return [j, s < -A[j] * .04 ? -1 : 1];
}
// Эргүүлэх матриц (3×3, мөрөөр): j тэнхлэгийг y болгоно. Толин тусгал болохгүй тул гурвалжны нүүрний тал хэвээр
export const upMatrix = ([j, s]) => j === 1 ? [1, 0, 0, 0, s, 0, 0, 0, s] : j === 2 ? [1, 0, 0, 0, 0, s, 0, -s, 0] : [0, -s, 0, s, 0, 0, 0, 0, 1];
export function orient(a, M, k = 1) { for (let i = 0; i < a.length; i += 3) { const x = a[i] * k, y = a[i + 1] * k, z = a[i + 2] * k; a[i] = M[0] * x + M[1] * y + M[2] * z; a[i + 1] = M[3] * x + M[4] * y + M[5] * z; a[i + 2] = M[6] * x + M[7] * y + M[8] * z; } return a; }
export const flip = idx => { for (let t = 0; t < idx.length; t += 3) { const a = idx[t]; idx[t] = idx[t + 1]; idx[t + 1] = a; } return idx; };
export function normals({ pos, idx }) { const N = new Float32Array(pos.length); for (let t = 0; t < idx.length; t += 3) { const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const q of [a, b, c]) { N[q] += x; N[q + 1] += y; N[q + 2] += z; } } for (let i = 0; i < N.length; i += 3) { const l = Math.sqrt(N[i] ** 2 + N[i + 1] ** 2 + N[i + 2] ** 2) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; } return N; }

// Бүгдийг нэг дор: торыг метр, y-дээш болгосны дараа дуудна
export function analyse(m, tick = () => {}) {
  const { size } = bounds(m.pos, m.idx), G = surfels(m, cellFor(size), p => tick(.35 * p)); tick(.4); const bvh = buildBVH(m, p => tick(.4 + p * .4)); tick(.85); let room = null, object = null; try { room = findRoom(G); } catch { /* танигдахгүй хэлбэр */ } const face = inward(G); if (!(face > .05)) room = null;
  try { object = findObject(G, { room }); } catch { /* танигдахгүй хэлбэр */ } const main = room || object, y = main ? main.floor + (room ? Math.min(1.2, main.H * .6) : main.H / 2) : (bounds(m.pos, m.idx).lo[1] + size[1] / 2); return { G, bvh, room, object, kind: room ? 'room' : object ? 'object' : 'other', cut: y, sec: section(m, y), size };
}
/* Нэг ажил: файл (ext, buf) эсвэл бэлэн торыг (pos, idx) метр, y-дээш болгоод шинжилнэ.
   M, k: хэрэглэгч гараар эргүүлсэн / нэгж сольсон үед; glb: нэгж нь метр, y дээшээ гэсэн стандарттай */
export function job(q, say = () => () => {}) {
  const m = q.ext ? parse(q.ext, new Uint8Array(q.buf), say('Файлыг уншиж байна', 0, .4)) : clean({ pos: q.pos, idx: q.idx, col: null }); let k = q.k || 1, M = q.M || null; if (q.flip) flip(m.idx);
  if (!q.k && q.ext) k = guessUnit(bounds(m.pos, m.idx).size);
  if (!M) { orient(m.pos, upMatrix([1, 1]), k); const { size } = bounds(m.pos, m.idx), up = findUp(surfels(m, cellFor(size), say('Дээш талыг олж байна', .4, .5)), 1, q.ext === 'obj' ? 1.3 : q.ext ? 1.05 : 1.7); M = upMatrix(up); orient(m.pos, M); } else orient(m.pos, M, k);
  const r = analyse(m, say('Хана, шалыг таньж байна', .5, 1)); return { ...m, nor: q.ext ? normals(m) : null, unit: k, M, ...r };
}
export const buffers = r => [r.pos, r.idx, r.col, r.nor, r.sec, r.bvh.order, r.bvh.box].filter(Boolean).map(a => a.buffer);

// ═════════════════════════════ II. WORKER ═════════════════════════════
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) globalThis.onmessage = ({ data: q }) => {
  let last = 0; const say = (stage, a, b) => p => { const t = performance.now(); if (t - last > 50) { last = t; postMessage({ stage, p: a + (b - a) * p }); } };
  try { const r = job(q, say); r.bvh = { order: r.bvh.order, box: r.bvh.box, leaves: r.bvh.leaves }; postMessage(r, buffers(r)); } catch (e) { postMessage({ error: e instanceof ScanError ? e.code : e instanceof RangeError ? 'memory' : 'broken' }); }
};

// ═════════════════════════════ III. ДЭЛГЭЦ ═════════════════════════════
const num = (v, d) => v.toFixed(d).replace('.', ','), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const fmtLen = (m, small = false) => small && m < 1 ? num(m * 1000, m < .1 ? 1 : 0) + ' мм' : m < .995 ? num(m * 100, 1) + ' см' : num(m, 2) + ' м';   // small: 60 см-ээс жижиг биет
export const fmtArea = (v, u = 'м²') => num(v, v < 10 ? 2 : 1) + ' ' + u;
const boxLen = (o, small) => { const c = [o.L, o.W, o.H].every(v => v < .995); return v => c ? small ? num(v * 1000, 0) + ' мм' : num(v * 100, 1) + ' см' : num(v, 2) + ' м'; };
export const fmtBox = (o, small = false) => { const d = [o.L, o.W, o.H], c = d.every(v => v < .995); return d.map((v, i) => (o.kind === 'room' && [o.L === o.U.size ? o.U : o.V, o.L === o.U.size ? o.V : o.U][i]?.open || i === 2 && o.ceiling === false ? '≥ ' : '') + (c ? num(v * (small ? 1000 : 100), small ? 0 : 1) : num(v, 2))).join(' × ') + (c ? small ? ' мм' : ' см' : ' м'); };
const ERR = {
  type: 'Энэ төрлийн файлыг уншиж чадахгүй. Скан аппаасаа GLB, OBJ, PLY эсвэл STL файлаар гаргаад дахин нээнэ үү.',
  zip: 'ZIP дотор GLB, OBJ, PLY, STL файл олдсонгүй. Скан аппаасаа эдгээрийн аль нэгээр гаргана уу.',
  empty: 'Файлд гадаргуу алга. Сканаа аппдаа бүрэн боловсруулаад дахин гаргана уу.',
  points: 'Энэ файл зөвхөн цэгүүдтэй, гадаргуугүй байна. Аппаасаа гадаргуутай (mesh) хэлбэрээр гаргана уу.',
  splat: 'Энэ бол Энэ скан гадаргуугүй төрлийнх (Gaussian splat) тул хэмжиж болохгүй. Аппдаа гадаргуутай (mesh) скан хийгээд GLB файлаар гаргана уу.',
  broken: 'Файл эвдэрсэн эсвэл дутуу хуулагдсан байна. Аппаасаа дахин гаргаад нээнэ үү.',
  memory: 'Файл энэ утсанд хэт том байна. Аппынхаа гаргах тохиргооноос чанарыг нь бууруулаад дахин үзнэ үү.',
  packed: 'Энэ GLB файл шахалттай тул нээгдэхгүй. Аппаасаа шахалтгүй GLB, эсвэл OBJ, PLY, STL файлаар гаргана уу.',
  parts: 'GLTF файл дангаараа нээгдэхгүй. Хамт гарсан .bin, зургийн файлуудыг GLTF файлтай нь хамт бүгдийг нь сонгоно уу.',
  gl: 'Энэ хөтөч 3D зураг үзүүлж чадсангүй. Хөтчөө шинэчлээд дахин нээнэ үү.', net: 'Программ бүрэн татагдаагүй байна. Интернэтээ шалгаад дахин нээнэ үү.',
};
const INK = '#14171a', TAPE = '#ffd21f', RED = '#d42a20', FONT = (w, s) => `${w} ${s}px -apple-system, "Segoe UI", Roboto, system-ui, sans-serif`;
const path = (g, P, close) => { g.beginPath(); P.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); if (close) g.closePath(); };

function ui() {
  const $ = id => document.getElementById(id), work = $('work'), gl = document.createElement('canvas'), cv = $('cv'), g = cv.getContext('2d'), lp = $('loupe'), lg = lp.getContext('2d'), LP = 132, ZOOM = 2.6;
  let T, R3, scene, cam, root, sun, clip, scan = null, items = [], sel = null, draft = null, tool = 'dist', info = null, W = 1, H = 1, cx = 0, cy = 0, F = 500, dpr = 1, dirty = false, lens = null, blob = null, seq = 0, seqNo = 0, eng = null;
  const view = { top: false, p: [0, 0, 0], yaw: .6, pitch: .8, dist: 8, x: 0, z: 0, ppm: 60, rot: 0 };

  // ── мэдэгдэл, явц ──
  let tt; const toast = s => { document.querySelector('.toast')?.remove(); const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.textContent = s; document.body.append(d); clearTimeout(tt); tt = setTimeout(() => d.remove(), Math.max(2600, s.length * 65)); };
  const busy = (s, p = 0) => { $('busy').hidden = !s; if (s) { $('busyT').textContent = s; $('busyBar').style.width = Math.round(p * 100) + '%'; } };

  // ── файл нээх ──
  const engine = () => eng ||= start3().catch(e => { eng = null; throw e; });
  async function start3() {
    try { T = await import('three'); } catch { throw new ScanError('net'); } try { R3 = new T.WebGLRenderer({ canvas: gl, antialias: devicePixelRatio < 2, powerPreference: 'high-performance' }); } catch { throw new ScanError('gl'); }
    scene = new T.Scene(); cam = new T.Camera(); cam.matrixAutoUpdate = false; root = new T.Group(); root.matrixAutoUpdate = false; sun = new T.DirectionalLight(0xffffff, 1.6); scene.add(root, new T.HemisphereLight(0xffffff, 0x8d959c, 2), sun, sun.target); clip = new T.Plane(new T.Vector3(0, -1, 0), 0); gl.addEventListener('webglcontextrestored', redraw);
  }
  const read = async f => { if (f.size < 2e7 || !f.stream) return f.arrayBuffer(); const b = new Uint8Array(f.size), r = f.stream().getReader(); let n = 0; for (;;) { const { done, value } = await r.read(); if (done) return b.buffer; b.set(value, n); n += value.length; busy('Файлыг уншиж байна', .1 * n / f.size); } };
  // Тооцоог тусдаа урсгалд хийнэ; дуусмагц нь хааж санах ойг нь суллана
  const call = (q, give = []) => new Promise((ok, no) => { const w = new Worker(new URL('skan.js', import.meta.url), { type: 'module' }); w.onmessage = ({ data: r }) => { if (r.stage) return busy(r.stage, .1 + .9 * r.p); w.terminate(); r.error ? no(new ScanError(r.error)) : ok(r); }; w.onerror = e => { e.preventDefault(); w.terminate(); no(new ScanError(e.message ? 'memory' : 'net')); }; w.postMessage(q, give); });
  const extOf = f => /\.([a-z0-9]+)$/i.exec(f.name)?.[1].toLowerCase() || '', MESH = ['glb', 'gltf', 'obj', 'ply', 'stl'];
  // Зарим апп OBJ-ийг ZIP болгож өгдөг: дотроос нь скан файлыг гаргаж авна
  async function unzip(f) {
    const b = await f.arrayBuffer(), v = new DataView(b), u16 = o => v.getUint16(o, true), u32 = o => v.getUint32(o, true); let e = b.byteLength - 22; while (e >= 0 && u32(e) !== 0x06054b50) e--; if (e < 0) throw new ScanError('broken'); const out = [];
    for (let i = 0, p = u32(e + 16); i < u16(e + 10); i++, p += 46 + u16(p + 28) + u16(p + 30) + u16(p + 32)) { const name = new TextDecoder().decode(new Uint8Array(b, p + 46, u16(p + 28))).split('/').pop(), at = u32(p + 42), data = at + 30 + u16(at + 26) + u16(at + 28), raw = new Blob([new Uint8Array(b, data, u32(p + 20))]); if (!name || name.startsWith('.')) continue; if (u16(p + 10) === 0) out.push(new File([raw], name)); else if (u16(p + 10) === 8 && /\.(glb|gltf|bin|obj|ply|stl|jpe?g|png)$/i.test(name)) out.push(new File([await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob()], name)); }
    return out;
  }
  async function open(files, label) {
    if (!files.length) return; const my = ++seq; work.hidden = false; $('home').hidden = true; busy('Файлыг нээж байна'); $('hint').textContent = '';
    try {
      if (extOf(files[0]) === 'zip') { files = await unzip(files[0]); if (!files.some(f => MESH.includes(extOf(f)))) throw new ScanError('zip'); }
      const f = MESH.map(x => files.find(q => extOf(q) === x)).find(Boolean); if (!f) throw new ScanError('type'); if (!f.size) throw new ScanError('broken'); const ext = extOf(f), [next] = await Promise.all([ext === 'glb' || ext === 'gltf' ? openGLTF(files, f) : openMesh(f, ext), engine()]); if (my !== seq) return dispose(next.obj); mount(next, label || f.name);
    } catch (e) { if (my !== seq) return; if (!(e instanceof ScanError)) console.warn(e); busy(''); if (scan) refresh(); else goHome(); toast(ERR[e.code] || ERR.broken); }
  }
  async function openMesh(f, ext) { const buf = await read(f), r = await call({ ext, buf }, [buf]); await engine(); const o = new T.BufferGeometry(); o.setAttribute('position', new T.BufferAttribute(r.pos, 3)); o.setAttribute('normal', new T.BufferAttribute(r.nor, 3)); if (r.col) o.setAttribute('color', new T.BufferAttribute(r.col, 4, true)); o.setIndex(new T.BufferAttribute(r.idx, 1)); return { obj: new T.Mesh(o, skin({ colors: !!r.col, srgb: true })), r, own: true }; }
  // Скан зураг өөрөө сүүдэртэй тул гэрэл нэмэхгүй; өнгөгүй торыг гэрэлтүүлж зурна
  const skin = ({ map = null, colors = false, srgb = false, color = 0xdad6cd }) => { const m = map || colors ? new T.MeshBasicMaterial({ map, vertexColors: colors }) : new T.MeshLambertMaterial({ color }); if (srgb && colors) m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = pow(vColor.rgb, vec3(2.2));'); }; return m; };
  async function openGLTF(files, f) {
    const buf = await read(f); await engine(); let json; try { const v = new DataView(buf); json = JSON.parse(new TextDecoder().decode(v.getUint32(0, true) === 0x46546C67 ? new Uint8Array(buf, 20, v.getUint32(12, true)) : buf)); } catch { throw new ScanError('broken'); }
    const urls = new Map(files.map(q => [q.name.toLowerCase(), URL.createObjectURL(q)])), has = u => urls.has(decodeURIComponent(u).split('/').pop().toLowerCase()), ext = json.extensionsUsed || []; if (ext.includes('KHR_draco_mesh_compression') || ext.includes('EXT_meshopt_compression')) throw new ScanError('packed'); if ((json.buffers || []).some(b => b.uri && !b.uri.startsWith('data:') && !has(b.uri))) throw new ScanError('parts');
    let L; try { const { GLTFLoader } = await import('./vendor/GLTFLoader.min.js'), man = new T.LoadingManager(); man.setURLModifier(u => /^(data|blob):/.test(u) ? u : urls.get(decodeURIComponent(u).split('/').pop().toLowerCase()) || 'data:,'); L = new GLTFLoader(man); L.register(() => ({ name: 'KHR_texture_basisu', loadTexture: i => json.textures?.[i]?.extensions?.KHR_texture_basisu ? Promise.resolve(null) : null }));
    } catch { throw new ScanError('net'); }
    busy('Файлыг задалж байна', .05); let s; try { s = (await L.parseAsync(buf, '')).scene; } catch (e) { console.warn(e); throw new ScanError('broken'); } finally { for (const u of urls.values()) URL.revokeObjectURL(u); }
    const m = flatten(s), r = await call(m, [m.pos.buffer, m.idx.buffer]), seen = new Map(); s.traverse(o => { if (!o.isMesh) { if (o.isPoints || o.isLine) o.visible = false; return; } const a = [o.material].flat()[0], map = a.map || a.emissiveMap || null, key = a.uuid + !!o.geometry.attributes.color; if (!seen.has(key)) seen.set(key, skin({ map, colors: !!o.geometry.attributes.color, color: a.color })); o.material = seen.get(key); }); shrink([...seen.values()].map(q => q.map).filter(Boolean)); return { obj: s, r };
  }
  // Зургууд нь нийлээд утасны санах ойд багтахгүй бол жижигрүүлнэ
  function shrink(maps) { const all = [...new Set(maps)], px = all.reduce((s, t) => s + (t.image?.width || 0) * (t.image?.height || 0), 0), k = Math.min(1, Math.sqrt(5e7 / (px || 1))); for (const t of all) { const w = t.image?.width || 0, h = t.image?.height || 0, q = Math.min(k, 4096 / Math.max(w, h, 1)); if (q >= 1) continue; const c = document.createElement('canvas'); c.width = Math.max(1, w * q); c.height = Math.max(1, h * q); c.getContext('2d').drawImage(t.image, 0, 0, c.width, c.height); t.image.close?.(); t.image = c; t.needsUpdate = true; } }
  function flatten(s) {
    s.updateMatrixWorld(true); const M = []; let nv = 0, nt = 0, pts = 0; s.traverse(o => { if (o.isPoints) pts++; const p = o.isMesh && o.geometry.attributes.position; if (!p) return; const i = o.geometry.index, n = Math.floor((i ? i.count : p.count) / 3) * 3; M.push({ o, p, i, n, at: nv }); nv += p.count; nt += n; }); if (!nt) throw new ScanError(pts ? 'points' : 'empty'); const pos = new Float32Array(nv * 3), idx = new Uint32Array(nt); let k = 0;
    for (const { o, p, i, n, at } of M) { const e = o.matrixWorld.elements, neg = o.matrixWorld.determinant() < 0; for (let v = 0, q = at * 3; v < p.count; v++, q += 3) { const x = p.getX(v), y = p.getY(v), z = p.getZ(v); pos[q] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[q + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[q + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; } for (let t = 0; t < n; t += 3) { const a = i ? i.getX(t) : t, b = i ? i.getX(t + 1) : t + 1, c = i ? i.getX(t + 2) : t + 2; idx[k++] = at + a; idx[k++] = at + (neg ? c : b); idx[k++] = at + (neg ? b : c); } } return { pos, idx };
  }
  const dispose = o => o?.traverse(q => { if (!q.isMesh) return; q.geometry.dispose(); for (const m of [q.material].flat()) { m.map?.dispose(); m.dispose(); } });
  const matrix = (M, k) => new T.Matrix4().set(M[0] * k, M[1] * k, M[2] * k, 0, M[3] * k, M[4] * k, M[5] * k, 0, M[6] * k, M[7] * k, M[8] * k, 0, 0, 0, 0, 1);
  function mount({ obj, r, own }, name) {
    dispose(root.children[0]); root.clear(); root.add(obj); root.matrix.copy(own ? new T.Matrix4() : matrix(r.M, r.unit)); root.matrixWorldNeedsUpdate = true; items = []; draft = sel = null; seqNo = 0; adopt(r); scan.name = name; scan.flipped = false; scan.fix = 1; $('fName').textContent = name; $('bBackTo').hidden = false; tool = info ? 'room' : 'dist'; view.top = false; busy(''); refresh(); layout(); fit(); cv.focus({ preventScroll: true });
  }
  function adopt(r) { const { name, flipped, fix } = scan || {}; scan = { ...r, name, flipped, fix, B: { pos: r.pos, idx: r.idx, ...r.bvh }, small: Math.max(...r.size) < .6, path: null }; info = r.room || r.object; clip.constant = r.cut; $('tRoom').textContent = r.kind === 'object' ? 'Биет' : 'Өрөө'; }
  // Нэгж, эргэлт, тал сольсны дараа дахин шинжилнэ
  async function again({ M = [1, 0, 0, 0, 1, 0, 0, 0, 1], k = 1, flip = false, fix = false }) {
    document.querySelectorAll('dialog[open]').forEach(d => d.close()); busy('Дахин тооцож байна'); const unit = fix ? scan.unit : scan.unit * k; try { const r = await call({ pos: scan.pos, idx: scan.idx, M, k, flip }); r.unit = unit; root.matrix.premultiply(matrix(M, k)); root.matrixWorldNeedsUpdate = true; adopt(r); if (flip) scan.flipped = !scan.flipped; root.traverse(o => { if (o.isMesh) o.material.side = scan.flipped ? T.BackSide : T.FrontSide; }); const move = q => { q.a = orient([...q.a], M, k); q.b = orient([...q.b], M, k); if (q.dist) q.dist *= k; if (q.n) q.n = orient([...q.n], M); }; for (const i of items) { move(i); if (i.r) { for (const e of i.keys) move(i.r[e]); Object.assign(i, ends(i.r[i.keys[i.k]])); } } draft = null; if (!info && tool === 'room') tool = 'dist'; busy(''); if (fix) { scan.fix *= k; if (Math.abs(scan.fix - 1) < 1e-6) scan.fix = 1; view.p = view.p.map(v => v * k); view.dist *= k; view.x *= k; view.z *= k; view.ppm /= k; } refresh(); layout(); if (!fix) fit(); return true; } catch (e) { busy(''); toast(ERR[e.code] || ERR.broken); }
  }

  // ── харах өнцөг ── 3D: p цэгийг тойрно; дээрээс (план): 1 м = ppm пиксел, rot эргэлттэй
  const basis = () => { if (view.top) { const c = Math.cos(view.rot), s = Math.sin(view.rot); return { r: [c, 0, s], u: [s, 0, -c], b: [0, 1, 0] }; } const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch); return { r: [cy, 0, -sy], u: [-sy * sp, cp, -cy * sp], b: [sy * cp, sp, cy * cp] }; };
  const eye = (q = basis()) => view.top ? [view.x, scan.cut, view.z] : add(view.p, q.b, view.dist);
  // Ертөнцийн цэг → дэлгэцийн [x, y]; depth(p) < NEAR бол камерын ард
  const NEAR = .04, look = () => { const q = basis(), e = eye(q), top = view.top, k = top ? view.ppm : F, depth = p => top ? 1 : -dot(sub(p, e), q.b), P = p => { const d = sub(p, e), z = top ? 1 : Math.max(1e-4, -dot(d, q.b)); return [cx + k * dot(d, q.r) / z, cy - k * dot(d, q.u) / z]; }; P.depth = depth; P.scale = p => k / Math.max(NEAR, depth(p)); P.eye = e; return P; };
  const ray = (x, y) => { const q = basis(), e = eye(q); if (view.top) return { o: add(add(e, q.r, (x - cx) / view.ppm), q.u, (cy - y) / view.ppm), d: [0, -1, 0] }; return { o: e, d: unit(add(add(q.b.map(v => -v), q.r, (x - cx) / F), q.u, (cy - y) / F)) }; };
  // Камерыг three.js-д өгнө: дэлгэцийн [x0…x1] × [y0…y1] хэсгийг зурна (томруулагч ч үүгээр)
  function aim3(x0, y0, x1, y1) { const q = basis(), far = Math.max(...scan.size) * 4 + view.dist, e = view.top ? [view.x, scan.cut + 50, view.z] : eye(q), k = view.top ? 1 / view.ppm : NEAR / F, M = view.top ? 'makeOrthographic' : 'makePerspective'; cam.projectionMatrix[M]((x0 - cx) * k, (x1 - cx) * k, (cy - y0) * k, (cy - y1) * k, view.top ? .1 : NEAR, view.top ? 50 + scan.size[1] + 5 : far); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.matrix.makeBasis(new T.Vector3(...q.r), new T.Vector3(...q.u), new T.Vector3(...q.b)).setPosition(...e); cam.matrixWorldNeedsUpdate = true; sun.position.set(...add(e, q.u, 1)); sun.target.position.set(...add(e, q.b, -5)); }
  function layout() { const r = work.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height); dpr = Math.min(devicePixelRatio || 1, 3); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); lp.width = lp.height = LP * dpr; if (R3) { R3.setPixelRatio(scan?.idx.length > 1.5e6 ? Math.min(dpr, 2) : dpr); R3.setSize(W, H, false); } F = .86 * Math.sqrt(W * H); free(); redraw(); }
  // Товч, самбараас сул үлдсэн талбай: загварыг түүний голд байрлуулна
  let area = [0, 0, 1, 1]; function free() { const t = $('hint').getBoundingClientRect(), b = ($('read').hidden ? document.querySelector('.bot') : $('read')).getBoundingClientRect(), o = work.getBoundingClientRect(); area = [14, (t.bottom || 100) - o.top + 12, W - 14, Math.max((b.top || H - 80) - o.top - 14, (t.bottom || 100) + 80)]; cx = W / 2; cy = (area[1] + area[3]) / 2; }
  const boxOf = () => { const { lo, hi } = bounds(scan.pos, scan.idx), o = info; if (!o) return [lo, hi].flatMap(a => [lo, hi].flatMap(b => [lo, hi].map(c => [a[0], b[1], c[2]]))); return o.poly.flatMap(p => [[p[0], o.floor, p[1]], [p[0], o.floor + o.H, p[1]]]); };
  function fit() {
    if (!scan) return; free(); const P = boxOf(), n = P.length, c = P.reduce((s, p) => add(s, p, 1 / n), [0, 0, 0]), hw = (area[2] - area[0]) / 2 - (info ? 34 : 6), hh = (area[3] - area[1]) / 2 - (info ? 30 : 6);
    if (view.top) { const yaw = info?.yaw ?? 0, t = turn(yaw), U = P.map(t.u), V = P.map(t.v), du = Math.max(...U) - Math.min(...U), dv = Math.max(...V) - Math.min(...V), tall = hh > hw === dv > du; view.rot = tall ? yaw : yaw - Math.PI / 2; const [a, b] = tall ? [du, dv] : [dv, du], m = t.back((Math.max(...U) + Math.min(...U)) / 2, (Math.max(...V) + Math.min(...V)) / 2); view.x = m[0]; view.z = m[1]; view.ppm = Math.min((hw - 14) * 2 / a, (hh - 14) * 2 / b); return redraw(); }
    const room = scan.kind === 'room', o = info; view.pitch = room ? .92 : .5; if (o) { const long = o.kind === 'room' ? o.L === o.U.size : Math.hypot(o.poly[1][0] - o.poly[0][0], o.poly[1][1] - o.poly[0][1]) >= o.L - 1e-6; view.yaw = -(o.yaw + (long ? 0 : Math.PI / 2)) + (W < H ? (room ? 1.05 : .62) : .5); } else view.yaw = .6;
    if (room && scan.room) { const T = scan.G, R = scan.room, best = [0, 1, 2, 3].map(k => { const y = view.yaw + k * Math.PI / 2, d = [Math.sin(y), Math.cos(y)]; let v = 0; for (let i = 0; i < T.p.length; i++) { const p = T.p[i], n = T.n[i], h = p[1] - R.floor; if (h < .1 || h > 2.2 || Math.abs(n[1]) > .4 || !inPoly(R.poly, p[0], p[2])) continue; const f = n[0] * d[0] + n[2] * d[1]; if (f > 0 && R.walls.every(w => { const e = [w.b[0] - w.a[0], w.b[1] - w.a[1]]; return Math.abs((p[0] - w.a[0]) * e[1] - (p[2] - w.a[1]) * e[0]) / (w.len || 1) > .12; })) v += f * T.a[i]; } return v; }); view.yaw += best.indexOf(Math.max(...best)) * Math.PI / 2; }
    view.p = c; const q = basis(); view.dist = Math.max(.2, ...P.map(p => { const d = sub(p, c), z = dot(d, q.b); return z + Math.max(F * Math.abs(dot(d, q.r)) / hw, F * Math.abs(dot(d, q.u)) / hh); })); redraw();
  }

  // ── гадаргуу дээр онох ──
  // Захын ирмэг дээр дарахад туяа хажуугаар нь өнгөрч ардын хананд тусдаг: near пикселийн доторх урд талын гадаргууг эхэлж авна. Нүхэн дээр дарвал хажууг нь үзнэ
  function pick(x, y, near = 10) {
    const cast = (dx, dy) => { const { o, d } = ray(x + dx, y + dy); return raycast(scan.B, o, d); }, ring = r => Array.from({ length: 8 }, (_, i) => cast(r * Math.cos(i * Math.PI / 4), r * Math.sin(i * Math.PI / 4))).filter(Boolean).sort((p, q) => p.t - q.t), h = cast(0, 0), c = scan.G.cell;
    for (const r of [near * .4, near * .7, near]) { const R = ring(r); if (!h) { if (R.length) return R[0]; continue; } const f = R.find(q => { const d = sub(q.p, h.p), l = len(d); return q.t < h.t - c * .5 && l > c && dot(h.n, d) > l * .3; }); if (f) return f; } return h || ring(near * 2)[0] || null;
  }
  // Дарсан газрыг нарийсгана: ирмэг, булан ойрхон бол тэр дээр нь → { p, n, type }
  function aim(x, y, near) {
    if (view.top) return aimTop(x, y); const h = pick(x, y, near); if (!h) return null; const dir = ray(x, y).d, P = look(), px = 1 / P.scale(h.p), s = scan.G.cell; return { hit: h, ...snap(scan.B, h, P.eye, { r: clamp(30 * px, s * .95, s * 2.6), reach: clamp(14 * px, s * .3, s * 1.6), tol: clamp(s * .13, .003, .014), dir }) };
  }
  // Дээрээс харахад: хананы огтлолын шугамд наалдана, эс бөгөөс шал, тавилга дээрх цэг. Бүх цэг нэг өндөрт байх тул зай нь хэвтээ
  function aimTop(x, y) {
    const { o } = ray(x, y), S = scan.sec, lim = 18 / view.ppm; let best = lim, q = null; for (let i = 0; i < S.length; i += 4) { const ax = S[i], az = S[i + 1], bx = S[i + 2] - ax, bz = S[i + 3] - az, t = clamp(((o[0] - ax) * bx + (o[2] - az) * bz) / (bx * bx + bz * bz || 1), 0, 1), e = Math.hypot(ax + bx * t - o[0], az + bz * t - o[2]); if (e < best) { best = e; q = [ax + bx * t, scan.cut, az + bz * t]; } }
    for (const r of info?.rooms || (info ? [info] : [])) for (const c of r.poly) if (r.kind === 'room' && Math.hypot(c[0] - o[0], c[1] - o[2]) < lim) return { p: [c[0], scan.cut, c[1]], n: null, type: 'corner' };
    if (!q) { const h = raycast(scan.B, o, [0, -1, 0]); return { p: [o[0], scan.cut, o[2]], n: null, type: h ? 'floor' : 'raw' }; } const s = scan.G.cell, A = patch(scan.B, q, s * .9), n = unit(A.n.reduce((v, m, i) => add(v, m, A.w[i]), [0, 0, 0])), r = snap(scan.B, { p: q, n }, add(q, n), { r: s * 2.2, reach: clamp(14 / view.ppm, s * .3, s * 1.6), tol: clamp(s * .13, .003, .014) }); return { p: [r.p[0], scan.cut, r.p[2]], n: r.n, type: r.type, hit: { p: q, n } };
  }

  // ── хэмжээ ──
  const wallTitle = (k, r) => k === 'up' ? 'Шалнаас дээш өндөр' : k === 'back' ? 'Хоёр талын хооронд' : r.flat ? 'Шал, таазны хооронд' : 'Хана хооронд', wallAlt = (k, r) => k === 'up' ? 'Шалнаас дээш' : k === 'back' ? 'Ар тал хүртэл' : r.flat ? r.n[1] > 0 ? 'Тааз хүртэл' : 'Шал хүртэл' : 'Өмнөх гадаргуу хүртэл';
  function wallFrom(x, y) {
    const q = view.top ? aimTop(x, y) : { hit: pick(x, y) }; if (!q?.hit) return toast(view.top ? 'Ханын хар шугаман дээр дарна уу.' : 'Энд гадаргуу алга. Скан дээр дарна уу.'), null; const h = q.hit, from = view.top ? add(h.p, h.n) : look().eye, r = across(scan.B, scan.G, h, from, { room: scan.room, floor: (scan.room || scan.object)?.floor ?? null });
    const keys = (r.up ? ['up', 'front', 'back'] : scan.kind === 'object' ? ['back', 'front'] : ['front', 'back']).filter(k => r[k]); if (!keys.length) return toast('Эсрэг талын параллель гадаргуу олдсонгүй. «Зай» хэрэгслээр хоёр цэг заана уу.'), null; return { type: 'wall', r, keys, k: 0, ...ends(r[keys[0]]) };
  }
  const ends = m => ({ a: m.a, b: m.b, dist: m.dist, skew: m.skew, n: m.n, flat: m.flat });
  const put = it => { it.id = ++seqNo; it.name = it.type === 'dist' ? `Зай ${it.id}` : `${wallTitle(it.keys[0], it)} ${it.id}`; items.push(it); sel = it; return it; }, value = it => it.type === 'dist' ? len(sub(it.a, it.b)) : it.dist;
  function tap(x, y) {
    if (tool === 'room') return pickRoom(x, y);
    if (tool === 'wall') { const it = wallFrom(x, y); if (it) { put(it); refresh(); } return; }
    const q = aim(x, y); if (!q) return toast('Энд гадаргуу алга. Скан дээр дарна уу.'); if (!draft) { draft = q.p; sel = null; } else { put({ type: 'dist', a: draft, b: q.p }); draft = null; } refresh();
  }
  // «Өрөө»: олон өрөөтэй сканд дарсан өрөөгөө, олон биеттэй сканд дарсан биетээ сонгоно
  function pickRoom(x, y) {
    const { o, d } = ray(x, y), h = raycast(scan.B, o, d); if (!h) return; const at = [h.p[0], h.p[2]], next = scan.room ? scan.room.rooms.find(r => inPoly(r.poly, ...at)) : h.p[1] > scan.object.floor + .05 && findObject(scan.G, { at }); if (next && next !== info) { info = next; refresh(); }
  }

  // ── зурах ──
  const outline = (g, pts, w, c) => { path(g, pts); g.lineJoin = g.lineCap = 'round'; g.lineWidth = w + 2.4; g.strokeStyle = 'rgba(20,23,26,.6)'; g.stroke(); g.lineWidth = w; g.strokeStyle = c; g.stroke(); };
  const dotAt = (g, p, r = 6) => { g.beginPath(); g.arc(p[0], p[1], r + 2.4, 0, 7); g.fillStyle = '#fff'; g.fill(); g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fillStyle = RED; g.fill(); };
  // Камерын ард орсон хэсгийг тайрна → [t0, t1] эсвэл null
  const visible = (P, A, B) => { const a = P.depth(A) - NEAR, b = P.depth(B) - NEAR; return a <= 0 && b <= 0 ? null : [a > 0 ? 0 : a / (a - b) + 1e-4, b > 0 ? 1 : a / (a - b) - 1e-4]; };
  const line3 = (g, P, A, B, w, c, dash) => { const t = visible(P, A, B); if (!t) return; const d = sub(B, A); if (dash) g.setLineDash(dash); outline(g, [P(add(A, d, t[0])), P(add(A, d, t[1]))], w, c); g.setLineDash([]); };
  // Жинхэнэ шар метр: A–B шулуун дагуу хуваарьтай зурвас. away: зурвас энэ цэгээс холдсон талд гарна. Нэгж м, хуваарийн тоо см-ээр
  function tape(g, P, A, B, away, box) {
    const L = len(sub(B, A)), v = L > 1e-4 && visible(P, A, B); if (!v) return null; const D = sub(B, A), at = t => P(add(A, D, t)), a = at(v[0]), b = at(v[1]), sx = b[0] - a[0], sy = b[1] - a[1], sl = Math.hypot(sx, sy); if (sl < 3) return null;
    let n = [sy / sl, -sx / sl]; const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], out = away ? n[0] * (m[0] - away[0]) + n[1] * (m[1] - away[1]) : Math.abs(sx) > Math.abs(sy) ? -n[1] : n[0]; if (out < 0) n = [-n[0], -n[1]]; const w = 24, q = (t, k) => { const p = at(t); return [p[0] + n[0] * w * k, p[1] + n[1] * w * k]; };
    path(g, [q(v[0], 0), q(v[1], 0), q(v[1], 1), q(v[0], 1)], true); g.fillStyle = 'rgba(255,210,31,.95)'; g.fill(); g.lineJoin = 'miter'; g.lineCap = 'butt'; g.lineWidth = 1.1; g.strokeStyle = INK; g.stroke();
    const slope = t => { const p = at(clamp(t, v[0], v[1] - .01)), r = at(clamp(t, v[0], v[1] - .01) + .01); return Math.hypot(r[0] - p[0], r[1] - p[1]) / (.01 * L); }, px = Math.min(slope(v[0]), slope(v[1])), S = [.001, .005, .01, .05, .1, .5, 1, 5, 10, 50], mi = S.find(s => s * px >= 4.4) || 50, md = S[S.indexOf(mi) + 1] || 100, mj = S.find(s => s >= Math.max(.01, md) && s * px >= 26) || 100, is = (t, s) => Math.abs(t / s - Math.round(t / s)) < 1e-4; g.lineWidth = .95; g.beginPath();
    for (let i = Math.max(1, Math.ceil(v[0] * L / mi)), c = 0; i * mi < v[1] * L - 1e-6 && c < 1200; i++, c++) { const t = i * mi, p = q(t / L, 0), r = q(t / L, is(t, mj) ? .52 : is(t, md) ? .4 : .25); g.moveTo(p[0], p[1]); g.lineTo(r[0], r[1]); } g.stroke();
    let an = Math.atan2(sy, sx); if (an > Math.PI / 2 || an <= -Math.PI / 2) an += Math.PI; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = FONT(700, 11);
    for (let i = Math.max(1, Math.ceil(v[0] * L / mj)), c = 0; i * mj < v[1] * L - 6 / px && c < 60; i++, c++) { const t = i * mj, p = q(t / L, .75); g.save(); g.translate(p[0], p[1]); g.rotate(an); g.fillStyle = is(t, .1) ? RED : INK; g.fillText(mj >= 1 ? `${Math.round(t)} м` : String(Math.round(t * 100)), 0, 0); g.restore(); }
    if (v[0] === 0) { const e = [-sx / sl * 3.4, -sy / sl * 3.4], h = k => { const p = q(0, k); return [p, [p[0] + e[0], p[1] + e[1]]]; }, [p0, p1] = h(-.18), [r0, r1] = h(1.06); path(g, [p0, r0, r1, p1], true); g.fillStyle = '#aeb7be'; g.fill(); g.lineWidth = .9; g.stroke(); }                                  // үзүүрийн дэгээ
    if (box) for (let i = 0, k = Math.min(60, Math.ceil(sl / 22)); i <= k; i++) box.used.push([a[0] + sx * i / k + n[0] * w / 2, a[1] + sy * i / k + n[1] * w / 2, 21, 21]); return { a, b, c: [m[0] + n[0] * w, m[1] + n[1] * w, n[0], n[1]] };
  }
  // Бичвэрүүд: бие биеэ, зурвасыг дарахгүй хамгийн ойрын сул байранд
  function labels(g, box) {
    for (const [t, [x, y, nx = 0, ny = 0], hot = true] of box.later) {
      const s = hot ? 15.5 : 13; g.font = FONT(750, s); const w = g.measureText(t).width + 16, h = s + 10.5, fx = (v, m, k, a = 0) => clamp(v, a + k / 2 + 4, m - k / 2 - 4), x0 = x + nx * (w / 2 + 7), y0 = y + ny * (h / 2 + 7), hit = (u, v) => box.used.reduce((q, r) => q + Math.max(0, (r[2] + w) / 2 + 2 - Math.abs(r[0] - u)) * Math.max(0, (r[3] + h) / 2 + 2 - Math.abs(r[1] - v)) * (r[4] || 1), 0); let best = Infinity, X = x0, Y = y0;
      for (let i = 0; i < 61 && best > 0; i++) { const q = Math.ceil(i / 12), c = i * Math.PI / 6 + (q % 2) * .26, u = fx(x0 + Math.cos(c) * q * (w * .3 + 8), box.x1, w, box.x0), v = fx(y0 + Math.sin(c) * q * (h * .55 + 2), box.y1, h, box.y0), e = hit(u, v); if (e < best * .7) { best = e; X = u; Y = v; } } if (!hot && best > 60) continue;
      box.used.push([X, Y, w, h, 4]); g.fillStyle = INK; g.beginPath(); g.roundRect(X - w / 2, Y - h / 2, w, h, 7); g.fill(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = TAPE; g.fillText(t, X, Y + .5);
    }
  }
  function paint(g, P, box) {
    const top = view.top, c = info && (() => { const o = info, n = o.poly.length, y = top ? scan.cut : o.floor + o.H * .5; return P([o.poly.reduce((s, p) => s + p[0], 0) / n, y, o.poly.reduce((s, p) => s + p[1], 0) / n]); })();
    if (top) { scan.path ||= (() => { const p = new Path2D(), S = scan.sec; for (let i = 0; i < S.length; i += 4) { p.moveTo(S[i], S[i + 1]); p.lineTo(S[i + 2], S[i + 3]); } return p; })(); const o = P([0, 0, 0]), a = P([1, 0, 0]), b = P([0, 0, 1]), k = Math.hypot(a[0] - o[0], a[1] - o[1]); g.save(); g.fillStyle = 'rgba(247,248,249,.42)'; g.fillRect(0, 0, 1e4, 1e4); if (info?.kind === 'room') { path(g, info.poly.map(p => P([p[0], scan.cut, p[1]])), true); g.lineWidth = 1.4; g.strokeStyle = '#7d8890'; g.stroke(); } g.transform(a[0] - o[0], a[1] - o[1], b[0] - o[0], b[1] - o[1], o[0], o[1]); g.lineCap = 'round'; g.lineWidth = 3.4 / k; g.strokeStyle = INK; g.stroke(scan.path); g.restore(); }
    if (tool === 'room' && info) drawInfo(g, P, box, c);
    const say = (it, r) => r && box?.later.push([fmtLen(value(it), scan.small), r.c, it === sel]);
    for (const it of [...items.filter(i => i !== sel), ...(sel ? [sel] : [])]) {
      if (it === sel && it.type === 'dist' && !top) { const k = [it.b[0], it.a[1], it.b[2]], h = len(sub(k, it.a)), v = Math.abs(it.b[1] - it.a[1]), m = value(it) * .08; if (h > m && v > m) { line3(g, P, it.a, k, 1.6, '#fff', [5, 5]); line3(g, P, k, it.b, 1.6, '#fff', [5, 5]); } }                                  // хэвтээ, босоо задаргаа
      const r = tape(g, P, it.a, it.b, null, box); say(it, r); if (r && box) { dotAt(g, P(it.a), it === sel ? 6 : 4); dotAt(g, P(it.b), it === sel ? 6 : 4); }
    }
    if (draft && P.depth(draft) > NEAR) dotAt(g, P(draft)); if (box) labels(g, box);
  }
  // Өрөө, биетийн хүрээ ба урт, өргөн, өндрийн зурвас
  function drawInfo(g, P, box, c) {
    const o = info, y0 = view.top ? scan.cut : o.floor, y1 = o.floor + o.H, at = (p, y) => [p[0], y, p[1]], n = o.poly.length, big = o.kind === 'room' ? (() => { const t = turn(o.yaw), [a, b] = o.U.range, [d, e] = o.V.range; return [[a, d], [b, d], [b, e], [a, e]].map(q => t.back(...q)); })() : o.poly;
    for (let i = 0; i < n; i++) { if (view.top && o.kind === 'room') break; const p = o.poly[i], q = o.poly[(i + 1) % n]; line3(g, P, at(p, y0), at(q, y0), 1.6, '#fff'); if (!view.top) { line3(g, P, at(p, y1), at(q, y1), 1.2, 'rgba(255,255,255,.75)'); line3(g, P, at(p, y0), at(p, y1), 1.2, 'rgba(255,255,255,.75)'); } }
    // хамгийн ойрын булангаас гарсан хоёр ирмэг дээр урт, өргөн; үзүүрт нь өндөр
    const near = big.map((p, i) => [view.top ? P(at(p, y0))[1] * 2 + P(at(p, y0))[0] : -P.depth(at(p, y0)), i]).sort((a, b) => b[0] - a[0])[0][1], C0 = big[near], C1 = big[(near + 1) % 4], C2 = big[(near + 3) % 4], put = (A, B) => { const r = tape(g, P, A, B, c, box); if (r && box) box.later.push([boxLen(o, scan.small)(len(sub(A, B))), r.c]); }; put(at(C1, y0), at(C0, y0)); put(at(C0, y0), at(C2, y0));
    if (!view.top) { const s = p => Math.abs(P(at(p, y0))[0] - c[0]), e = s(C1) > s(C2) ? C1 : C2; put(at(e, y0), at(e, y1)); }
    else if (o.kind === 'room' && n > 4 && box) o.walls.forEach(w => { const a = P(at(w.a, y0)), b = P(at(w.b, y0)), l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > 44 && Math.abs(w.len - o.L) > .03 && Math.abs(w.len - o.W) > .03) { let q = [(b[1] - a[1]) / l, (a[0] - b[0]) / l]; const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; const t = [m[0] + q[0] * 9, m[1] + q[1] * 9], z = ray(...t).o; if (inPoly(o.poly, z[0], z[2])) q = [-q[0], -q[1]]; box.later.push([fmtLen(w.len), [m[0], m[1], q[0], q[1]], false]); } });
  }
  const redraw = () => { if (!dirty) { dirty = true; requestAnimationFrame(draw); } };
  // 3D-г DOM-д ороогүй canvas дээр зураад нэг дэлгэцэнд хуулна: хэмжээсийн зурвастай яг зэрэг харагдана (WebKit дэлгэц эргэхэд 3D давхаргыг алддаг)
  function draw() {
    dirty = false; if (!scan || work.hidden) return; work.classList.toggle('plan', view.top); R3.clippingPlanes = view.top ? [clip] : []; R3.setClearColor(view.top ? 0xf7f8f9 : 0x262c32); const P = look();
    if (lens) { const { x, y, type } = lens, s = LP / ZOOM / 2, pr = R3.getPixelRatio(); R3.setScissorTest(true); R3.setViewport(0, 0, LP, LP); R3.setScissor(0, 0, LP, LP); aim3(x - s, y - s, x + s, y + s); R3.render(scene, cam); R3.setScissorTest(false); lg.setTransform(1, 0, 0, 1, 0, 0); lg.drawImage(gl, 0, gl.height - LP * pr, LP * pr, LP * pr, 0, 0, lp.width, lp.height); lg.setTransform(dpr, 0, 0, dpr, 0, 0); const Q = p => { const q = P(p); return [(q[0] - x) * ZOOM + LP / 2, (q[1] - y) * ZOOM + LP / 2]; }; Q.depth = P.depth; paint(lg, Q, null);
      const c = LP / 2, col = type === 'corner' || type === 'edge' ? RED : '#fff'; for (const [w, k] of [[3.4, INK], [1.6, col]]) { lg.lineWidth = w; lg.strokeStyle = k; lg.beginPath(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { lg.moveTo(c + dx * 5, c + dy * 5); lg.lineTo(c + dx * 24, c + dy * 24); } lg.stroke(); } lg.beginPath(); lg.arc(c, c, 2, 0, 7); lg.fillStyle = col; lg.fill();
      if (type === 'corner' || type === 'edge') { const t = type === 'corner' ? 'булан' : 'ирмэг'; lg.font = FONT(700, 13); const w = lg.measureText(t).width + 14; lg.fillStyle = INK; lg.beginPath(); lg.roundRect(c - w / 2, LP - 32, w, 21, 6); lg.fill(); lg.fillStyle = TAPE; lg.textAlign = 'center'; lg.textBaseline = 'middle'; lg.fillText(t, c, LP - 21); } }
    R3.setViewport(0, 0, W, H); aim3(0, 0, W, H); R3.render(scene, cam); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(gl, 0, 0, cv.width, cv.height); g.setTransform(dpr, 0, 0, dpr, 0, 0); paint(g, P, { x0: 4, y0: area[1] - 6, x1: W - 4, y1: H - 84, used: [], later: [] });
  }

  // ── самбар, заавар ──
  const HINT = { dist: () => draft ? 'Хоёр дахь цэгээ дарна уу.' : sel ? 'Улаан цэгийг чирж засна. Дахин дарвал шинэ хэмжээ эхэлнэ.' : view.top ? 'Ханын шугам дээр эхний цэгээ дарна уу.' : 'Эхний цэгээ дарна уу. Удаан дарвал томруулж харуулна.', wall: () => view.top ? 'Ханын хар шугаман дээр дарна уу.' : 'Ханан дээр дарна уу. Эсрэг талын хана хүртэлх зай гарна.', room: () => scan.kind === 'object' ? 'Биетийн гадна хэмжээ. Нэг хуруугаар эргүүлж, хоёр хуруугаар томруулна.' : 'Өрөөний ерөнхий хэмжээ. Тавилгыг «Зай» хэрэгслээр хоёр цэг зааж хэмжинэ.' };
  function refresh() {
    $('hint').textContent = scan ? HINT[tool]() : ''; document.querySelectorAll('.tool[data-t]').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === tool)); $('bTop').setAttribute('aria-pressed', view.top); $('bUndo').hidden = !(draft || items.length) || tool === 'room';
    const o = tool === 'room' ? info : null, it = o ? null : sel, rows = [], notes = []; $('read').hidden = !o && !it; $('rAlt').hidden = true; $('rFix').hidden = !it; $('rCal').hidden = !scan;
    if (o) {
      $('rVal').textContent = fmtBox(o, scan.small); if (o.kind === 'room') { rows.push(['Шал', fmtArea(o.area)], ['Хана', fmtArea(o.wallArea)], ['Эзлэхүүн', fmtArea(o.volume, 'м³')]); if (o.corners > 4) notes.push(`Өрөө ${o.corners} булантай. Урт, өргөн нь хамгийн их хэмжээ.`); if (o.U.open || o.V.open) notes.push('Нэг хана нь сканд бүтэн ороогүй тул урт нь үүнээс их байж болно.'); if (!o.ceiling) notes.push('Тааз сканд ороогүй. Өндрийг ханын сканд орсон дээд ирмэг хүртэл тооцов.'); const k = Math.max(o.U.skew, o.V.skew); if (o.corners === 4 && k > .025) notes.push(`Эсрэг хоёр хана параллель биш: хоёр үзүүрийн зай нь ${num(k * 100, 0)} см зөрнө.`); }
      else { rows.push(['Шалны талбай', fmtArea(o.area)]); if (!o.onFloor) notes.push('Шал сканд ороогүй тул өндрийг биетийн доод ирмэгээс тооцлоо.'); }
    } else if (it) {
      $('rVal').textContent = fmtLen(value(it), scan.small); if (it.type === 'dist') { const h = Math.hypot(it.a[0] - it.b[0], it.a[2] - it.b[2]), v = Math.abs(it.a[1] - it.b[1]); rows.push(['Хэвтээ', fmtLen(h, scan.small)], ['Босоо', fmtLen(v, scan.small)]); } else { rows.push([wallTitle(it.keys[it.k], it), '']); if (it.skew > .012) notes.push(`Хоёр гадаргуу параллель биш: 1 м тутамд ${num(it.skew * 100, 1)} см зөрнө.`); const k = it.keys[(it.k + 1) % it.keys.length]; if (it.keys.length > 1) { $('rAlt').hidden = false; $('rAlt').textContent = `${wallAlt(k, it.r)} ${fmtLen(it.r[k].dist, scan.small)}`; } }
    }
    $('rMore').replaceChildren(...rows.map(([t, d]) => { const e = document.createElement('div'), a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = t; b.textContent = d; e.append(a, b); return e; })); $('rNote').hidden = !notes.length; $('rNote').textContent = notes.join(' '); if (scan) { const f = fixed(); $('rCalT').textContent = f || (scan.kind === 'room' ? 'Нэг ханаа туузан метрээр хэмжиж жишээрэй.' : 'Нэг талыг нь туузан метрээр хэмжиж жишээрэй.'); $('rUnfix').hidden = !f; } redraw();
  }
  // Мэдэгдэх уртаар засах: туузан метрээр хэмжсэн нэг зайгаар бүх загварыг томруулж, багасгана
  const fixed = () => scan.fix === 1 ? '' : `Масштабыг ${num(Math.abs(scan.fix - 1) * 100, 1)}% зассан.`;
  // «3,64», «364», «3640 мм» → метр. Нэгж бичээгүй бол скан дээрх зайд хамгийн ойр гарах нэгжийг авна
  const meters = (t, now) => { const m = /^\s*(\d+(?:[.,]\d+)?)\s*(мм|см|м|mm|cm|m)?\.?\s*$/i.exec(t); if (!m || !(parseFloat(m[1].replace(',', '.')) > 0)) return 0; const v = parseFloat(m[1].replace(',', '.')), u = { мм: .001, mm: .001, см: .01, cm: .01, м: 1, m: 1 }[m[2]?.toLowerCase()]; return v * (u || [1, .01, .001].reduce((a, b) => Math.abs(Math.log(v * b / now)) < Math.abs(Math.log(v * a / now)) ? b : a)); };
  let sure = false; const warn = () => { const now = value(sel), v = meters($('iFix').value, now), k = v / now; sure = false; $('fixGo').textContent = 'Бүх хэмжээг засах'; $('fixOut').textContent = v ? `${num(v, 3)} м гэж ойлголоо. Бүх хэмжээ ${num(Math.abs(k - 1) * 100, 1)}% ${k >= 1 ? 'томорно' : 'багасна'}.` : 'Уртаа тоогоор бичнэ үү: 364 эсвэл 3,64.'; };
  $('rFix').onclick = $('rVal').onclick = () => { if (tool === 'room' || !sel) return; $('fixNow').textContent = `Скан дээр ${fmtLen(value(sel), scan.small)} гарсан.`; $('iFix').value = ''; $('fixOut').textContent = ''; sure = false; $('fixGo').textContent = 'Бүх хэмжээг засах'; $('dFix').showModal(); $('iFix').focus(); };
  $('iFix').oninput = warn;
  $('fFix').onsubmit = async e => { e.preventDefault(); const now = value(sel), k = meters($('iFix').value, now) / now; if (!k) return warn(); if (!sure && (k < .85 || k > 1.15)) { sure = true; $('fixOut').textContent = `Зөв зай сонгосон уу? Скан дээрх ${num(now, 2)} м-ээс ${num(Math.abs(k - 1) * 100, 0)}% зөрж байна.`; $('fixGo').textContent = 'Тийм, засах'; return; } $('dFix').close(); if (await again({ k, fix: true })) toast(fixed() || 'Масштаб зөв байна.'); };
  $('rUnfix').onclick = async () => { if (await again({ k: 1 / scan.fix, fix: true })) toast('Масштабыг анхны байдалд нь буцаалаа.'); };
  $('rAlt').onclick = () => { sel.k = (sel.k + 1) % sel.keys.length; Object.assign(sel, ends(sel.r[sel.keys[sel.k]])); refresh(); };
  document.querySelectorAll('.tool[data-t]').forEach(b => b.onclick = () => { if (b.dataset.t === 'room') { if (!info) return toast('Энэ сканаас өрөө, биетийг өөрөө таньсангүй. «Зай» хэрэгслээр хоёр цэг заана уу.'); info = scan.room || scan.object; } tool = b.dataset.t; draft = null; refresh(); if (tool === 'room') fit(); });
  $('bTop').onclick = () => { view.top = !view.top; draft = null; refresh(); fit(); };
  $('bUndo').onclick = () => { if (draft) draft = null; else { items.splice(sel ? items.indexOf(sel) : -1, 1); sel = items.at(-1) || null; } refresh(); };

  // ── хуруу ── нэг хуруу: эргүүлэх (планд зөөх) · хоёр хуруу: томруулах, зөөх · дарах: цэг тавих · удаан дарах, улаан цэгийг чирэх: томруулагчтай нарийн тавих
  const ptr = new Map(), at = e => { const r = work.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }; let G = null, hold = 0;
  const deep = (x, y) => { const h = view.top ? null : pick(x, y); return h ? h.p : view.top ? ray(x, y).o : add(eye(), ray(x, y).d, view.dist); };                                  // хурууны доорх цэг
  // W цэг дэлгэцийн (x, y)-д байхаар камерыг зөөнө; D: тэр цэг хүртэлх гүн
  function hang(P, x, y, D) { const q = basis(); if (view.top) { const e = add(add(P, q.r, -(x - cx) / view.ppm), q.u, (y - cy) / view.ppm); view.x = e[0]; view.z = e[2]; return; } const e = add(add(add(P, q.r, -(x - cx) / F * D), q.u, (y - cy) / F * D), q.b, D); view.dist = D; view.p = add(e, q.b, -D); }
  const depthOf = p => view.top ? 1 : Math.max(.06, look().depth(p)), zoomed = (D, k) => view.top ? (view.ppm = clamp(view.ppm * k, 8, 4000), 1) : clamp(D / k, .06, Math.max(...scan.size) * 5);
  function orbit(dx, dy) { const c = G.c, q = basis(), e = eye(q), d = sub(c, e), l = [dot(d, q.r), dot(d, q.u), dot(d, q.b)]; view.yaw -= dx * .0062; view.pitch = clamp(view.pitch + dy * .0062, -1.45, 1.55); const n = basis(), e2 = [0, 1, 2].map(i => c[i] - n.r[i] * l[0] - n.u[i] * l[1] - n.b[i] * l[2]); view.p = add(e2, n.b, -view.dist); }
  // Нарийн тавих: lens нээгдэж, цэг хуруугаар дагана
  function place(x, y) { const q = G.wall ? null : aim(x, y, 3); lens = { x, y, type: q?.type }; if (q) { const P = look(), s = P(q.p); if (Math.hypot(s[0] - x, s[1] - y) < 26) { lens.x = s[0]; lens.y = s[1]; } G.q = q; G.set?.(q.p); } const up = y > 220 + (area[1] - 60); lp.style.transform = `translate(${clamp(x - LP / 2, 8, W - LP - 8)}px, ${up ? y - LP - 46 : Math.min(H - LP - 90, y + 54)}px)`; lp.hidden = false; redraw(); }
  const drop = () => { lens = null; lp.hidden = true; clearTimeout(hold); };
  function grab(x, y) { let best = 26, r = null; if (tool === 'room') return null; const P = look(); for (const it of items) for (const e of ['a', 'b']) { if (P.depth(it[e]) < NEAR) continue; const s = P(it[e]), d = Math.hypot(s[0] - x, s[1] - y) - (it === sel ? 4 : 0); if (d < best) { best = d; r = { it, e, dx: s[0] - x, dy: s[1] - y }; } } return r; }
  cv.addEventListener('pointerdown', e => {
    if (!scan || ptr.size > 1) return; cv.setPointerCapture(e.pointerId); const [x, y] = at(e); ptr.set(e.pointerId, [x, y]); clearTimeout(hold);
    if (ptr.size === 2) { drop(); const [a, b] = [...ptr.values()], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], P = deep(...m); G = { kind: 'pinch', P, D: depthOf(P), d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 }; return; }
    const h = grab(x, y); if (h) { G = { kind: 'grab', ...h, x, y }; sel = h.it; refresh(); return; } G = { kind: e.button === 2 || e.shiftKey ? 'pan' : 'tap', x, y }; if (G.kind === 'pan') { G.P = deep(x, y); G.D = depthOf(G.P); }
    else if (tool === 'dist') hold = setTimeout(() => { if (G?.kind === 'tap') { G.kind = 'aim'; place(G.x, G.y); navigator.vibrate?.(8); } }, 330);
  });
  cv.addEventListener('pointermove', e => {
    if (!ptr.has(e.pointerId)) { if (e.pointerType === 'mouse' && scan) cv.style.cursor = grab(...at(e)) ? 'grab' : tool === 'room' ? 'default' : 'crosshair'; return; } const [x, y] = at(e), old = ptr.get(e.pointerId); ptr.set(e.pointerId, [x, y]); if (!G) return;
    if (G.kind === 'pinch') { if (ptr.size < 2) return; const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; G.D = zoomed(G.D, d / G.d); G.d = d; hang(G.P, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, G.D); return redraw(); }
    if (G.kind === 'tap' && Math.hypot(x - G.x, y - G.y) > 8) { clearTimeout(hold); if (view.top) { G.kind = 'pan'; G.P = ray(G.x, G.y).o; G.D = 1; } else { G.kind = 'orbit'; G.c = raycast(scan.B, ray(cx, cy).o, ray(cx, cy).d)?.p || view.p; } }
    if (G.kind === 'orbit') { orbit(x - old[0], y - old[1]); redraw(); } if (G.kind === 'pan') { hang(G.P, x, y, G.D); redraw(); } if (G.kind === 'aim') place(x, y);
    if (G.kind === 'grab' && (G.on ||= Math.hypot(x - G.x, y - G.y) > 4)) { G.wall = G.it.type === 'wall'; const u = x + G.dx, v = y + G.dy; G.set = p => { G.it[G.e] = p; refresh(); }; place(u, v); if (G.wall) { const w = (view.top ? aimTop(u, v).hit : pick(u, v)) && wallFrom(u, v); if (w) { Object.assign(G.it, w); G.e = 'a'; refresh(); } } }
  });
  const up = e => {
    if (!ptr.delete(e.pointerId)) return; const k = G; if (k?.kind === 'pinch') { if (!ptr.size) G = null; else G = { kind: 'idle' }; return; } G = null; drop(); if (!k || e.type === 'pointercancel') return redraw();
    if (k.kind === 'tap') tap(k.x, k.y); else if (k.kind === 'aim') { if (!k.q) toast('Энд гадаргуу алга. Скан дээр дарна уу.'); else { if (!draft) { draft = k.q.p; sel = null; } else { put({ type: 'dist', a: draft, b: k.q.p }); draft = null; } refresh(); } } redraw();
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('contextmenu', e => e.preventDefault()); addEventListener('gesturestart', e => { if (!work.hidden) e.preventDefault(); });
  const zoomAt = (x, y, k) => { const P = deep(x, y); hang(P, x, y, zoomed(depthOf(P), k)); redraw(); };
  cv.addEventListener('wheel', e => { e.preventDefault(); if (scan) zoomAt(...at(e), Math.exp(-clamp(e.deltaY * (e.deltaMode ? 20 : 1), -200, 200) * (e.ctrlKey ? .01 : .0016))); }, { passive: false });
  cv.addEventListener('keydown', e => { const d = { ArrowLeft: [-40, 0], ArrowRight: [40, 0], ArrowUp: [0, -40], ArrowDown: [0, 40] }[e.key]; if (!scan) return; if (d) { e.preventDefault(); if (view.top) { const P = ray(cx, cy).o; hang(P, cx - d[0], cy - d[1], 1); } else { G = { c: view.p }; orbit(-d[0], d[1]); G = null; } redraw(); } else if (e.key === '+' || e.key === '=') zoomAt(cx, cy, 1.2); else if (e.key === '-') zoomAt(cx, cy, 1 / 1.2); });

  // ── хуваалцах ──
  const lines = () => { const o = [], r = scan.room || scan.object, s = scan.small; if (r) { o.push([r.kind === 'room' ? 'Өрөө' : 'Биет', fmtBox(r, s)]); if (r.kind === 'room') o.push(['Шал', fmtArea(r.area)], ['Хана (хаалга, цонхтой нь)', fmtArea(r.wallArea)], ['Эзлэхүүн', fmtArea(r.volume, 'м³')]); } if (info && info !== r) o.push(['Биет', fmtBox(info, s)]); for (const i of items) o.push([i.name, fmtLen(value(i), s)]); if (scan.fix !== 1) o.push(['Масштаб', `туузан метрээр ${num(Math.abs(scan.fix - 1) * 100, 1)}% зассан`]); return o; };
  function picture() {
    lens = null; draw(); const L = lines().slice(0, 12), pr = dpr, y0 = Math.max(0, area[1] - 8), y1 = Math.min(H, area[3] + 10), foot = 58 + L.length * 25, c = document.createElement('canvas'), k = c.getContext('2d'); c.width = cv.width; c.height = Math.round((y1 - y0 + foot) * pr); k.fillStyle = INK; k.fillRect(0, 0, c.width, c.height); const h = (y1 - y0) * pr; k.drawImage(cv, 0, y0 * pr, cv.width, h, 0, 0, c.width, h);
    k.setTransform(pr, 0, 0, pr, 0, 0); k.textBaseline = 'middle'; const w = Math.min(W, 560), x = (W - w) / 2 + 18; k.fillStyle = '#fff'; k.font = FONT(700, 16); k.textAlign = 'left'; let t = scan.name; while (t.length > 4 && k.measureText(t).width > w - 36) t = t.slice(0, -2); k.fillText(t === scan.name ? t : t + '…', x, y1 - y0 + 25); L.forEach(([a, b], i) => { const y = y1 - y0 + 54 + i * 25; k.font = FONT(400, 14); k.fillStyle = '#b3bcc3'; k.textAlign = 'left'; k.fillText(a, x, y); k.font = FONT(700, 15); k.fillStyle = TAPE; k.textAlign = 'right'; k.fillText(b, x + w - 36, y); }); return c;
  }
  const title = () => scan.name.replace(/\.[a-z0-9]+$/i, '');
  function openList() {
    $('ul').replaceChildren(...lines().filter(l => !items.some(i => i.name === l[0])).map(([a, b]) => row(a, b)), ...items.map(it => row(it.name, fmtLen(value(it), scan.small), it))); $('ulNone').hidden = $('ul').childElementCount > 0; blob = null; picture().toBlob(b => { blob = b; }, 'image/jpeg', .9); if (!$('dList').open) $('dList').showModal();
  }
  function row(a, b, it) {
    const li = document.createElement('li'), v = document.createElement('b'), i = document.createElement(it ? 'input' : 'span'); v.textContent = b; if (it) { i.value = a; i.setAttribute('aria-label', 'Хэмжээний нэр'); i.oninput = () => { it.name = i.value; }; } else i.textContent = a; li.append(i, v); if (it) { if (it.type === 'dist') { const s = document.createElement('small'); s.textContent = `босоо ${fmtLen(Math.abs(it.a[1] - it.b[1]), scan.small)}`; v.append(s); } const x = document.createElement('button'); x.type = 'button'; x.setAttribute('aria-label', a + ' — устгах'); x.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>'; x.onclick = () => { items.splice(items.indexOf(it), 1); if (sel === it) sel = items.at(-1) || null; refresh(); openList(); }; li.append(x); } else li.append(document.createElement('span')); return li;
  }
  $('bList').onclick = openList;
  $('sImg').onclick = async () => { if (!blob) blob = await new Promise(r => picture().toBlob(r, 'image/jpeg', .9)); const f = new File([blob], title() + ' — хэмжээ.jpg', { type: 'image/jpeg' }); if (navigator.canShare?.({ files: [f] })) try { return await navigator.share({ files: [f] }); } catch (e) { if (e.name === 'AbortError') return; } const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Зургийг татлаа.'); };
  $('sTxt').onclick = async () => { const s = [title() + ' (3D скан)', ...lines().map(l => l.join(': '))].join('\n'); try { await navigator.clipboard.writeText(s); } catch { const t = document.createElement('textarea'); t.value = s; $('dList').append(t); t.select(); document.execCommand('copy'); t.remove(); } toast('Хэмжээнүүдийг хууллаа.'); };

  // ── файлын тохиргоо ──
  $('bFile').onclick = () => {
    $('dFt').textContent = scan.name; const s = scan.size; $('dFi').textContent = `${(scan.idx.length / 3).toLocaleString('mn-MN').replace(/[.,]/g, ' ')} гурвалжин. Нэгжийг буруу таасан бол доороос солино уу.`;
    $('units').replaceChildren(...[['Метр', 1], ['Сантиметр', .01], ['Миллиметр', .001]].map(([t, k]) => { const b = document.createElement('button'), n = document.createElement('small'), q = s.map(v => v / scan.unit * k); b.className = 'opt'; b.type = 'button'; b.setAttribute('aria-pressed', Math.abs(k / scan.unit - 1) < 1e-6); b.append(t, n); n.textContent = [q[0], q[2], q[1]].map(v => num(v, v < .1 ? 3 : v < 100 ? 2 : 0)).join(' × ') + ' м'; b.onclick = () => k === scan.unit ? $('dFile').close() : again({ k: k / scan.unit }); return b; })); $('dFile').showModal();
  };
  $('tilt').onclick = () => again({ M: [1, 0, 0, 0, 0, -1, 0, 1, 0] }); $('flip').onclick = () => again({ flip: true });
  const pickFile = () => { $('fScan').value = ''; $('fScan').click(); }; $('other').onclick = () => { $('dFile').close(); pickFile(); }; $('bOpen').onclick = pickFile; $('fScan').onchange = e => open([...e.target.files]);
  $('bDemo').onclick = async () => { const my = ++seq; work.hidden = false; $('home').hidden = true; busy('Жишээ өрөөг нээж байна'); try { const r = await fetch(new URL('jishee-uruu.glb', import.meta.url)); if (!r.ok) throw 0; const b = await r.blob(); if (my === seq) open([new File([b], 'jishee-uruu.glb')], 'Жишээ өрөө'); } catch { if (my !== seq) return; busy(''); goHome(); toast('Жишээ өрөө татагдсангүй. Интернэтээ шалгаад дахин дарна уу.'); } };
  function goHome() { seq++; busy(''); drop(); work.hidden = true; $('home').hidden = false; } $('bBack').onclick = goHome; $('bBackTo').onclick = () => { work.hidden = false; $('home').hidden = true; layout(); };
  document.querySelectorAll('[data-x]').forEach(b => b.onclick = () => b.closest('dialog').close()); document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
  addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer?.files.length) open([...e.dataTransfer.files]); });
  new ResizeObserver(() => { if (!work.hidden && scan) layout(); }).observe(work); if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  work.skan = { get root() { return root; }, get state() { return { scan, items, info, tool, sel, view, draft }; }, at: p => look()(p), seen: p => { const e = eye(), d = sub(p, e), h = raycast(scan.B, e, unit(d)); return !!h && Math.abs(h.t - len(d)) < .06; } };   // тестэд: ертөнцийн цэг дэлгэцийн хаана байгаа
}
if (typeof document !== 'undefined') ui();
