// Зургийн метр — хэмжилтийн математик. DOM байхгүй, хөтөч ба Node хоёуланд ажиллана.
// Цэг = [x, y]. Матриц 3×3 = мөрөөр бичсэн 9 тоо. Зургийн цэг пикселээр, бодит хэмжээ мм-ээр.
// Цаасны координат: зүүн дээд өнцөг (0,0), x баруун тийш, y доош. Цааснаас ДЭЭШ (камер руу) өндөр h эерэг.

export const SHEETS = {
  a4: { w: 210, h: 297, name: 'A4 цаас' }, a5: { w: 148, h: 210, name: 'A5 цаас' }, letter: { w: 215.9, h: 279.4, name: 'Letter цаас' },
  card: { w: 53.98, h: 85.6, name: 'Банкны карт' },
};
export const sheetCorners = s => [[0, 0], [s.w, 0], [s.w, s.h], [0, s.h]];

// ── жижиг алгебр ──
export const mul = (A, B) => { const C = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; return C; };
export const inv = m => { const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C; return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(v => v / D); };
export const transpose = m => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
const mv = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const applyH = (H, p) => { const w = H[6] * p[0] + H[7] * p[1] + H[8]; return [(H[0] * p[0] + H[1] * p[1] + H[2]) / w, (H[3] * p[0] + H[4] * p[1] + H[5]) / w]; };

// шугаман тэгшитгэл A·x = b (n×n, Гаусс, хэсэгчилсэн гол элемент)
export function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    if (Math.abs(M[p][i]) < 1e-14) return null; [M[i], M[p]] = [M[p], M[i]];
    for (let r = i + 1; r < n; r++) { const k = M[r][i] / M[i][i]; if (k) for (let c = i; c <= n; c++) M[r][c] -= k * M[i][c]; }
  }
  const x = new Array(n); for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let c = i + 1; c < n; c++) s -= M[i][c] * x[c]; x[i] = s / M[i][i]; } return x;
}

// Левенберг–Марквардт: r(x) үлдэгдлийн квадратын нийлбэрийг бага болгоно (тоон уламжлал)
export function minimize(res, x0, { iters = 40, step = null } = {}) {
  let x = x0.slice(), r = res(x), S = r.reduce((s, v) => s + v * v, 0), lam = 1e-3; const n = x.length;
  for (let it = 0; it < iters; it++) {
    const J = []; for (let j = 0; j < n; j++) { const d = step ? step[j] : Math.max(1e-6, Math.abs(x[j]) * 1e-6), y = x.slice(); y[j] += d; const a = res(y); y[j] = x[j] - d; const b = res(y); J.push(a.map((v, i) => (v - b[i]) / (2 * d))); }
    const A = J.map(a => J.map(b => a.reduce((s, v, i) => s + v * b[i], 0))), g = J.map(a => -a.reduce((s, v, i) => s + v * r[i], 0));
    let ok = false; for (let t = 0; t < 8 && !ok; t++) {
      const dx = solve(A.map((row, i) => row.map((v, j) => i === j ? v * (1 + lam) + 1e-18 : v)), g); if (!dx) { lam *= 10; continue; }
      const y = x.map((v, i) => v + dx[i]), q = res(y), T = q.reduce((s, v) => s + v * v, 0);
      if (T < S) { const small = S - T < 1e-12 * (S + 1e-12); x = y; r = q; S = T; lam = Math.max(1e-9, lam / 5); ok = true; if (small) return { x, cost: S, res: r }; } else lam *= 6;
    }
    if (!ok) break;
  }
  return { x, cost: S, res: r };
}

// ── гомограф: from → to, 4 ба түүнээс олон цэг ── (хэвийн болгосон шугаман шийд, дараа нь `to` талын алдааг багасгана)
export function homography(from, to) {
  if (from.length < 4 || from.length !== to.length) return null;
  const nrm = P => { const n = P.length, cx = P.reduce((s, p) => s + p[0], 0) / n, cy = P.reduce((s, p) => s + p[1], 0) / n, d = P.reduce((s, p) => s + Math.hypot(p[0] - cx, p[1] - cy), 0) / n || 1, k = Math.SQRT2 / d; return { T: [k, 0, -k * cx, 0, k, -k * cy, 0, 0, 1], q: P.map(p => [(p[0] - cx) * k, (p[1] - cy) * k]) }; };
  const a = nrm(from), b = nrm(to), A = Array.from({ length: 8 }, () => new Array(8).fill(0)), B = new Array(8).fill(0);
  a.q.forEach(([x, y], i) => { const [u, v] = b.q[i]; for (const [row, rhs] of [[[x, y, 1, 0, 0, 0, -u * x, -u * y], u], [[0, 0, 0, x, y, 1, -v * x, -v * y], v]]) for (let r = 0; r < 8; r++) { for (let c = 0; c < 8; c++) A[r][c] += row[r] * row[c]; B[r] += row[r] * rhs; } });
  let h = solve(A, B); if (!h) return null;
  if (from.length > 4) h = minimize(x => a.q.flatMap((p, i) => { const q = applyH([...x, 1], p); return [q[0] - b.q[i][0], q[1] - b.q[i][1]]; }), h, { iters: 12 }).x;
  const H = mul(inv(b.T), mul([...h, 1], a.T)); return H.map(v => v / H[8]);
}

// ── камер ──
// EXIF-ийн «35 мм-ийн эквивалент» фокус диагоналиар тооцогддог. Утасны мэдрэгч 4:3 тул урт тал = 34,6 мм; 16:9 зурагт урт тал бүтнээрээ үлддэг,
// 1:1 зурагт урт тал нь тайрагддаг; 3:2 (фото аппарат) бол 36 мм. iPhone-ийн 24 мм → 0,694 × урт тал
export const focalFrom35 = (f35, w, h) => { const L = Math.max(w, h), q = L / Math.min(w, h); return f35 * L * (q < 1.012 ? 4 / 3 / 34.61 : Math.abs(q / 1.5 - 1) < .012 ? 1 / 36 : 1 / 34.61); };
export const camera = (f, w, h) => ({ f, cx: w / 2, cy: h / 2 });
// Гомографоос (мм → пиксел) фокусыг олно. Бараг эгц дээрээс авсан зурагт тодорхойгүй тул null
export function focalFromH(G, w, h) {
  const cx = w / 2, cy = h / 2, g = [0, 1, 2].map(c => [G[c] - cx * G[6 + c], G[3 + c] - cy * G[6 + c], G[6 + c]]), [a, b] = g, na = Math.hypot(a[0], a[1]), nb = Math.hypot(b[0], b[1]);
  const c = [[-(a[0] * b[0] + a[1] * b[1]), a[2] * b[2], na * nb], [a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2, b[2] ** 2 - a[2] ** 2, na * nb]];
  // хоёр нөхцөлийг жигнэж нэгтгэнэ: f² = Σ n·d / Σ d²
  let N = 0, D = 0; for (const [n, d] of c) { N += n * d; D += d * d; } const s = Math.max(w, h), f2 = N / D, tilt = Math.sqrt(D) * s * s / (na * nb);
  return D > 0 && f2 > 0 && tilt > .06 ? Math.sqrt(f2) : null;
}
const rodrigues = r => { const t = Math.hypot(...r); if (t < 1e-12) return [1, -r[2], r[1], r[2], 1, -r[0], -r[1], r[0], 1]; const [x, y, z] = r.map(v => v / t), c = Math.cos(t), s = Math.sin(t), k = 1 - c; return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k]; };
const project = (R, t, K, X) => { const c = mv(R, X), z = c[2] + t[2]; return [K.f * (c[0] + t[0]) / z + K.cx, K.f * (c[1] + t[1]) / z + K.cy]; };
export const projectPoint = (pose, X) => { if (!pose.G) return project(pose.R, pose.t, pose.K, X); const k = -(X[2] || 0) / pose.height; return applyH(pose.G, [(X[0] - pose.C[0] * k) / (1 - k), (X[1] - pose.C[1] * k) / (1 - k)]); };
// Камерын загвар зурагтай таарахгүй үед (тайрсан зураг, атираатай цаас): цаасны хавтгайг гомографоор шууд, зөвхөн өндрийн нөлөөг камерын байрлалаар тооцно
export const loose = (pose, mm, px) => { const H = homography(px, mm); return H ? { ...pose, H, G: inv(H) } : pose; };

// Цаасны цэгүүд (мм) ба зураг дээрх байрлал (пиксел) → камерын байрлал. K = camera(f, w, h)
export function solvePose(mm, px, K) {
  const G = homography(mm, px); if (!G) return null;
  const B = mul([1 / K.f, 0, -K.cx / K.f, 0, 1 / K.f, -K.cy / K.f, 0, 0, 1], G); let b1 = [B[0], B[3], B[6]], b2 = [B[1], B[4], B[7]], t = [B[2], B[5], B[8]], l = 2 / (Math.hypot(...b1) + Math.hypot(...b2)); if (t[2] < 0) l = -l;
  b1 = b1.map(v => v * l); b2 = b2.map(v => v * l); t = t.map(v => v * l); const b3 = cross(b1, b2); let R = [b1[0], b2[0], b3[0], b1[1], b2[1], b3[1], b1[2], b2[2], b3[2]];
  for (let i = 0; i < 30; i++) { const Q = transpose(inv(R)); R = R.map((v, k) => (v + Q[k]) / 2); }                 // хамгийн ойр эргэлт
  const R0 = R, X = mm.map(p => [p[0], p[1], p[2] || 0]), s = Math.hypot(...t), at = x => ({ R: mul(rodrigues(x.slice(0, 3)), R0), t: [t[0] + x[3] * s, t[1] + x[4] * s, t[2] + x[5] * s] });
  const m = minimize(x => { const { R, t } = at(x); return X.flatMap((q, i) => { const p = project(R, t, K, q); return [p[0] - px[i][0], p[1] - px[i][1]]; }); }, [0, 0, 0, 0, 0, 0], { step: [1e-6, 1e-6, 1e-6, 1e-6, 1e-6, 1e-6], iters: 25 });
  return poseOf(at(m.x), K, Math.sqrt(m.cost / px.length));
}
function poseOf({ R, t }, K, rms) { const C = mv(transpose(R), t).map(v => -v); return { R, t, K, C, height: -C[2], tilt: Math.acos(Math.min(1, Math.abs(R[8]))) * 180 / Math.PI, rms }; }

// Пикселийг цааснаас h мм өндөр хавтгай дээрх мм цэг болгоно (h = 0: цаасны хавтгай)
export function pxToPlane(p, pose, h = 0) { if (pose.H) { const q = applyH(pose.H, p), k = h / pose.height; return [q[0] + (pose.C[0] - q[0]) * k, q[1] + (pose.C[1] - q[1]) * k]; } const { R, K, C } = pose, d = mv(transpose(R), [(p[0] - K.cx) / K.f, (p[1] - K.cy) / K.f, 1]), s = (-h - C[2]) / d[2]; return [C[0] + s * d[0], C[1] + s * d[1]]; }
// Тэр хавтгайн гомограф (пиксел → мм): олон цэгт хурдан
export const planeH = (pose, h = 0) => { const { w = pose.K.cx * 2, h: hh = pose.K.cy * 2 } = pose, P = [[w * .2, hh * .2], [w * .8, hh * .2], [w * .8, hh * .8], [w * .2, hh * .8]]; return homography(P, P.map(p => pxToPlane(p, pose, h))); };
// Босоо ирмэгийн доод (цаасан дээрх) ба дээд цэгээс өндрийг олно. Дээрээс эгц харсан бол null
export function heightFromEdge(bottom, top, pose) {
  const [X, Y] = pxToPlane(bottom, pose), { R, K, C } = pose, d = mv(transpose(R), [(top[0] - K.cx) / K.f, (top[1] - K.cy) / K.f, 1]), n = Math.hypot(...d), e = d.map(v => v / n), a = [X - C[0], Y - C[1], -C[2]];
  const sin2 = 1 - e[2] * e[2]; if (sin2 < .03) return null;                                                  // туяа бараг босоо → тодорхойгүй
  const ae = a[0] * e[0] + a[1] * e[1] + a[2] * e[2], s = (ae - a[2] * e[2]) / sin2, h = a[2] - s * e[2]; return h > 0 ? h : 0;
}

// ── хана горим ── тэгш өнцөгт (хана, хаалга, цонх)-ын 4 өнцөг + хананд наасан цаасны 4 өнцөг → хэмжээ
// Цаас жижиг тул өнцгийг нь тэгш өнцөгтийн хэлбэрээр, масштабыг нь цаасаар тогтооно.
export function solveWall(rectPx, sheetPx, sheet, K) {
  const S = sheetCorners(sheet), p0 = solvePose(S, sheetPx, K); if (!p0) return null; const G = homography([[0, 0], [1, 0], [1, 1], [0, 1]], rectPx); if (!G) return null;
  const c = rectPx.map(p => pxToPlane(p, p0)), W0 = (dist(c[0], c[1]) + dist(c[3], c[2])) / 2, H0 = (dist(c[1], c[2]) + dist(c[0], c[3])) / 2; if (![W0, H0].every(v => v > 0 && isFinite(v))) return null;
  const a0 = solvePose([[0, 0], [W0, 0], [W0, H0], [0, H0]], rectPx, K); if (!a0) return null; const o = pxToPlane(sheetPx[0], a0), q = pxToPlane(sheetPx[1], a0), phi = Math.atan2(q[1] - o[1], q[0] - o[0]), s = Math.hypot(...a0.t);
  const at = x => ({ pose: { R: mul(rodrigues(x.slice(0, 3)), a0.R), t: [a0.t[0] + x[3] * s, a0.t[1] + x[4] * s, a0.t[2] + x[5] * s] }, W: W0 * (1 + x[6]), H: H0 * (1 + x[7]), o: [o[0] + x[8] * s, o[1] + x[9] * s], a: phi + x[10] });
  const m = minimize(x => { const v = at(x), cs = Math.cos(v.a), sn = Math.sin(v.a), pts = [[0, 0], [v.W, 0], [v.W, v.H], [0, v.H], ...S.map(([X, Y]) => [v.o[0] + X * cs - Y * sn, v.o[1] + X * sn + Y * cs])], px = [...rectPx, ...sheetPx]; return pts.flatMap((X, i) => { const p = project(v.pose.R, v.pose.t, K, [X[0], X[1], 0]); return [p[0] - px[i][0], p[1] - px[i][1]]; }); }, new Array(11).fill(0), { step: new Array(11).fill(1e-6), iters: 60 });
  const v = at(m.x), pose = poseOf(v.pose, K, Math.sqrt(m.cost / 8)); return { w: v.W, h: v.H, pose, rms: pose.rms };
}

// Линзийг сонгох. list: [фокус px, харьцангуй эргэлзээ, торгууль] — боломжит линзүүд. fit(f) → {rms}: n цэгийн үлдэгдэл. noise: цэгийн алдаа (px)
// Хамгийн сайн нийцсэн фокусыг нарийсгаад {f, s: үлдсэн эргэлзээ, r: fit-ийн дүн, j: зөрүү, js: линз бүрийн зөрүү} буцаана
export function pickFocal(fit, list, n, noise) {
  let best = { j: Infinity }; const js = []; for (const [f0, s, c] of list) {
    const J = u => { const f = f0 * Math.exp(u), r = fit(f); return r && isFinite(r.rms) ? { r, f, u, j: n * (r.rms / noise) ** 2 + (u / s) ** 2 + c } : { u, j: Infinity }; }; let b = J(0); if (b.j === Infinity) { js.push(b.j); continue; }
    for (let d = s; d > .003; d /= 2) for (let k = 0; k < 2; k++) { const q = [J(b.u - d), J(b.u + d)].sort((x, y) => x.j - y.j)[0]; if (q.j < b.j) b = q; else break; }
    js.push(b.j); if (b.j < best.j) { const d = s / 3, w = (J(b.u + d).j + J(b.u - d).j - 2 * b.j) / (d * d); best = { ...b, s: w > 0 ? Math.min(s, Math.sqrt(2 / w)) : s }; }
  } return best.r ? { ...best, js } : null;
}

// ── геометр ──
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const angle = (a, v, b) => { const x = Math.atan2(a[1] - v[1], a[0] - v[0]) - Math.atan2(b[1] - v[1], b[0] - v[0]), d = Math.abs(x * 180 / Math.PI) % 360; return d > 180 ? 360 - d : d; };
export const area = P => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
export const perimeter = (P, closed = true) => P.reduce((s, p, i) => i + 1 < P.length || closed ? s + dist(p, P[(i + 1) % P.length]) : s, 0);
// 3 ба түүнээс олон цэгт тойрог тааруулна → {c:[x,y], r, rms}
export function fitCircle(P) {
  if (P.length < 3) return null; const n = P.length, mx = P.reduce((s, p) => s + p[0], 0) / n, my = P.reduce((s, p) => s + p[1], 0) / n, A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0];
  for (const p of P) { const x = p[0] - mx, y = p[1] - my, row = [x, y, 1], z = x * x + y * y; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i][j] += row[i] * row[j]; b[i] += row[i] * z; } }
  const s = solve(A, b); if (!s) return null; const r0 = Math.sqrt(Math.max(0, s[2] + (s[0] ** 2 + s[1] ** 2) / 4)), m = n > 3 ? minimize(q => P.map(p => Math.hypot(p[0] - mx - q[0], p[1] - my - q[1]) - q[2]), [s[0] / 2, s[1] / 2, r0], { iters: 20, step: [1e-5, 1e-5, 1e-5].map(k => k * (r0 || 1)) }) : { x: [s[0] / 2, s[1] / 2, r0], cost: 0 };
  return { c: [mx + m.x[0], my + m.x[1]], r: Math.abs(m.x[2]), rms: Math.sqrt(m.cost / n) };
}
// Шулуун тааруулна → {p: төв, d: чиглэл, rms}
export function fitLine(P) { const n = P.length, x = P.reduce((s, p) => s + p[0], 0) / n, y = P.reduce((s, p) => s + p[1], 0) / n; let a = 0, b = 0, c = 0; for (const p of P) { const u = p[0] - x, v = p[1] - y; a += u * u; b += u * v; c += v * v; } const t = Math.atan2(2 * b, a - c) / 2, d = [Math.cos(t), Math.sin(t)]; return { p: [x, y], d, rms: Math.sqrt(P.reduce((s, q) => s + ((q[0] - x) * d[1] - (q[1] - y) * d[0]) ** 2, 0) / n) }; }
export const meet = (l, m) => { const D = l.d[0] * m.d[1] - l.d[1] * m.d[0]; if (Math.abs(D) < 1e-9) return null; const t = ((m.p[0] - l.p[0]) * m.d[1] - (m.p[1] - l.p[1]) * m.d[0]) / D; return [l.p[0] + t * l.d[0], l.p[1] + t * l.d[1]]; };

// ── алдааны хүрээ ── F(тоонуудын жагсаалт) = хэмжээ; оролт бүрийн σ-г мэдэж байхад гаралтын σ. Дэлгэцэнд ±2σ-г харуулна
export function propagate(F, x, sigma) { let S = 0; for (let i = 0; i < x.length; i++) { const s = Array.isArray(sigma) ? sigma[i] : sigma; if (!s) continue; const y = x.slice(); y[i] = x[i] + s; const a = F(y); y[i] = x[i] - s; const b = F(y); if (isFinite(a) && isFinite(b)) S += ((a - b) / 2) ** 2; } return Math.sqrt(S); }

// ── DXF (R12) ── shapes: {type:'line',a,b} {type:'circle',c,r} {type:'poly',pts,closed} {type:'text',p,text,size}; мм; y-г дээш болгоно
export function toDXF(shapes) {
  const o = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '4', '9', '$MEASUREMENT', '70', '1', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'], n = v => (Math.round(v * 1e4) / 1e4).toString(), pt = (p, k = 0) => [String(10 + k), n(p[0]), String(20 + k), n(-p[1]), String(30 + k), '0'];
  const asc = t => [...String(t)].map(c => c.charCodeAt(0) < 128 ? c : '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')).join('');
  for (const s of shapes) {
    if (s.type === 'line') o.push('0', 'LINE', '8', s.layer || '0', ...pt(s.a), ...pt(s.b, 1)); if (s.type === 'circle') o.push('0', 'CIRCLE', '8', s.layer || '0', ...pt(s.c), '40', n(s.r));
    if (s.type === 'text') o.push('0', 'TEXT', '8', s.layer || 'TEXT', ...pt(s.p), '40', n(s.size || 3), '1', asc(s.text));
    if (s.type === 'poly') { o.push('0', 'POLYLINE', '8', s.layer || '0', '66', '1', ...pt([0, 0]), '70', s.closed ? '1' : '0'); for (const p of s.pts) o.push('0', 'VERTEX', '8', s.layer || '0', ...pt(p)); o.push('0', 'SEQEND', '8', s.layer || '0'); }
  }
  o.push('0', 'ENDSEC', '0', 'EOF'); return o.join('\r\n') + '\r\n';
}

// ── бичих ── мм-ийг хүнд ойлгомжтой болгоно: 0–100 мм → 0.1 мм нарийвчлал, том нь см, м
export function fmt(mm, unit = 'auto') { const c = (v, d) => v.toFixed(d).replace('.', ','); if (unit === 'mm' || (unit === 'auto' && mm < 1000)) return c(mm, mm < 1000 ? 1 : 0) + ' мм'; if (unit === 'cm') return c(mm / 10, 1) + ' см'; return c(mm / 1000, 3) + ' м'; }
