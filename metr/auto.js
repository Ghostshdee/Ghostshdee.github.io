// Зургийн метр — сэлбэг дээр нэг дарахад гадна хүрээ, нүх, бүх хэмжээг өөрөө гаргана. DOM байхгүй: Worker ба Node-д ажиллана.
// Дараалал: дээрээс харсан жигд зураг → ирмэгийн хүчээр шатлан нэгтгэсэн муж → контур → тууз дагуу дэд-пикселээр нарийсгах → шулуун, нумд задлах → нүх.
// Координат нь core.js-ийнхтэй адил: мм, y доошоо. Нумын `ccw` нь НҮДЭНД цагийн зүүний эсрэг (canvas-ийн arc(…, ccw)-тэй яг ижил).
import { applyH, inv, planeH, pxToPlane, projectPoint, solve, fitLine, meet, dist, toDXF } from './core.js';
import { findCircle } from './detect.js';

const WC = .6, clamp = (v, a, b) => v < a ? a : v > b ? b : v, TAU = 2 * Math.PI;

// ── 1. дээрээс харсан жигд зураг ── нэг нүд = s мм; 3 суваг: гэрэлтэлт, улаан–ногоон, шар–хөх. out = 1: зургийн гадна талд
function topView(img, G, x0, y0, nx, ny, s) {
  const { data: d, width: W, height: H } = img, n = nx * ny, L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n), out = new Uint8Array(n);
  for (let j = 0, p = 0; j < ny; j++) for (let i = 0; i < nx; i++, p++) {
    let r = 0, g = 0, b = 0;
    for (let v = .25; v < 1; v += .5) for (let u = .25; u < 1; u += .5) {
      const X = x0 + (i + u) * s, Y = y0 + (j + v) * s, w = 1 / (G[6] * X + G[7] * Y + G[8]); let x = (G[0] * X + G[1] * Y + G[2]) * w + .5, y = (G[3] * X + G[4] * Y + G[5]) * w + .5;
      if (!(x >= 0)) { x = 0; out[p] = 1; } else if (x >= W) { x = W - 1; out[p] = 1; } if (!(y >= 0)) { y = 0; out[p] = 1; } else if (y >= H) { y = H - 1; out[p] = 1; }
      const m = ((y | 0) * W + (x | 0)) * 4; r += d[m]; g += d[m + 1]; b += d[m + 2];
    }
    L[p] = (.3 * r + .59 * g + .11 * b) / 4; A[p] = (r - g) * WC / 4; B[p] = ((r + g) / 2 - b) * WC / 4;
  }
  return { w: nx, h: ny, s, x0, y0, out, C: [L, A, B].map(a => blur(a, nx, ny, .375, .25, .0625)) };
}
function blur(a, w, h, k0, k1, k2) {                                               // 5 цэгийн зөөлрүүлэлт, хоёр чиглэлд
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, r = y * w, e = r + w - 1; x < w; x++) { const i = r + x; t[i] = k0 * a[i] + k1 * (a[x > 0 ? i - 1 : r] + a[x < w - 1 ? i + 1 : e]) + k2 * (a[x > 1 ? i - 2 : r] + a[x < w - 2 ? i + 2 : e]); }
  for (let y = 0; y < h; y++) { const r = y * w, u = y > 0 ? r - w : 0, U = y > 1 ? r - 2 * w : 0, e = (h - 1) * w, d = y < h - 1 ? r + w : e, D = y < h - 2 ? r + 2 * w : e; for (let x = 0; x < w; x++) o[r + x] = k0 * t[r + x] + k1 * (t[u + x] + t[d + x]) + k2 * (t[U + x] + t[D + x]); }
  return o;
}

// ── 2. муж ── эхлээд маш жижиг хэсгүүдэд (градиентийн «хонхор») хувааж, дараа нь хоорондын ялгарал багатайгаас нь эхлэн хос хосоор нэгтгэнэ → мод
function tree({ C, w, h }) {
  const n = w * h, [a0, a1, a2] = C; let G = new Float32Array(n);
  for (const a of C) for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) { const dx = a[x < w - 1 ? i + 1 : i] - a[x > 0 ? i - 1 : i], dy = a[y < h - 1 ? i + w : i] - a[y > 0 ? i - w : i]; G[i] += dx * dx + dy * dy; }
  for (let i = 0; i < n; i++) G[i] = Math.sqrt(G[i]); G = blur(G, w, h, .5, .25, 0);
  const P = new Int32Array(n), lab = new Int32Array(n); let m = 0;                 // цэг бүр хамгийн нам хөрш рүүгээ урсана
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { let b = i, g = G[i]; for (let q = y > 0 ? -1 : 0; q <= (y < h - 1 ? 1 : 0); q++) for (let p = x > 0 ? -1 : 0; p <= (x < w - 1 ? 1 : 0); p++) { const j = i + q * w + p, v = G[j]; if (v < g || (v === g && j < b)) { g = v; b = j; } } P[i] = b; }
  for (let i = 0; i < n; i++) { let r = i; while (P[r] !== r) r = P[r]; for (let j = i; P[j] !== r;) { const t = P[j]; P[j] = r; j = t; } }
  for (let i = 0; i < n; i++) if (P[i] === i) lab[i] = m++; for (let i = 0; i < n; i++) if (P[i] !== i) lab[i] = lab[P[i]];
  // хөрш мужуудын заагийн урт (cn) ба зааг хөндлөн өнгөний ялгарал (sm)
  const area = new Float64Array(2 * m), up = new Int32Array(2 * m).fill(-1), lam = new Float32Array(2 * m), cap = 1 << 19, T = new Int32Array(cap).fill(-1), M = m * 8, ea = new Int32Array(M), eb = new Int32Array(M), cn = new Float32Array(M), sm = new Float32Array(M), per = new Float64Array(m); let E = 0;
  for (let i = 0; i < n; i++) area[lab[i]]++;
  const add = (a, b, p, q) => { if (a > b) { const t = a; a = b; b = t; } let k = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) & (cap - 1); while (T[k] >= 0 && (ea[T[k]] !== a || eb[T[k]] !== b)) k = (k + 1) & (cap - 1); let e = T[k]; if (e < 0) { e = T[k] = E++; ea[e] = a; eb[e] = b; } const x = a0[p] - a0[q], y = a1[p] - a1[q], z = a2[p] - a2[q]; cn[e]++; sm[e] += Math.sqrt(x * x + y * y + z * z); per[a]++; per[b]++; };
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const a = lab[i]; if (x < w - 1 && lab[i + 1] !== a) add(a, lab[i + 1], x > 0 ? i - 1 : i, x < w - 2 ? i + 2 : i + 1); if (y < h - 1 && lab[i + w] !== a) add(a, lab[i + w], y > 0 ? i - w : i, y < h - 2 ? i + 2 * w : i + w); }
  const adj = Array.from({ length: m }, () => new Map()), node = Int32Array.from({ length: m }, (_, i) => i), ver = new Int32Array(E), ar = area.slice(0, m), dead = new Uint8Array(E); for (let e = 0; e < E; e++) { adj[ea[e]].set(eb[e], e); adj[eb[e]].set(ea[e], e); }
  // нэгтгэх үнэ: заагийн дундаж ялгарал; өчүүхэн муж хямд, зөвхөн нарийн үзүүрээрээ хүрэлцсэн муж үнэтэй
  const cost = e => { const a = ea[e], b = eb[e], A = Math.min(ar[a], ar[b]), c = cn[e] / Math.min(per[a], per[b]); return sm[e] / cn[e] * (A < 200 ? Math.sqrt(A / 200) : 1) * (c < .12 ? Math.min(3, Math.pow(.12 / c, .7)) : 1); };
  const cp = E * 8 + 64, hk = new Float32Array(cp), he = new Int32Array(cp), hv = new Int32Array(cp); let hn = 0;
  const push = e => { if (hn >= cp - 1) return; const k = cost(e); let i = hn++; while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; he[i] = he[p]; hv[i] = hv[p]; i = p; } hk[i] = k; he[i] = e; hv[i] = ver[e]; };
  const pop = () => { const k = hk[--hn], e = he[hn], v = hv[hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; he[i] = he[c]; hv[i] = hv[c]; i = c; } hk[i] = k; he[i] = e; hv[i] = v; };
  for (let e = 0; e < E; e++) push(e); let nn = m, cur = 0;
  while (hn) {
    const e = he[0], v = hv[0], k = hk[0]; pop(); if (dead[e] || ver[e] !== v) continue; const c = cost(e); if (c > k * 1.02 + 1e-6) { push(e); continue; }
    let a = ea[e], b = eb[e]; if (adj[a].size < adj[b].size) { const t = a; a = b; b = t; } cur = Math.max(cur, c); const z = nn++; up[node[a]] = up[node[b]] = z; lam[z] = cur; ar[a] += ar[b]; per[a] += per[b] - 2 * cn[e]; area[z] = ar[a]; node[a] = z; dead[e] = 1; adj[a].delete(b); adj[b].delete(a);
    for (const [q, f] of adj[b]) { adj[q].delete(b); const g = adj[a].get(q); if (g !== undefined) { cn[g] += cn[f]; sm[g] += sm[f]; dead[f] = 1; ver[g]++; push(g); } else { if (ea[f] === b) ea[f] = a; else eb[f] = a; adj[a].set(q, f); adj[q].set(a, f); ver[f]++; push(f); } } adj[b] = null;
  }
  return { lab, up, lam, area, nn };
}

// ── 3. контур ── маскын гадна захаар (муж баруун гарт) тойрно
function trace(on, sx, sy) {
  let y = sy; for (let q = sy; q >= 0; q--) if (on(sx, q)) y = q; const P = [], DX = [1, 0, -1, 0], DY = [0, 1, 0, -1], R = [[0, 0], [-1, 0], [-1, -1], [0, -1]], L = [[0, -1], [0, 0], [-1, 0], [-1, -1]]; let vx = sx, vy = y, d = 0, g = 0; const X0 = vx, Y0 = vy;
  do { P.push([vx + DX[d] / 2, vy + DY[d] / 2]); vx += DX[d]; vy += DY[d]; if (!on(vx + R[d][0], vy + R[d][1])) d = (d + 1) & 3; else if (on(vx + L[d][0], vy + L[d][1])) d = (d + 3) & 3; } while ((vx !== X0 || vy !== Y0 || d !== 0) && ++g < 3e5); return P;
}
function resample(P, ds) { const n = P.length, S = [0]; for (let i = 0; i < n; i++) S.push(S[i] + dist(P[i], P[(i + 1) % n])); const T = S[n], m = Math.max(12, Math.round(T / ds)), o = []; for (let k = 0, i = 0; k < m; k++) { const t = k * T / m; while (S[i + 1] < t) i++; const a = P[i], b = P[(i + 1) % n], u = (t - S[i]) / (S[i + 1] - S[i] || 1); o.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); } return o; }
function smooth(P, sig) { const n = P.length, r = Math.ceil(sig * 2.5), K = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sig * sig))), k = K.reduce((a, b) => a + b); return P.map((_, i) => { let x = 0, y = 0; for (let j = -r; j <= r; j++) { const p = P[(i + j + n * 9) % n], g = K[j + r]; x += p[0] * g; y += p[1] * g; } return [x / k, y / k]; }); }
const normals = (P, k) => P.map((_, i) => { const n = P.length, a = P[(i + n - k) % n], b = P[(i + k) % n], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return [y / l, -x / l]; });   // гадагш

// ── 4. ирмэг ── контурын цэг бүрээс гадагш татсан зүсэлтээр дээд нүүрний өнгө ДУУСАХ ирмэгийг сонгоно (сүүдэр, хажуу ханын ирмэг биш), дараа нь дэд-пикселээр нарийсгана
// Дээд нүүрний өнгө: контурын цэг бүрийн ойролцоох (4 мм) мужийн дундаж ба хэлбэлзэл
function face(V, on, Q, rad = 4) {
  const { C: [a, b, c], w, h, s, x0, y0 } = V, r = Math.max(6, Math.round(rad / s)), st = Math.max(1, Math.round(r / 7)), e = Math.max(2, Math.round(.5 / s)), F = []; let last = null;
  for (let i = 0; i < Q.length; i++) {
    if (i % 3 && last) { F.push(last); continue; } const X = Math.floor((Q[i][0] - x0) / s), Y = Math.floor((Q[i][1] - y0) / s); let n = 0, l = 0, p = 0, q = 0, z = 0;
    for (let y = Y - r; y <= Y + r; y += st) for (let x = X - r; x <= X + r; x += st) { if (x < e || y < e || x >= w - e || y >= h - e || !on(x, y) || !on(x - e, y) || !on(x + e, y) || !on(x, y - e) || !on(x, y + e)) continue; const j = y * w + x; n++; l += a[j]; p += b[j]; q += c[j]; z += a[j] * a[j] + b[j] * b[j] + c[j] * c[j]; }
    if (n > 5) last = [l / n, p / n, q / n, Math.max(0, z / n - (l * l + p * p + q * q) / (n * n))]; F.push(last || [128, 0, 0, 400]);
  }
  return F;
}
// wall: тухайн цэгт камер руу харсан хажуу ханын зурган дээрх өргөн (мм, харагдахгүй бол ≤ 0). [−Ri, Ro]: хайх зай
function edges(img, G, Q, N, F, wall, Ri, Ro, u) {
  const { data: d, width: W, height: H } = img, n = Q.length, dr = u / 2, wq = wall.map(w => w > 2.5 * u && w < 9 ? w : 0), wm = wq.reduce((a, b) => Math.max(a, b), 0), c = Math.ceil((Ri + (wm && wm + 1)) / dr) + 3, K = c + Math.ceil((Ro + wm + 1.2) / dr) + 3, row = K * 3, S = new Float32Array(n * row), T = new Float32Array(n * row);
  for (let i = 0, o = 0; i < n; i++) for (let k = -c; k < K - c; k++, o += 3) {
    const X = Q[i][0] + N[i][0] * k * dr, Y = Q[i][1] + N[i][1] * k * dr, z = 1 / (G[6] * X + G[7] * Y + G[8]), x = clamp((G[0] * X + G[1] * Y + G[2]) * z, 0, W - 1.01), y = clamp((G[3] * X + G[4] * Y + G[5]) * z, 0, H - 1.01), xi = x | 0, yi = y | 0, p = x - xi, q = y - yi, j = (yi * W + xi) * 4, e = j + W * 4, w0 = (1 - p) * (1 - q), w1 = p * (1 - q), w2 = (1 - p) * q, w3 = p * q;
    const r = d[j] * w0 + d[j + 4] * w1 + d[e] * w2 + d[e + 4] * w3, g = d[j + 1] * w0 + d[j + 5] * w1 + d[e + 1] * w2 + d[e + 5] * w3, b = d[j + 2] * w0 + d[j + 6] * w1 + d[e + 2] * w2 + d[e + 6] * w3; S[o] = .3 * r + .59 * g + .11 * b; S[o + 1] = (r - g) * WC; S[o + 2] = ((r + g) / 2 - b) * WC;
  }
  for (let i = 0; i < n; i++) { const a = ((i + n - 1) % n) * row, b = i * row, e = ((i + 1) % n) * row; for (let k = 0; k < row; k++) T[b + k] = S[a + k] * .25 + S[b + k] * .5 + S[e + k] * .25; }
  // үнэ: ирмэгээс дотогш «нүүрний биш» өнгө, гадагш (хана харагддаг бол ханын цаана) «нүүрний» өнгө байвал муу; тод ирмэг байвал сайн
  const U = new Float32Array(n * K).fill(50), D = new Float32Array(n * K), f = new Float32Array(K + 1), s = [new Float32Array(K + 1), new Float32Array(K + 1), new Float32Array(K + 1)], m0 = 3, reach = Math.round(1 / dr);
  for (let i = 0; i < n; i++) {
    const o = i * row, [l, a, b, v] = F[i], t2 = 1 / (30 + 6 * v), wk = Math.round(wq[i] / dr); let mx = m0;
    for (let k = 0; k < K; k++) { const L = T[o + k * 3], A = T[o + k * 3 + 1], B = T[o + k * 3 + 2], x = L - l, y = A - a, z = B - b; f[k + 1] = f[k] + Math.min(1, (x * x + y * y + z * z) * t2); s[0][k + 1] = s[0][k] + L; s[1][k + 1] = s[1][k] + A; s[2][k + 1] = s[2][k] + B; if (k > 1 && k < K - 2) { let e = 0; for (let j = 0; j < 3; j++) { const g = T[o + (k + 2) * 3 + j] - T[o + (k - 2) * 3 + j]; e += g * g; } D[i * K + k] = e = Math.sqrt(e); if (e > mx) mx = e; } }
    const lg = 1 / Math.log1p(mx / m0), E = k => Math.log1p(D[i * K + k] / m0) * lg, near = k => { let e = 0; for (let j = k - 4; j <= k + 4; j++) if (j > 1 && j < K - 2 && D[i * K + j] > e) e = D[i * K + j]; return Math.log1p(e / m0) * lg; };
    for (let k = 2; k < K - 2; k++) {
      const r = (k - c) * dr, main = r >= -Ri && r <= Ro, alt = wk && Math.abs(r + wq[i]) <= 1.2; if (r > Ro || r < -Ri - wm - 1) continue; const p = Math.min(K, k + 2 + wk), q = Math.min(K, p + reach); let w = 0;
      if (wk) { const h0 = k + 2, h1 = Math.min(K, Math.max(h0 + 1, k + wk - 2)), g = 1 / (h1 - h0), x = (s[0][h1] - s[0][h0]) * g, y = (s[1][h1] - s[1][h0]) * g, z = (s[2][h1] - s[2][h0]) * g, t = clamp((x * l + y * a + z * b) / (l * l + a * a + b * b + 1), .1, 1.15), e = Math.hypot(x - t * l, y - t * a, z - t * b); w = .8 * clamp((e - 14) / 14, 0, 1) + .5 * (1 - near(k + wk)); }   // хананы зурвас: материалын өнгөтэй, доод ирмэг нь яг тооцсон зайд байх ёстой
      U[i * K + k] = 2 * dr * (f[k - 1] + (q - p) - (f[q] - f[p])) - E(k) + w + .25 * Math.abs(r) / (Ri + Ro) + (main || alt ? 0 : 1.5);
    }
  }
  const { ks } = ribbon(U, n, K, 3, [0, .12, .3, .6]);
  return Q.map((q, i) => {                                                         // оргилыг парабол тааруулж нарийсгана
    let k = ks[i], b = k; for (let j = Math.max(3, k - 3); j <= Math.min(K - 4, k + 3); j++) if (D[i * K + j] > D[i * K + b]) b = j; const y0 = D[i * K + b - 1] || 0, y1 = D[i * K + b], y2 = D[i * K + b + 1] || 0, den = y0 - 2 * y1 + y2, o = den < 0 ? clamp((y0 - y2) / (2 * den), -1, 1) : 0, r = (b - c + o) * dr; return { p: [q[0] + N[i][0] * r, q[1] + N[i][1] * r], m: y1 };
  });
}
// Битүү туузан дагуу нийт үнэ нь хамгийн бага, тасралтгүй зам (Viterbi, 2 тойрог)
function ribbon(U, n, K, M, tc) {
  let cur = new Float32Array(K), nxt = new Float32Array(K); const from = new Int8Array(2 * n * K); for (let s = 0; s < 2 * n; s++) { const i = s % n; for (let k = 0; k < K; k++) { let b = 1e9, w = 0; for (let e = -M; e <= M; e++) { const j = k + e; if (j < 0 || j >= K) continue; const v = cur[j] + tc[e < 0 ? -e : e]; if (v < b) { b = v; w = e; } } nxt[k] = b + U[i * K + k]; from[s * K + k] = w; } const t = cur; cur = nxt; nxt = t; }
  let k = 0; for (let j = 1; j < K; j++) if (cur[j] < cur[k]) k = j; const ks = new Int32Array(n), h = n >> 1; for (let s = 2 * n - 1; s >= h; s--) { if (s < n + h) ks[s % n] = k; k += from[s * K + k]; } return { ks };
}

// Нарийн байрлал: гэрлийг шугаман болгоод (gamma-гүй) «нүүр | хана | дэвсгэр» гурван түвшинт загвар тааруулна. Хананы өргөн w-г камерын байрлалаас мэддэг тул
// дээд, доод ирмэг 1–2 пикселийн зайтай нийлж харагдсан ч дээд ирмэгийг нь олно. w ≤ 0 (хана харагдахгүй тал) бол нэг ирмэг, шаардлагатай бол нарийн сүүдэртэй хоёр ирмэг.
const LIN = Float32Array.from({ length: 256 }, (_, v) => Math.pow(v / 255, 2.2)), K0 = 8, KN = 29, RN = 33, cdf = x => { const t = 1 / (1 + .3275911 * Math.abs(x) / Math.SQRT2), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-x * x / 2); return x < 0 ? (1 - y) / 2 : (1 + y) / 2; };
function locate(img, G, Q, N, wall, sig, avg = 2) {
  const { data: d, width: W, height: H } = img, n = Q.length, row = KN * 3, S = new Float32Array(n * row), T = new Float32Array(n * row), U = new Float32Array(n), Z = new Float32Array(KN), J = new Float32Array(n * RN), Z2 = new Float32Array(n * RN), mn = [];
  const px = (X, Y) => { const z = 1 / (G[6] * X + G[7] * Y + G[8]); return [(G[0] * X + G[1] * Y + G[2]) * z, (G[3] * X + G[4] * Y + G[5]) * z]; }, tab = new Float32Array(256); for (let k = 0; k < 256; k++) tab[k] = cdf((k / 4 - 32) / sig); const Phi = q => tab[clamp(q + 128, 0, 255)];                       // q: ¼ пикселийн нэгжээр
  for (let i = 0; i < n; i++) { const a = px(...Q[i]), b = px(Q[i][0] + N[i][0], Q[i][1] + N[i][1]), l = dist(a, b), dx = (b[0] - a[0]) / l / 2, dy = (b[1] - a[1]) / l / 2; U[i] = 1 / l;
    for (let k = 0, o = i * row; k < KN; k++, o += 3) { const x = clamp(a[0] + dx * (k - K0), 0, W - 1.01), y = clamp(a[1] + dy * (k - K0), 0, H - 1.01), xi = x | 0, yi = y | 0, p = x - xi, q = y - yi, j = (yi * W + xi) * 4, e = j + W * 4, w0 = (1 - p) * (1 - q), w1 = p * (1 - q), w2 = (1 - p) * q, w3 = p * q; for (let c = 0; c < 3; c++) S[o + c] = LIN[d[j + c]] * w0 + LIN[d[j + 4 + c]] * w1 + LIN[d[e + c]] * w2 + LIN[d[e + 4 + c]] * w3; } }
  for (let i = 0; i < n; i++) for (let e = -avg; e <= avg; e++) { const a = ((i + e + n) % n) * row, b = i * row, g = (avg + 1 - Math.abs(e)) / (avg + 1) ** 2; for (let k = 0; k < row; k++) T[b + k] += S[a + k] * g; }
  // цэг бүрд бүх боломжит байрлалын (¼ пикселийн алхам) алдаа. Жин = 1 / гэрэл: бараан хэсгийн жижиг ялгаа ч тооцогдоно
  for (let i = 0; i < n; i++) {
    const o = i * row, gap = Math.round(wall[i] / U[i] * 4), two = gap >= 1 && gap <= 28, end = Math.min(KN, K0 + (two ? gap >> 1 : 0) + 7); let E = 0, best = 1e9; const w0 = [0, 1, 2].map(c => .55 * (T[o + c] + T[o + 3 + c] + T[o + 6 + c] + T[o + 9 + c]) / 4), mu = .02 / (w0[0] + w0[1] + w0[2] + .05);
    for (let k = 0; k < end; k++) { const a = T[o + k * 3], b = T[o + k * 3 + 1], c = T[o + k * 3 + 2], w = Z[k] = 1 / (a + b + c + .05); E += w * (a * a + b * b + c * c); } if (two) for (const v of w0) E += mu * v * v;                    // mu: «хана нь нүүрнээсээ арай бараан» гэсэн сул нөхцөл
    for (let r = 0; r < RN; r++) {
      let a00 = 0, a01 = 0, a02 = 0, a11 = two ? mu : 1e-9, a12 = 0, a22 = 1e-9; let x0 = 0, x1 = 0, x2 = 0, y0 = two ? mu * w0[0] : 0, y1 = two ? mu * w0[1] : 0, y2 = two ? mu * w0[2] : 0, z0 = 0, z1 = 0, z2 = 0;
      for (let k = 0, j = o; k < end; k++, j += 3) { const q = (k - K0) * 2 - (r - 16), A = Phi(q), B = two ? Phi(q - gap) : 0, w = Z[k], u = (1 - A) * w, v = (A - B) * w, t = B * w, l = T[j], m = T[j + 1], p = T[j + 2]; a00 += u * (1 - A); a01 += u * (A - B); a02 += u * B; a11 += v * (A - B); a12 += v * B; a22 += t * B; x0 += u * l; x1 += u * m; x2 += u * p; y0 += v * l; y1 += v * m; y2 += v * p; z0 += t * l; z1 += t * m; z2 += t * p; }
      a00 += 1e-9; const l10 = a01 / a00, l20 = a02 / a00, d1 = a11 - l10 * a01, m21 = a12 - l20 * a01, l21 = m21 / d1, d2 = a22 - l20 * a02 - l21 * m21; let q = (x0 * x0 + x1 * x1 + x2 * x2) / a00; { const a = y0 - l10 * x0, b = y1 - l10 * x1, c = y2 - l10 * x2; q += (a * a + b * b + c * c) / d1; if (two) { const e = z0 - l20 * x0 - l21 * a, f = z1 - l20 * x1 - l21 * b, g = z2 - l20 * x2 - l21 * c; q += (e * e + f * f + g * g) / d2; } }
      const v = Math.max(0, E - q) / end; J[i * RN + r] = v; if (v < best) best = v;
    } mn.push(best);
  }
  // контурын дагуу тасралтгүй, нийт алдаа хамгийн бага зам
  const s0 = mn.slice().sort((a, b) => a - b), noise = s0[s0.length >> 1] + 1e-6, k1 = .5 / noise; for (let i = 0; i < n; i++) for (let r = 0; r < RN; r++) { const v = (J[i * RN + r] - mn[i]) * k1; Z2[i * RN + r] = v > 6 ? 6 + Math.log(v - 5) : v; }
  const { ks } = ribbon(Z2, n, RN, 2, [0, .3, 1.2]), lv = (i, r, c) => { const x = clamp(K0 + 2 * r, 0, KN - 1.01), k = x | 0, f = x - k, o = i * row + c; return 255 * Math.pow(T[o + k * 3] * (1 - f) + T[o + k * 3 + 3] * f, 1 / 2.2); };
  const out = Q.map((q, i) => {
    let b = ks[i]; for (const j of [b - 1, b + 1]) if (j >= 0 && j < RN && J[i * RN + j] < J[i * RN + b]) b = j; const y0 = J[i * RN + b - 1], y1 = J[i * RN + b], y2 = J[i * RN + b + 1], x = b > 0 && b < RN - 1 && y0 + y2 > 2 * y1 ? clamp((y0 - y2) / (2 * (y0 - 2 * y1 + y2)), -.5, .5) : 0, r = (b - 16 + x) / 4, gap = clamp(wall[i] / U[i], 0, 7);
    let m = 0, m2 = 0; for (let c = 0; c < 3; c++) { const v = lv(i, r - 2, c); m += (lv(i, r + 2, c) - v) ** 2; if (gap > .5) m2 += (lv(i, r + gap + 2, c) - v) ** 2; } return { p: [q[0] + N[i][0] * r * U[i], q[1] + N[i][1] * r * U[i]], m: Math.sqrt(Math.max(m, m2)) };
  }); out.J = noise; return out;
}

// Зам дагуу ирмэг үнэхээр байгаа эсэх (0…1): замын хоёр талын дундаж өнгөний ялгаа, нүүрэн доторх ердийн хэлбэлзэлтэй харьцуулснаар. Q: замын цэгүүд
function proof(img, G, Q, u) {
  const { data: d, width: W, height: H } = img, n = Q.length, N = Q.map((_, i) => { const a = Q[Math.max(0, i - 2)], b = Q[Math.min(n - 1, i + 2)], l = dist(a, b) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; }), B = [[-9, -7], [-6, -4], [-3.2, -1.4], [1.4, 3.2]], S = B.map(() => new Float32Array(n * 3));
  for (let i = 0; i < n; i++) B.forEach(([a, b], k) => { for (let r = a; r <= b + .01; r += .6) { const X = Q[i][0] + N[i][0] * r * u, Y = Q[i][1] + N[i][1] * r * u, z = 1 / (G[6] * X + G[7] * Y + G[8]), x = clamp(Math.round((G[0] * X + G[1] * Y + G[2]) * z), 0, W - 1), y = clamp(Math.round((G[3] * X + G[4] * Y + G[5]) * z), 0, H - 1), j = (y * W + x) * 4, m = 1 / (Math.floor((b - a) / .6 + .02) + 1); S[k][i * 3] += (.3 * d[j] + .59 * d[j + 1] + .11 * d[j + 2]) * m; S[k][i * 3 + 1] += (d[j] - d[j + 1]) * WC * m; S[k][i * 3 + 2] += ((d[j] + d[j + 1]) / 2 - d[j + 2]) * WC * m; } });
  const M = S.map(a => { const o = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { let s = 0, k = 0; for (let e = Math.max(0, i - 3); e <= Math.min(n - 1, i + 3); e++) { s += a[e * 3 + c]; k++; } o[i * 3 + c] = s / k; } return o; }), D = (a, b, i) => Math.hypot(a[i * 3] - b[i * 3], a[i * 3 + 1] - b[i * 3 + 1], a[i * 3 + 2] - b[i * 3 + 2]);
  return Q.map((_, i) => clamp((D(M[2], M[3], i) - 1.2 * Math.max(D(M[0], M[1], i), D(M[1], M[2], i)) - 1.5) / 3, 0, 1));
}

// ── 5. шулуун ба нумд задлах ── динамик програмчлал: (алдаа + хэсэг бүрийн тогтмол үнэ)-ийн нийлбэр хамгийн бага байх хуваалт
// P: битүү контурын цэгүүд (мм), W: цэг бүрийн итгэл 0…1, sig: санамсаргүй алдаа (мм). Буцаах: [{arc, a, b}] — a, b нь цэгийн дугаар (b > a, n-ээс давж болно)
function split(P, W, sig, lam = 11, B = 340, from0 = -1) {
  const n = P.length, ds = P.reduce((s, p, i) => s + dist(p, P[(i + 1) % n]), 0) / n, kq = Math.max(2, Math.round(2 / ds)); let s0 = Math.max(0, from0), tm = -1;   // эхлэл: хамгийн огцом эргэлттэй цэг, дараа нь олдсон заагуудын аль эргэлзээгүй нь
  if (from0 < 0) for (let i = 0; i < n; i++) { const a = P[(i + n - kq) % n], b = P[i], c = P[(i + kq) % n], t = Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]))) * W[i]; if (t > tm) { tm = t; s0 = i; } }
  const cx = P.reduce((s, p) => s + p[0], 0) / n, cy = P.reduce((s, p) => s + p[1], 0) / n, F = Array.from({ length: 10 }, () => new Float64Array(n + 2)); for (let i = 0; i <= n; i++) { const p = P[(s0 + i) % n], w = W[(s0 + i) % n], x = p[0] - cx, y = p[1] - cy, z = x * x + y * y, v = [x, y, z, x * x, x * y, y * y, x * z, y * z, z * z, 1]; for (let k = 0; k < 10; k++) F[k][i + 1] = F[k][i] + w * v[k]; }
  const kap = Math.min(1, ds / 1.2) / (sig * sig), step = Math.max(1, Math.ceil(n / B)), I = []; for (let i = 0; i < n; i += step) I.push(i); if (n - I[I.length - 1] < step / 2 && I.length > 2) I.pop(); I.push(n);
  const seg = (a, b) => {                                                          // a…b цэгийг шулуун, нумаар ойролцоолох алдаа
    const N = F[9][b + 1] - F[9][a], len = (b - a) * ds; if (N < 3) return { c: lam, arc: 0 }; const m = F.map(f => (f[b + 1] - f[a]) / N), xx = m[3] - m[0] * m[0], xy = m[4] - m[0] * m[1], yy = m[5] - m[1] * m[1], tr = xx + yy, de = Math.sqrt((xx - yy) ** 2 + 4 * xy * xy), el = Math.max(0, (tr - de) / 2), D = xx * yy - xy * xy; let c = N * el * kap + lam, arc = 0;
    if (c > lam + 2.5 && b - a > 3 && D > 1e-9 * tr * tr) { const xz = m[6] - m[0] * m[2], yz = m[7] - m[1] * m[2], zz = m[8] - m[2] * m[2], A = (xz * yy - yz * xy) / D, C = (yz * xx - xz * xy) / D, r2 = m[2] - A * m[0] - C * m[1] + (A * A + C * C) / 4, r = Math.sqrt(Math.max(1e-6, r2)), e = Math.max(0, zz - A * xz - C * yz) / (4 * r2), sag = len < Math.PI * r ? r * (1 - Math.cos(len / r / 2)) : r, flat = sag < Math.max(.12, .001 * len), q = N * e * kap + lam + (flat ? .5 : 3); if (r > .8 && q < c) { c = q; arc = flat ? 0 : 1; } }
    return { c, arc };
  };
  const m = I.length, C = new Float64Array(m).fill(1e18), from = new Int32Array(m), kind = new Uint8Array(m); C[0] = 0;
  for (let j = 1; j < m; j++) for (let i = j - 1; i >= 0; i--) { if (C[i] + lam >= C[j]) continue; const q = seg(I[i], I[j]); if (C[i] + q.c < C[j]) { C[j] = C[i] + q.c; from[j] = i; kind[j] = q.arc; } }
  const S = []; for (let j = m - 1; j > 0; j = from[j]) S.unshift({ arc: kind[j], a: I[from[j]] + s0, b: I[j] + s0 });
  if (from0 >= 0 || S.length < 3) return S; let q = 1, bl = -1; for (let k = 1; k < S.length; k++) { const l = Math.min(S[k - 1].b - S[k - 1].a, S[k].b - S[k].a, .1 * n) + (S[k].arc !== S[k - 1].arc ? 1 : 0); if (l > bl) { bl = l; q = k; } } return split(P, W, sig, lam, B, S[q].a % n);
}

// ── 6. хэлбэр ── ойролцоо хэсгүүдийг нийлүүлж, булангийн бүдгэрлийг цэвэрлээд, шулуун/нумын огтлолцол, шүргэлтээр өнцгийн цэгийг гаргана
function circ(P) {                                                                 // алгебрын эхлэл + Гаусс–Ньютон
  const n = P.length; let x = 0, y = 0; for (const p of P) { x += p[0]; y += p[1]; } x /= n; y /= n; let a = 0, b = 0, c = 0, d = 0, e = 0, z0 = 0; for (const p of P) { const u = p[0] - x, v = p[1] - y; z0 += u * u + v * v; } z0 /= n; for (const p of P) { const u = p[0] - x, v = p[1] - y, z = u * u + v * v - z0; a += u * u; b += u * v; c += v * v; d += u * z; e += v * z; }
  const D = a * c - b * b; if (!(D > 1e-9 * (a + c) ** 2)) return null; let cx = (d * c - e * b) / D / 2, cy = (e * a - d * b) / D / 2, r = Math.sqrt(z0 + cx * cx + cy * cy); if (r > 5000) return null;
  for (let t = 0; t < 6; t++) { let A = 0, B = 0, C = 0, E = 0, F = 0, G = 0, H = 0, K = 0; for (const p of P) { const u = p[0] - x - cx, v = p[1] - y - cy, l = Math.hypot(u, v) || 1e-9, i = u / l, j = v / l, q = l - r; A += i * i; B += i * j; C += i; E += j * j; F += j; G += i * q; H += j * q; K += q; } const m = n, a1 = E * m - F * F, a2 = B * m - F * C, a3 = B * F - E * C, det = A * a1 - B * a2 + C * a3; if (Math.abs(det) < 1e-9) break; const dx = (G * a1 - B * (H * m - F * K) + C * (H * F - E * K)) / det, dy = (A * (H * m - F * K) - G * a2 + C * (B * K - H * C)) / det, dr = (A * (E * K - H * F) - B * (B * K - H * C) + G * a3) / det; cx += dx; cy += dy; r += dr; if (Math.abs(dx) + Math.abs(dy) + Math.abs(dr) < 1e-5) break; }
  return r > 0 && isFinite(r) ? { arc: 1, c: [cx + x, cy + y], r } : null;
}
const off = (s, p) => s.arc ? dist(p, s.c) - s.r : (p[0] - s.p[0]) * s.d[1] - (p[1] - s.p[1]) * s.d[0], rmsOf = (s, X) => Math.sqrt(X.reduce((a, p) => a + off(s, p) ** 2, 0) / X.length);
const line = X => { const l = fitLine(X), a = X[0], b = X[X.length - 1], f = (b[0] - a[0]) * l.d[0] + (b[1] - a[1]) * l.d[1] < 0 ? -1 : 1; return { arc: 0, p: l.p, d: [l.d[0] * f, l.d[1] * f] }; };
function robust(X, arc) { let I = X, s = null; for (let t = 0; t < 5; t++) { const q = arc ? circ(I) : line(I); if (!q) return s; s = q; const e = X.map(p => Math.abs(off(s, p))), m = e.slice().sort((a, b) => a - b)[X.length >> 1], lim = Math.max(.05, 3.5 * m), J = X.filter((_, i) => e[i] <= lim); if (J.length < Math.max(arc ? 5 : 3, X.length * .5) || J.length === I.length) break; I = J; } s.rms = rmsOf(s, I); return s; }
// Хоёр хэсгийн уулзах цэг. Бараг шүргэж байвал шүргэлтийн цэг (t = 1), үгүй бол g-д ойр огтлолцол
function joint(s, q, g) {
  if (!s.arc && !q.arc) { const x = Math.abs(s.d[0] * q.d[1] - s.d[1] * q.d[0]) > .02 ? meet(s, q) : null; return x && { x, t: 0 }; }
  if (s.arc && q.arc) { const D = dist(s.c, q.c); if (D < 1e-6) return null; const e = [(q.c[0] - s.c[0]) / D, (q.c[1] - s.c[1]) / D], tol = Math.max(.2, .02 * Math.min(s.r, q.r)); if (Math.abs(D - s.r - q.r) < tol) { const k = s.r + (D - s.r - q.r) / 2; return { x: [s.c[0] + e[0] * k, s.c[1] + e[1] * k], t: 1 }; } if (Math.abs(D - Math.abs(s.r - q.r)) < tol) { const f = s.r > q.r ? 1 : -1, k = (s.r + (D * f + q.r)) / 2 * f; return { x: [s.c[0] + e[0] * k, s.c[1] + e[1] * k], t: 1 }; } const a = (s.r ** 2 - q.r ** 2 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, s.r ** 2 - a * a)), X = [1, -1].map(f => [s.c[0] + e[0] * a - e[1] * h * f, s.c[1] + e[1] * a + e[0] * h * f]); return { x: dist(X[0], g) < dist(X[1], g) ? X[0] : X[1], t: 0 }; }
  const l = s.arc ? q : s, c = s.arc ? s : q, o = (c.c[0] - l.p[0]) * l.d[0] + (c.c[1] - l.p[1]) * l.d[1], f = [l.p[0] + l.d[0] * o, l.p[1] + l.d[1] * o], D = dist(f, c.c), tol = Math.max(.2, .02 * c.r); if (Math.abs(D - c.r) < tol && dist(f, g) < Math.sqrt(2 * c.r * tol) + 1.5) return { x: f, t: 1 }; if (D >= c.r) return { x: f, t: 1 }; const h = Math.sqrt(c.r ** 2 - D * D), X = [1, -1].map(k => [f[0] + l.d[0] * h * k, f[1] + l.d[1] * h * k]); return { x: dist(X[0], g) < dist(X[1], g) ? X[0] : X[1], t: 0 };
}
// Шулуун, нумын дагуу A-аас B хүртэл цэгүүд
function along(s, A, B, ds) {
  if (!s.arc) { const t = p => (p[0] - s.p[0]) * s.d[0] + (p[1] - s.p[1]) * s.d[1], a = t(A), b = t(B), k = Math.ceil(Math.abs(b - a) / ds); return b < a - 1 ? [] : Array.from({ length: k + 1 }, (_, i) => { const q = a + (b - a) * i / (k || 1); return [s.p[0] + s.d[0] * q, s.p[1] + s.d[1] * q]; }); }
  const a = Math.atan2(A[1] - s.c[1], A[0] - s.c[0]); let b = Math.atan2(B[1] - s.c[1], B[0] - s.c[0]); if (s.o > 0) while (b < a) b += TAU; else while (b > a) b -= TAU; if (Math.abs(b - a) > 4.7) return []; const k = Math.ceil(Math.abs(b - a) * s.r / ds); return Array.from({ length: k + 1 }, (_, i) => { const t = a + (b - a) * i / (k || 1); return [s.c[0] + s.r * Math.cos(t), s.c[1] + s.r * Math.sin(t)]; });
}
// Контур → {outline, rms, sup} эсвэл {circle, rms, sup}. sup: ирмэг нь зурагт үнэхээр харагдаж, хэлбэртэйгээ таарсан хэсгийн хувь
function shape(P, W0, u, proofOf = null, round = false) {
  const W = W0.slice();
  const n = P.length, ds = P.reduce((s, p, i) => s + dist(p, P[(i + 1) % n]), 0) / n, at = i => P[((i % n) + n) % n], tol = Math.max(.28, 1.2 * u), max = (s, X) => { const e = X.map(p => Math.abs(off(s, p))).sort((a, b) => a - b), m = e[e.length - 1]; return m > (s.arc ? 1.7 : 3) * tol ? m : Math.min(m, 1.6 * e[Math.floor(e.length * .95)]); }, sure = (E, k) => E.filter(e => e.w > .25 && e.d < k).length / n;
  const cut = (a, b, mm) => { const X = [], Y = [], k = Math.min(Math.round(mm / ds), Math.floor((b - a) * .2)); for (let i = a + k; i <= b - k; i++) { const j = ((i % n) + n) % n; Y.push(P[j]); if (W[j] > .3) X.push(P[j]); } return X.length >= 5 && X.length > Y.length * .3 ? X : Y; };   // a…b хэсгийн найдвартай цэгүүд, хоёр үзүүрээс нь mm хасна
  { const X = cut(0, n - 1, 0), c = robust(X, 1); if (c) { const e = X.map(p => Math.abs(off(c, p))).sort((a, b) => a - b); if (e[Math.floor(X.length * (round ? .6 : .92))] < Math.max(tol * .8, .003 * c.r)) return { circle: { c: c.c, r: c.r }, rms: c.rms, sup: sure(P.map((p, i) => ({ w: W[i], d: Math.abs(off(c, p)) })), tol) }; } }
  let S = split(P, W, Math.max(.05, .3 * u)).map(s => ({ arc: s.arc, a: s.a % n })); if (S.length < 2) return null; const M = () => S.length, id = k => ((k % M()) + M()) % M(), end = k => { const a = S[id(k)].a; let b = S[id(k + 1)].a; while (b <= a) b += n; return b; }, len = k => (end(k) - S[id(k)].a) * ds;
  const fitAll = () => S.forEach((s, k) => { const X = cut(s.a, end(k), 1), f = robust(X, s.arc) || robust(X, 0); S[k] = { a: s.a, gap: s.gap, ...f }; if (f.arc) { let o = 0; for (let i = 1; i < X.length; i++) o += (X[i - 1][0] - f.c[0]) * (X[i][1] - f.c[1]) - (X[i - 1][1] - f.c[1]) * (X[i][0] - f.c[0]); S[k].o = o > 0 ? 1 : -1; } });
  // хөрш хоёр хэсэг нэг шулуун эсвэл нэг нуманд багтвал нийлүүлнэ
  const join = () => { while (M() > 2) { let best = null; for (let k = 0; k < M(); k++) { const X = cut(S[k].a, end(k) + end(k + 1) - S[id(k + 1)].a, 1); if (X.length < 4) continue; const l = line(X), c = circ(X), a = max(l, X), b = c && c.r > 1 && c.r < 3000 ? max(c, X) : 9, r = a <= tol || (rmsOf(l, X) < tol / 2 && X.every(p => Math.abs(off(l, p)) < 2.2 * tol)) ? { arc: 0, m: a } : b <= tol * .9 ? { arc: 1, m: b } : null; if (r && (!best || r.m < best.m)) best = { ...r, k }; } if (!best) return; S[best.k] = { arc: best.arc, a: S[best.k].a }; S.splice(id(best.k + 1), 1); } };
  // богино хэсгүүдийн хоёр талын урт хөрш нь контурт тулж огтлолцдог бол тэр нь хурц булан (бүдгэрлээс болж дугуйрч харагдсан)
  const corners = () => {
    fitAll(); const small = k => len(k) < 3.3 || (S[id(k)].arc && S[id(k)].r < 1.3);
    for (let k = 0; k < M() && M() > 3; k++) {
      if (!small(k) || small(k - 1)) continue; let j = k, L = 0; while (j - k < M() - 2 && small(j)) L += len(j++); if (small(j) || L > 9) continue; const p = S[id(k - 1)], q = S[id(j)], a = S[k].a, X = joint(p, q, at(a + Math.round(L / ds / 2))); if (!X) continue;
      let d = 1e9, t0 = a; for (let t = a - Math.round(3 / ds); t <= a + Math.round((L + 3) / ds); t++) { const e = dist(at(t), X.x); if (e < d) { d = e; t0 = t; } } const co = !p.arc && !q.arc ? Math.sqrt(Math.max(.01, (1 - (p.d[0] * q.d[0] + p.d[1] * q.d[1])) / 2)) : 0, half = co ? Math.sqrt(1 - Math.min(.98, co * co)) : .7; if (d > Math.max(.4, 1.8 * u, 1.2 * (1 / half - 1))) continue;
      const del = new Set(); for (let t = k; t < j; t++) del.add(S[id(t)]); q.a = ((t0 % n) + n) % n; S = S.filter(s => !del.has(s)); fitAll(); k = -1;
    }
  };
  // нэг шулууны дундах жижиг хонхор, товгор (ирмэг дээрх толбо, судал)
  const level = () => { for (let i = 0; i < M(); i++) for (let k = 4; k >= 2; k--) { if (M() <= k + 1) continue; const p = S[i], q = S[id(i + k)]; if (p.arc || q.arc || p.d[0] * q.d[0] + p.d[1] * q.d[1] < .999) continue; let L = 0; for (let j = 1; j < k; j++) L += len(i + j); if (L > 12) continue; const X = cut(p.a, end(i) + Math.round(L / ds) + end(i + k) - q.a, 1), l = L < 5 ? robust(X, 0) : line(X), rough = L < 5 && len(i) + len(i + k) > 5 * L; if (!rough && rmsOf(l, X) > tol * .6 || X.some(x => Math.abs(off(l, x)) > (rough ? 2.2 : 2.3 * tol)) || Math.abs(off(l, p.p)) > tol || Math.abs(off(l, q.p)) > tol) continue; const del = new Set(); for (let j = 1; j <= k; j++) del.add(S[id(i + j)]); S = S.filter(s => !del.has(s)); fitAll(); i = -1; break; } };
  join(); corners(); join(); corners(); fitAll(); level();
  // дугуй сэлбэгийн нэг талд сүүдэр наалдсан бол: контурын ихэнх нь нэг тойрогт таарч, үлдсэн хэсэгт нь тойргийн дагуу ирмэг харагдаж байх ёстой
  if (proofOf && n > 60) { let c = null, k = 0; for (let t = 0; t < 240; t++) { const a = (t * 7919) % n, q = circ([P[a], P[(a + Math.floor(n * (.2 + (t % 7) * .04))) % n], P[(a + Math.floor(n * (.5 + (t % 5) * .05))) % n]]); if (!q || q.r < 5) continue; let m = 0; for (let i = 0; i < n; i += 3) if (Math.abs(off(q, P[i])) < tol) m++; if (m > k) { k = m; c = q; } }
    if (c && k * 3 > .5 * n) { const I = P.filter(p => Math.abs(off(c, p)) < tol), f = robust(I, 1); if (f) { const bad = P.map(p => Math.abs(off(f, p)) > 2 * tol), m = bad.filter(Boolean).length, ring = ringOf(f, ds), pr = proofOf(ring), miss = pr.filter((_, i) => { const w = ring[i]; let d = 9; for (let j = 0; j < n; j += 2) if (!bad[j]) d = Math.min(d, dist(P[j], w)); return d > 1.5; }); const beyond = P.filter((p, i) => bad[i] && off(f, p) > 0).length > .8 * m; let clean = 0; S.forEach((s, k) => { if (len(k) > .08 * n * ds && s.rms < tol / 3 && !(s.arc && s.r > .5 * f.r && beyond)) for (let i = s.a; i < end(k); i++) if (bad[i % n]) clean++; }); if (m > .03 * n && m < .5 * n && clean < .5 * m && miss.length && miss.reduce((a, b) => a + b, 0) / miss.length > .2) return { circle: { c: f.c, r: f.r }, fixed: 1, rms: f.rms, sup: 1 - m / n }; } } }
  // хоёр урт цэвэр хэсгийн хооронд олон жижиг хэсэг байвал муж сүүдэр, толбо руу «гоожсон» байж магадгүй: урт хэсгүүдийг үргэлжлүүлж холбоод, тэр зам дээр ирмэг харагдаж байвал сольно
  let fixed = 0, doubt = 0; for (let t = 0; proofOf && t < 4 && M() > 2 && M() <= 30; t++) {
    const per = n * ds, big = k => len(k) >= Math.max(9, .05 * per) && S[id(k)].rms < tol / 2; let best = null;
    for (let i = 0; i < M(); i++) { if (!big(i)) continue; let L = 0, lam = 0;
      for (let j = i + 1; j < i + M() && L < .4 * per; L += len(j), lam += S[id(j)].arc ? 14 : 11, j++) {
        if (j < i + 2 || !big(j)) continue; const p = S[i], q = S[id(j)], a = end(i), b = a + Math.round(L / ds), same = p.arc === q.arc && cut(q.a, end(j), 1).filter(x => Math.abs(off(p, x)) > tol).length === 0, X = same ? null : joint(p, q, at((a + b) >> 1)); if (!same && !(X && dist(X.x, at((a + b) >> 1)) < L + 3)) continue;
        const A = at(a - Math.round(1.5 / ds)), Z = at(b + Math.round(1.5 / ds)), way = same ? along(p, A, Z, ds) : [...along(p, A, X.x, ds), ...along(q, X.x, Z, ds)]; if (way.length < 5 || way.length * ds > L * 2.5 + 20) continue;
        const pr = proofOf(way), dv = pr.filter((_, k) => { for (let e = a - 8; e <= b + 8; e += 2) if (dist(at(e), way[k]) < .6) return false; return true; }), miss = dv.reduce((s, e) => s + 1 - e, 0) * ds / 1.2 * 4, mf = dv.length ? miss / (dv.length * ds / 1.2 * 4) : 0; let c0 = lam; for (let k = a; k < b; k++) c0 += (1 - W[k % n]) * ds / 1.2 * 4;
        const gain = c0 - miss; if ((gain > 5 && (same || !(p.arc && q.arc) || mf < .2) && (mf < .6 || (j - i > 4 && miss < .6 * c0)) || (same && p.arc && len(i) + len(j) > .55 * TAU * p.r && mf < .85 && j - i > 3)) && (!best || gain > best.gain)) { let t = 0; if (X && !p.arc && !q.arc) { const m = way.reduce((m, w, k) => dist(w, X.x) < dist(way[m], X.x) ? k : m, 0); let e = m, f = m; while (e > 0 && pr[e] < .5) e--; while (f < way.length - 1 && pr[f] < .5) f++; t = (f - e) / 2 * ds; } best = { gain, i, j, a, b, same, x: X && X.x, t, mf }; }
      } }
    if (!best) break; const { i, j, a, b, same, x, t: gap } = best, q = S[id(j)], del = new Set(); for (let k = i + 1; k < j; k++) del.add(S[id(k)]); if (same) del.add(q); else { let d = 1e9; for (let k = a; k <= b; k++) { const e = dist(at(k), x); if (e < d) { d = e; q.a = k % n; } } q.gap = Math.max(.01, gap); } for (let k = a; k <= b; k++) W[k % n] = 0; S = S.filter(s => !del.has(s)); fixed++; doubt = Math.max(doubt, best.mf); if (M() > 1) fitAll();
  }
  if (M() === 1 && S[0].arc) return { circle: { c: S[0].c, r: S[0].r }, fixed, rms: S[0].rms, sup: sure(P.map((p, i) => ({ w: W[i], d: Math.abs(off(S[0], p)) })), tol) }; if (M() < 2) return null;
  // өнцгийн цэгүүд; эргэж харсан, хэт богино шулуун гарвал хасаад дахин
  const drop = (p, q, g) => { const f = l => { const t = (g[0] - l.p[0]) * l.d[0] + (g[1] - l.p[1]) * l.d[1]; return [l.p[0] + l.d[0] * t, l.p[1] + l.d[1] * t]; }; if (!p.arc && !q.arc) { const a = f(p), b = f(q); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; } return p.arc ? q.arc ? g : f(q) : f(p); };   // огтлолцол тодорхойгүй бол контурын цэгийг шулуун дээр нь буулгана
  let J; for (let t = 0; t < 6; t++) {
    J = S.map((s, k) => { const g = at(s.a), x = joint(S[id(k - 1)], s, g); return x && (s.gap || dist(x.x, g) < (s.arc || S[id(k - 1)].arc ? 1.2 + .1 * Math.min(len(k), len(k - 1)) : 4)) ? x : { x: drop(S[id(k - 1)], s, g), t: 0 }; });
    const bad = S.findIndex((s, k) => !s.arc && (J[id(k + 1)].x[0] - J[k].x[0]) * s.d[0] + (J[id(k + 1)].x[1] - J[k].x[1]) * s.d[1] < .8); if (bad < 0 || M() < 4) break; S.splice(bad, 1); fitAll();
  }
  // хоёр шулууны хоорондох шүргэсэн нум: радиусыг шүргэлтийн нөхцөлтэй дахин тааруулна
  S.forEach((s, k) => { const p = S[id(k - 1)], q = S[id(k + 1)]; if (!s.arc || p.arc || q.arc || p === q || !J[k].t || !J[id(k + 1)].t) return; const X = meet(p, q); if (!X) return; const cs = -(p.d[0] * q.d[0] + p.d[1] * q.d[1]), h = Math.acos(clamp(cs, -1, 1)) / 2, m = [q.d[0] - p.d[0], q.d[1] - p.d[1]], l = Math.hypot(...m), g = 1 / Math.sin(h); if (!(g < 12)) return; const Y = cut(s.a, end(k), .5); let r = s.r; for (let t = 0; t < 8; t++) { let a = 0, b = 0; const c = [X[0] + m[0] / l * r * g, X[1] + m[1] / l * r * g]; for (const y of Y) { const D = dist(y, c), j = -((y[0] - c[0]) * m[0] + (y[1] - c[1]) * m[1]) / (l * D) * g - 1; a += j * j; b += j * (D - r); } r -= b / (a || 1); } if (!(r > .5 && r < s.r * 1.6 && r > s.r * .6)) return; const T = r / Math.tan(h); Object.assign(s, { c: [X[0] + m[0] / l * r * g, X[1] + m[1] / l * r * g], r }); J[k] = { x: [X[0] - p.d[0] * T, X[1] - p.d[1] * T], t: 1 }; J[id(k + 1)] = { x: [X[0] + q.d[0] * T, X[1] + q.d[1] * T], t: 1 }; });
  const outline = S.map((s, k) => { const a = J[k].x, b = J[id(k + 1)].x; if (!s.arc) return { type: 'line', a, b }; const m = at(Math.round((s.a + end(k)) / 2)), ccw = (m[0] - a[0]) * (b[1] - m[1]) - (m[1] - a[1]) * (b[0] - m[0]) < 0; return arcBy(a, b, s.c, s.r, ccw); });
  S.forEach((s, k) => { const i = outline.findIndex(o => o.type === 'line' && dist(o.a, J[k].x) < 1e-9); if (!(s.gap > 1.5) || s.arc || i < 0) return; const q = outline[i], p = outline[(i + outline.length - 1) % outline.length], t = Math.min(s.gap, dist(p.a, p.b) * .45, dist(q.a, q.b) * .45), a = [q.a[0] - S[id(k - 1)].d[0] * t, q.a[1] - S[id(k - 1)].d[1] * t], b = [q.a[0] + s.d[0] * t, q.a[1] + s.d[1] * t], x = S[id(k - 1)].d, h = t * Math.tan(Math.acos(clamp(-(x[0] * s.d[0] + x[1] * s.d[1]), -1, 1)) / 2), cr = x[0] * s.d[1] - x[1] * s.d[0], f = cr > 0 ? 1 : -1; if (p.type !== 'line') return; p.b = a; q.a = b; outline.splice(i, 0, { type: 'arc', a, b, c: [a[0] - x[1] * h * f, a[1] + x[0] * h * f], r: h, ccw: cr < 0 }); });   // зассан буланд ирмэг харагдаагүй хэсгийн уртаар түр дугуйралт тавина: дараагийн нарийсгалтын эхлэл
  const E = []; S.forEach((s, k) => { for (let i = s.a; i < end(k); i++) { const p = at(i); E.push({ w: W[i % n], d: Math.min(Math.abs(off(s, p)), i - s.a < 8 / ds ? Math.abs(off(S[id(k - 1)], p)) : 9, end(k) - i < 8 / ds ? Math.abs(off(S[id(k + 1)], p)) : 9) }); } }); const G = E.filter(e => e.w > .25);
  return { outline, fixed, doubt, rms: Math.sqrt(G.reduce((s, e) => s + Math.min(1, e.d) ** 2, 0) / (G.length || 1)), sup: sure(E, tol) };
}
const ringOf = ({ c, r }, st) => { const k = Math.max(48, Math.ceil(TAU * r / st)); return Array.from({ length: k }, (_, i) => [c[0] + r * Math.cos(TAU * i / k), c[1] + r * Math.sin(TAU * i / k)]); };
// Хүрээг олон цэгтэй битүү контур болгоно (нумыг st мм алхмаар)
export function pathOf(O, st = 1, straight = st) { return O.flatMap(s => { if (s.type === 'line') { const k = Math.max(1, Math.ceil(dist(s.a, s.b) / straight)); return Array.from({ length: k }, (_, i) => [s.a[0] + (s.b[0] - s.a[0]) * i / k, s.a[1] + (s.b[1] - s.a[1]) * i / k]); } const a = Math.atan2(s.a[1] - s.c[1], s.a[0] - s.c[0]); let b = Math.atan2(s.b[1] - s.c[1], s.b[0] - s.c[0]); if (s.ccw) while (b >= a - 1e-9) b -= TAU; else while (b <= a + 1e-9) b += TAU; const k = Math.max(4, Math.ceil(Math.abs(b - a) * Math.max(s.r / st, 5))); return Array.from({ length: k }, (_, i) => { const t = a + (b - a) * i / k; return [s.c[0] + s.r * Math.cos(t), s.c[1] + s.r * Math.sin(t)]; }); }); }
// Хоёр урт шулууны хоорондох хэсэг «хачин» (толбо, сүүдэрт гажсан) бөгөөд бусад булангууд нь ижил радиустай бол тэр радиусаар нөхнө. Таамаг тул анхааруулга хэвээр үлдэнэ
function patch(O, deep = 0) {
  if (deep > 5) return null;
  const per = O.reduce((a, o) => a + segLen(o), 0), n = O.length, big = o => o.type === 'line' && segLen(o) > Math.max(10, .06 * per); let done = false;
  for (let i = 0; i < n; i++) {
    if (!big(O[i])) continue; let j = i + 1, L = 0; while (j < i + n && !big(O[j % n])) L += segLen(O[j++ % n]); if (j === i + 1 || j >= i + n || L > .3 * per) continue; const run = []; for (let k = i + 1; k < j; k++) run.push(O[k % n]); const p = O[i], q = O[j % n]; if (!odd([p, ...run, q])) continue;
    const fil = O.filter((o, k) => o.type === 'arc' && !run.includes(o) && big(O[(k + n - 1) % n]) && big(O[(k + 1) % n])).map(o => o.r).sort((a, b) => a - b), r = fil[fil.length >> 1], same = fil.filter(v => Math.abs(v - r) < .06 * r + .2).length; if (!fil.length || !(same >= 2 || (run.length === 1 && run[0].type === 'arc' && Math.abs(run[0].r / r - 1) < .4))) continue;
    const lp = line([p.a, p.b]), lq = line([q.a, q.b]), X = meet(lp, lq), c = lp.d[0] * lq.d[0] + lp.d[1] * lq.d[1]; if (!X || Math.abs(c) > .5) continue; const t = r * Math.tan(Math.acos(c) / 2), a = [X[0] - lp.d[0] * t, X[1] - lp.d[1] * t], b = [X[0] + lq.d[0] * t, X[1] + lq.d[1] * t], f = lp.d[0] * lq.d[1] - lp.d[1] * lq.d[0] > 0 ? 1 : -1; if (dist(a, p.b) > .4 * segLen(p) || dist(b, q.a) > .4 * segLen(q)) continue;
    p.b = a; q.a = b; const arc = { type: 'arc', a, b, c: [a[0] - lp.d[1] * r * f, a[1] + lp.d[0] * r * f], r, ccw: f < 0 }, del = new Set(run); O = O.flatMap(o => o === p ? [p, arc] : del.has(o) ? [] : [o]); return patch(O, deep + 1) || O;
  } return done ? O : null;
}
// Хоёр үзүүр нь яг a, b дээр байх нум (төвийг бага зэрэг шилжүүлж үзүүртэй нь тааруулна)
function arcBy(a, b, c, r, ccw) { const L = dist(a, b); if (L < 1e-6) return { type: 'arc', a, b, c, r, ccw }; const M = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], e = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], h = (c[0] - M[0]) * e[0] + (c[1] - M[1]) * e[1]; return { type: 'arc', a, b, c: [M[0] + e[0] * h, M[1] + e[1] * h], r: Math.hypot(h, L / 2), ccw }; }

// ── 7. гол функц ──
// Сэлбэг дээр дарсан tap (px) цэгээс хүрээ, нүхийг олно. h: дээд ирмэгийн өндөр (мм). Олдохгүй бол null
export function findPart(img, gray, pose, { h = 0, tap = null, ref = null, log = null } = {}) {
  const H = planeH(pose, h), G = inv(H), kf = h / pose.height, foot = [pose.C[0], pose.C[1]], W = img.width, Ht = img.height, w0 = Math.sign(H[6] * W / 2 + H[7] * Ht / 2 + H[8]);
  const vis = []; for (let j = 0; j <= 10; j++) for (let i = 0; i <= 10; i++) { const p = [W * i / 10, Ht * j / 10], q = applyH(H, p); if ((H[6] * p[0] + H[7] * p[1] + H[8]) * w0 > 0 && dist(q, foot) < 3.7 * pose.height) vis.push(q); } if (vis.length < 9) return null;
  const X = vis.map(p => p[0]), Y = vis.map(p => p[1]), all = [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)], sheet = ref?.sheet, ring = [];
  if (sheet) for (let t = .01; t < 1; t += .004) for (const d of [2.5, 4.5]) for (const p of [[t * sheet.w, d], [t * sheet.w, sheet.h - d], [d, t * sheet.h], [sheet.w - d, t * sheet.h]]) ring.push(applyH(H, projectPoint(pose, [p[0], p[1], 0])));   // цаасны захын зурвас: үүнийг агуулсан муж бол цаас өөрөө
  const look = ([x0, y0, x1, y1], N, smin) => { const s = Math.max(smin, Math.sqrt((x1 - x0) * (y1 - y0) / N)), V = topView(img, G, x0, y0, Math.ceil((x1 - x0) / s), Math.ceil((y1 - y0) / s), s); return { V, T: tree(V) }; };
  const scale = m => { const a = applyH(G, m), b = applyH(G, [m[0] + 1, m[1]]), c = applyH(G, [m[0], m[1] + 1]); return 2 / (dist(a, b) + dist(a, c)); };                                                 // нэг пиксел хэдэн мм
  const big = look(all, 3.2e5, .2); if (!tap) return largest(big, m => findPart(img, gray, pose, { h, tap: applyH(G, m), ref, log }), ring);
  const m = applyH(H, tap), u = scale(m), A = levels(big, m, ring, .25); if (log && A) log.push({ coarse: A.lim, area: big.T.area[A.P[Math.max(0, A.lim - 1)]] * big.V.s ** 2 }); if (!A || A.lim < 1) return null;
  const bv = big.V, rest = ring.filter(p => { const x = Math.floor((p[0] - bv.x0) / bv.s), y = Math.floor((p[1] - bv.y0) / bv.s); return !(x >= 0 && y >= 0 && x < bv.w && y < bv.h && A.lev[y * bv.w + x] < A.lim); }), size = big.T.area[A.P[A.lim - 1]] * bv.s ** 2;   // сэлбэг дарсан хэсгийг цаасны захын зурвасаас хасна
  let box = grow(A.box(A.lim - 1), 8, all), res = null;
  const t0 = performance.now(); for (let t = 0; t < 3 && (!t || performance.now() - t0 < 2200); t++) {
    const { V, T } = look(box, 3.5e5, Math.max(.15, 1.5 * u)), L = levels({ V, T }, m, rest, .03, all), r = L && L.lim > 0 ? outer(img, G, V, T, L, m, { u, kf, foot, size, log }) : null, b = Math.max(box[2] - box[0], box[3] - box[1]);
    if (r && (!res || res.touch || r.q > res.q)) res = r; if (r && r.q > .6 && !r.touch) break; box = grow(box, r && r.touch ? b * .35 : Math.max(50, b * .6), all);   // бүтэн багтаагүй, эсвэл тодорхойгүй бол өргөн талбайгаар дахин
  }
  if (!res) return null;
  const part = finish(img, gray, H, G, res, { u, kf, foot }); if (!part) return null;
  if (sheet) { const c = applyH(H, projectPoint(pose, [sheet.w / 2, sheet.h / 2, 0])), P = part.size.pts, a = Math.max(sheet.w, sheet.h), b = Math.min(sheet.w, sheet.h); if (Math.abs(part.size.w / a - 1) < .05 && Math.abs(part.size.h / b - 1) < .05 && dist(c, [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2]) < .06 * a) return null; }   // цаас өөрөө
  return part;
}
const grow = (b, d, all) => { const p = Math.max(d, .12 * Math.max(b[2] - b[0], b[3] - b[1])); return [Math.max(all[0], b[0] - p), Math.max(all[1], b[1] - p), Math.min(all[2], b[2] + p), Math.min(all[3], b[3] + p)]; };
// Дарсан цэгийг агуулсан, бие биедээ багтсан мужуудын дараалал. lev[i]: тухайн нүд хэд дэх шатанд нэмэгдсэн. lim: дэвсгэр, цаас болж хувирах шат
function levels({ V, T }, m, ring, edge, all) {
  const { w, h, s, x0, y0, out } = V, tx = Math.floor((m[0] - x0) / s), ty = Math.floor((m[1] - y0) / s); if (tx < 0 || ty < 0 || tx >= w || ty >= h || out[ty * w + tx]) return null;
  const P = []; for (let v = T.lab[ty * w + tx]; v >= 0; v = T.up[v]) P.push(v); const Lv = new Int32Array(T.nn).fill(-1); P.forEach((v, i) => Lv[v] = i); for (let v = T.nn - 1; v >= 0; v--) if (Lv[v] < 0) Lv[v] = Lv[T.up[v]]; const lev = new Int32Array(w * h); for (let i = 0; i < lev.length; i++) lev[i] = Lv[T.lab[i]];
  const n = P.length, B = new Int32Array(n + 1), R = new Int32Array(n + 1); let nb = 0, nr = 0; const rim = (x, y) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const i = y * w + x; if (out[i]) return; nb++; B[lev[i]]++; };
  if (all) { for (let x = 0; x < w; x++) { rim(x, 0); rim(x, h - 1); } for (let y = 0; y < h; y++) { rim(0, y); rim(w - 1, y); } } else for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (!out[i] && (x === 0 || y === 0 || x === w - 1 || y === h - 1 || out[i - 1] || out[i + 1] || out[i - w] || out[i + w])) { nb++; B[lev[i]]++; }
  for (const p of ring) { const x = Math.floor((p[0] - x0) / s), y = Math.floor((p[1] - y0) / s); if (x >= 0 && y >= 0 && x < w && y < h && !out[y * w + x]) { nr++; R[lev[y * w + x]]++; } }
  let lim = 0, b = 0, r = 0; for (; lim < n; lim++) { b += B[lim]; r += R[lim]; if (b > edge * nb || r > .35 * Math.max(nr, ring.length * .15)) break; }
  return { P, lev, lim, tx, ty, box: k => { let a = w, c = h, d = 0, e = 0; for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (lev[i] <= k) { if (x < a) a = x; if (x > d) d = x; if (y < c) c = y; if (y > e) e = y; } return [x0 + a * s, y0 + c * s, x0 + (d + 1) * s, y0 + (e + 1) * s]; } };
}
// Гадна хүрээ: шатуудаас ирмэг нь хамгийн тогтвортойг сонгож, нарийсгаад хэлбэрт хувиргана
function outer(img, G, V, T, { P, lev, lim, tx, ty }, m, { u, kf, foot, size, log }) {
  const { w, h, s, x0, y0, out } = V, C = []; for (let i = 0; i < Math.min(lim, P.length - 1); i++) { const A = T.area[P[i]] * s * s; if (A >= 25) C.push({ i, A, g: Math.log((T.lam[P[i + 1]] + 1.5) / (T.lam[P[i]] + 1.5)) * Math.min(1, .15 + 3 * A / size) }); } C.sort((a, b) => b.g - a.g);
  const pick = C.filter(c => c.g > .2 * C[0].g).slice(0, 12), done = []; let tries = 0;
  const t0 = performance.now(); let best = null; const test = (c, on) => {
    const K = trace(on, tx, ty).map(p => [x0 + p[0] * s, y0 + p[1] * s]), num = S => S.outline ? S.outline.length : 1, form = (Z, see, round) => shape(Z.map(z => z.p), Z.map(z => clamp((z.m - 2) / 5, .02, 1)), u, see, round); let Z = refine(img, G, V, on, K, 1, { u, kf, foot }), S = Z && form(Z); if (!S) return;
    if (S.sup < .97 || S.rms > .08 || (S.outline && (odd(S.outline) || S.outline.some(o => segLen(o) < 4)))) {   // цэвэр биш: гоожсон хэсгийг засаад, олсон хүрээнээсээ эхлэн дахин нарийсгана; илүү энгийн бөгөөд ирмэгтэйгээ таарсныг нь авна
      const F = form(Z, Q => proof(img, G, Q, u)) || S, W = F.fixed ? F : S, Z2 = num(W) > 30 ? null : refine(img, G, V, on, W.circle ? ringOf(W.circle, .4) : pathOf(W.outline, .4), 1, { u, kf, foot, psf: Z.psf }), S2 = Z2 && form(Z2, null, !!W.circle), rank = q => q.sup - .025 * num(q);
      if (S2 && W.circle && S2.circle && S2.sup > .5) { S = { ...S2, disc: true }; Z = Z2; } else if (S2 && S2.sup > .6 && rank(S2) >= rank(S)) { S = S2; Z = Z2; }
      if (Z2 && F.fixed && F.outline && !S.disc && num(F) < num(S)) { const R = pathOf(F.outline, .5), t = Math.max(.28, 1.2 * u), k = Z2.filter(z => R.some(p => Math.abs(p[0] - z.p[0]) < t + .25 && Math.abs(p[1] - z.p[1]) < t + .25)).length / Z2.length; if (k > .88) S = { ...F, sup: k }; }
    }
    const N = S.outline ? S.outline.length : 1, q = Math.max(S.disc ? .8 : 0, S.sup * (1 - .008 * N) * (.7 + .3 * Math.min(1, c.g / .5)));   // disc: контурын ихэнх нь, мөн дагуух ирмэг нь тойрог гэдгийг баталсан
    c.q = q; if (log) log.push({ s, lim, i: c.i, A: c.A, g: c.g, sup: S.sup, rms: S.rms, N, q }); if (!best || q > best.q * 1.03) best = { ...S, q, i: c.i, on, Z, psf: Z.psf };
  };
  for (const c of pick) {
    if (best && ((best.sup > .96 && best.q > .78) || (best.q > .6 && performance.now() - t0 > 500))) break; if (tries > 4 || performance.now() - t0 > 1400) break; if (done.some(p => Math.abs(p.A - c.A) < (p.q > .7 ? .015 : .002) * p.A)) continue; tries++; done.push(c); c.q = 0;
    test(c, (x, y) => x >= 0 && y >= 0 && x < w && y < h && lev[y * w + x] <= c.i);
  }
  // нүх ирмэгтээ ойр бол нарийн гүүр нь тасарч, контур нүх рүү орсон байж магадгүй: ижил өнгөтэй нүдээр тэлээд, завсрыг хааж дахин үзнэ
  if (C.length && (!best || best.q < .8)) {
    const c = C.reduce((a, b) => b.g * b.A > a.g * a.A ? b : a), e = 4 * w, tone = faceTone(V, i => i > e && i < lev.length - e && lev[i] <= c.i && lev[i - 4] <= c.i && lev[i + 4] <= c.i && lev[i - e] <= c.i && lev[i + e] <= c.i), m = new Uint8Array(w * h), st = []; for (let i = 0; i < m.length; i++) if (lev[i] <= c.i) { m[i] = 1; st.push(i); } let n = st.length; const n0 = n;
    while (st.length && n < 1.6 * n0) { const i = st.pop(), x = i % w, y = (i / w) | 0; for (const [X, Y] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { const j = Y * w + X; if (X < 1 || Y < 1 || X >= w - 1 || Y >= h - 1 || m[j] || out[j] || tone(X, Y, j)) continue; m[j] = 1; n++; st.push(j); } }
    if (n >= 1.6 * n0) for (let i = 0; i < m.length; i++) m[i] = lev[i] <= c.i ? 1 : 0; let q = m; const k = Math.ceil(2.4 / s); for (let i = 0; i < 2 * k; i++) q = grow1(q, i < k ? 1 : 0, w); for (let i = 0; i < q.length; i++) q[i] |= m[i];   // тасарсан нарийн гүүрийг хааж сэргээнэ
    test({ i: c.i, A: T.area[P[c.i]] * s * s, g: c.g }, (x, y) => x >= 0 && y >= 0 && x < w && y < h && q[y * w + x] === 1);
  }
  if (!best) return null; if (best.outline) { const O = patch(best.outline.map(o => ({ ...o }))); if (O) Object.assign(best, { outline: O, guess: true }); } let e = 0, t = 0; for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (lev[i] <= best.i) { if (x === 0 || y === 0 || x === w - 1 || y === h - 1) t++; if (out[i] || (x > 0 && out[i - 1]) || (x < w - 1 && out[i + 1]) || (y > 0 && out[i - w]) || (y < h - 1 && out[i + w])) e++; }
  return { ...best, V, T, P, lev, crop: e * s > 3, touch: t * s > 3 && e * s <= 3 };
}
// Маскыг нэг нүдээр тэлэх (v = 1) эсвэл хумих (v = 0)
const grow1 = (m, v, w) => { const o = m.slice(); for (let i = w; i < m.length - w; i++) if (m[i] !== v && (m[i - 1] === v || m[i + 1] === v || m[i - w] === v || m[i + w] === v)) o[i] = v; return o; };
// Контурыг зураг дээр нарийсгана. sg: +1 гадна хүрээ, −1 нүх (нормаль нь үргэлж материалаас гадагш)
function refine(img, G, V, on, K, sg, { u, kf, foot, psf }) {
  let per = 0; for (let i = 0; i < K.length; i++) per += dist(K[i], K[(i + 1) % K.length]); per *= .85; const ds = Math.max(.8 * u, Math.min(Math.max(.3, 1.5 * u), per / 48)), kn = Math.max(1, Math.round(.8 / ds)), nr = Q => { const N = normals(Q, kn); return sg > 0 ? N : N.map(v => [-v[0], -v[1]]); }, wl = (Q, N) => Q.map((p, i) => kf * ((foot[0] - p[0]) * N[i][0] + (foot[1] - p[1]) * N[i][1])), Rm = sg > 0 ? 99 : per / TAU * .7; let Q = smooth(resample(K, ds), 1.2);
  for (const [Ri, Ro] of [[Math.max(3.4, 6 * u), Math.max(1.8, 5 * u)], [Math.max(1.2, 3.5 * u), Math.max(1, 3.5 * u)]]) { const N = nr(Q), E = edges(img, G, Q, N, face(V, on, Q.map((q, i) => [q[0] - N[i][0] * 2.5, q[1] - N[i][1] * 2.5])), wl(Q, N), sg > 0 ? Ri : Math.min(Ri, 2), Math.min(Ro, Rm), u); const n0 = Q.length; Q = smooth(resample(calm(E, Q, N), ds), .8); if (Q.length > 1.5 * n0 + 20) return null; }   // контур орооцолдож урассан бол энэ муж таарахгүй
  Q = smooth(Q, Math.min(2.5, Q.length / 40)); const N = nr(Q), wall = wl(Q, N); if (!psf) { const I = Q.map((_, i) => i).filter(i => i % 7 === 0), f = a => I.map(i => a[i]); let b = 1e9; for (const g of [.65, .8, 1, 1.3, 1.8]) { const j = locate(img, G, f(Q), f(N), f(wall), g, 0).J; if (j < b) { b = j; psf = g; } } }
  const E = locate(img, G, Q, N, wall, psf, 2), D = calm(E, Q, N); E.psf = psf; const R = resample(D, ds); let k = 0; const O = R.map(p => { let b = 1e9, j = k; for (let t = -6; t <= 6; t++) { const i = (k + t + D.length) % D.length, d = dist(D[i], p); if (d < b) { b = d; j = i; } } k = j + 1; return { p, m: E[j].m }; }); O.psf = psf; return O;
}
// Нүх, хэмжээ, анхааруулга нэмж, хуулж дамжуулахад бэлэн энгийн объект буцаана
// Бүдэг ирмэгтэй цэг хөршүүдээсээ огцом зөрвөл хөршүүдийнх нь голч байрлалд буцаана (гогцоо, сэртэн үүсгэхгүй)
function calm(E, Q, N) { const n = Q.length, r = E.map((e, i) => (e.p[0] - Q[i][0]) * N[i][0] + (e.p[1] - Q[i][1]) * N[i][1]); return E.map((e, i) => { const w = []; for (let k = -5; k <= 5; k++) w.push(r[(i + k + n) % n]); w.sort((a, b) => a - b); const m = w[5], d = Math.abs(r[i] - m); return d > (e.m < 9 ? .3 : 1.2) ? [Q[i][0] + N[i][0] * m, Q[i][1] + N[i][1] * m] : e.p; }); }
// Жинхэнэ сэлбэгт ховор шинж: 4 мм-ээс богино шулуун, эсвэл хөрштэйгээ хугарч уулзсан богино нум → хүрээ буруу байж магадгүй
function odd(O) { const dir = (o, p) => { if (o.type === 'line') return Math.atan2(o.b[1] - o.a[1], o.b[0] - o.a[0]); const t = Math.atan2(p[1] - o.c[1], p[0] - o.c[0]); return o.ccw ? t - Math.PI / 2 : t + Math.PI / 2; }, turn = (a, b) => { const d = Math.abs(dir(a, a.b) - dir(b, b.a)) % TAU; return Math.min(d, TAU - d); }; return O.length < 3 ? 0 : O.filter((o, i) => { const l = segLen(o); return o.type === 'line' ? l < 4 : l < 40 && (turn(O[(i + O.length - 1) % O.length], o) > .2 || turn(o, O[(i + 1) % O.length]) > .2); }).length; }
function finish(img, gray, H, G, R, { u, kf, foot }) {
  if ((R.q < .5 && !R.crop) || (R.outline && odd(R.outline) > 6)) return null; const { V, T, P, lev, on } = R, { w, h, s, x0, y0 } = V, C = R.circle, half = a => [C.c[0] + C.r * a, C.c[1]], outline = C ? [{ type: 'arc', a: half(1), b: half(-1), c: C.c, r: C.r, ccw: false }, { type: 'arc', a: half(-1), b: half(1), c: C.c, r: C.r, ccw: false }] : R.outline, poly = pathOf(outline, .5, 1e9), toPx = Q => Q.map(p => { const q = applyH(G, p); return [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]; });
  // хүрээн доторх «нүүрний биш» хэсгүүд: дээд мужид ороогүй, эсвэл дотор нь илт хүчтэй ирмэгтэй нийлсэн хэсэг
  const inn = fill(poly, V), cum = new Float64Array(P.length); let tot = 0; for (let i = 0; i < lev.length; i++) if (inn[i] && lev[i] <= R.i) { cum[lev[i]]++; tot++; } let acc = 0, l0 = 0; while (l0 < R.i && acc < .8 * tot) acc += cum[l0++]; const lam = Math.max(2.5, 2.2 * T.lam[P[l0]]), mark = new Uint8Array(w * h), late = i => T.lam[P[lev[i]]] > lam, tone = faceTone(V, i => inn[i] && lev[i] <= R.i && !late(i)); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) mark[i] = inn[i] && (lev[i] > R.i || late(i)) ? 1 : 0;
  // холбоотой хэсгүүд; хүрээтэй нийлчихсэн бол (ирмэг рүү ойр нүх) зөвхөн өнгөөрөө ялгарах нүдээр нь дахин салгана
  const holes = [], id = new Int32Array(w * h), st = []; let no = 0, lost = 0, tries = 0; const t0 = performance.now(); const scan = (m, last) => { for (let q = 0; q < m.length; q++) {
    if (!m[q] || id[q]) continue; no++; let n = 0, sx = 0, sy = 0, rim = 0; const all = []; st.push(q); id[q] = no; while (st.length) { const i = st.pop(), x = i % w, y = (i / w) | 0; n++; sx += x; sy += y; all.push(i); for (const j of [x > 0 ? i - 1 : i, x < w - 1 ? i + 1 : i, y > 0 ? i - w : i, y < h - 1 ? i + w : i]) { if (!inn[j]) rim++; else if (m[j] && !id[j]) { id[j] = no; st.push(j); } } }
    const A = n * s * s; if (A < 5 || n < 12 || ++tries > 60 || performance.now() - t0 > 1500) continue; if (rim * s > .3 * Math.sqrt(A * 12)) { if (!last) for (const i of all) { const x = i % w, y = (i / w) | 0; id[i] = -1; if (tone(x, y, i) && inn[i - 2] && inn[i + 2] && inn[i - 2 * w] && inn[i + 2 * w]) near[i] = 1; } continue; }
    const c = [x0 + (sx / n + .5) * s, y0 + (sy / n + .5) * s], my = no, own = (x, y) => x >= 0 && y >= 0 && x < w && y < h && id[y * w + x] === my, H1 = holeAt(img, gray, H, G, V, on, own, q % w, (q / w) | 0, c, A, { u, kf, foot, psf: R.psf }); if (!H1 && A > 12) lost++; if (H1 && !holes.some(z => dist(z.at, H1.at) < .85 * (Math.sqrt(z.A / Math.PI) + Math.sqrt(H1.A / Math.PI))) && H1.path.every(p => inn[Math.floor((p[1] - y0) / s) * w + Math.floor((p[0] - x0) / s)])) holes.push(H1);
  } }, near = new Uint8Array(w * h); { let m = mark; for (const v of [1, 1, 0, 0, 0, 0, 1, 1]) m = grow1(m, v, w); for (let i = 0; i < m.length; i++) mark[i] = m[i] && inn[i] ? 1 : 0; } /* завсрыг нийлүүлж, нарийн сэртэнг арилгана */ scan(mark, false); { const m = new Uint8Array(w * h); for (let i = 2 * w; i < m.length - 2 * w; i++) if (near[i] || (mark[i] && id[i] < 0 && (near[i - 1] || near[i + 1] || near[i - w] || near[i + w] || near[i - 2] || near[i + 2] || near[i - 2 * w] || near[i + 2 * w]))) m[i] = 1; for (let i = 0; i < m.length; i++) if (id[i] < 0) id[i] = 0; scan(m, true); }   // бараан хана, цайвар ёроолын завсрыг нийлүүлнэ
  // хээгээр гүйцээх: таамагласан байрлалд ирмэг нь үнэхээр харагдаж байвал л нэмнэ
  const probe = (p, r) => { const free = q => q && Math.abs(q.r / r - 1) < .06 && dist(q.c, p) < Math.max(.8, .1 * r), ring = q => ({ type: 'circle', c: q.c, r: q.r, path: ringOf(q, Math.max(.5, q.r / 12)), A: Math.PI * q.r ** 2, at: q.c }), f = findCircle(gray, applyH(G, p), H, { rMax: r * 1.12, rMin: r * .88 }); if (free(f) && f.cover >= .45) return ring(f); const Z = refine(img, G, V, on, ringOf({ c: p, r }, .4), -1, { u, kf, foot, psf: R.psf }), S = Z && shape(Z.map(z => z.p), Z.map(z => clamp((z.m - 2) / 5, .02, 1)), u, null, true); return S?.circle && S.sup > .55 && free(S.circle) ? ring(S.circle) : null; };
  for (const [q, r] of missing(holes, C && C.c)) { if (holes.some(z => dist(z.at, q) < r + Math.sqrt(z.A / Math.PI))) continue; const n = probe(q, r); if (n && n.path.every(p => inn[Math.floor((p[1] - y0) / s) * w + Math.floor((p[0] - x0) / s)])) { holes.push(n); if (lost) lost--; } }
  holes.sort((a, b) => b.A - a.A); for (const z of holes) { z.px = toPx(z.path); delete z.path; }
  const size = minRect(poly, outline), net = poly1(poly) - holes.reduce((a, z) => a + z.A, 0), Zm = R.Z.map(z => z.m), low = Zm.filter(m => m < 6).length / Zm.length, md = Zm.slice().sort((a, b) => a - b)[Zm.length >> 1], weak = Math.min(12, .5 * md), warnings = []; let run = 0, far = 0; for (const m of [...Zm, ...Zm.slice(0, 40)]) { run = m < weak ? run + 1 : 0; far = Math.max(far, run); } for (const z of holes) { delete z.A; delete z.at; }
  if (R.crop) warnings.push('edge'); if (shade(R, outline, foot) > .1) warnings.push('shadow'); if (low > .12 || far * dist(R.Z[0].p, R.Z[1].p) > 5 || R.sup < .9 || R.q < .72 || lost || R.guess || odd(outline)) warnings.push('low-contrast');
  return { outline, holes, px: toPx(pathOf(outline, 1, 5)), size, area: net, perimeter: outline.reduce((a, o) => a + segLen(o), 0), pcd: boltCircle(holes), rms: R.rms, warnings };
}
// Нүүрний өнгийг квадрат гадаргуугаар ойролцоолно (гялбаа, сүүдэрлэлт жигд өөрчлөгдөнө). Буцаах функц: тухайн нүд нүүрнээс илт өөр өнгөтэй эсэх
function faceTone({ C, w, h }, on) {
  const A = Array.from({ length: 6 }, () => new Array(6).fill(0)), b = [0, 1, 2].map(() => new Array(6).fill(0)), F = (x, y) => { const u = x / w - .5, v = y / h - .5; return [1, u, v, u * u, u * v, v * v]; }, I = []; for (let y = 1; y < h; y += 3) for (let x = 1; x < w; x += 3) { const i = y * w + x; if (on(i)) I.push([x, y, i]); } if (I.length < 40) return () => true;
  for (const [x, y, i] of I) { const f = F(x, y); for (let r = 0; r < 6; r++) { for (let c = 0; c < 6; c++) A[r][c] += f[r] * f[c]; for (let c = 0; c < 3; c++) b[c][r] += f[r] * C[c][i]; } } for (let r = 0; r < 6; r++) A[r][r] += 1e-6; const K = b.map(v => solve(A, v)); if (K.some(k => !k)) return () => true;
  const d = (x, y, i) => { const f = F(x, y); let s = 0; for (let c = 0; c < 3; c++) { let v = -C[c][i]; for (let r = 0; r < 6; r++) v += K[c][r] * f[r]; s += v * v; } return Math.sqrt(s); }, sd = Math.sqrt(I.reduce((s, q) => s + d(...q) ** 2, 0) / I.length), t = Math.max(7, 3 * sd); return (x, y, i) => d(x, y, i) > t;
}
const segLen = o => { if (o.type === 'line') return dist(o.a, o.b); const a = Math.atan2(o.a[1] - o.c[1], o.a[0] - o.c[0]), b = Math.atan2(o.b[1] - o.c[1], o.b[0] - o.c[0]); let d = o.ccw ? a - b : b - a; while (d <= 1e-9) d += TAU; return d * o.r; }, poly1 = P => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
function fill(Q, { w, h, s, x0, y0 }) { const m = new Uint8Array(w * h); for (let y = 0; y < h; y++) { const Y = y0 + (y + .5) * s, X = []; for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length]; if ((a[1] > Y) !== (b[1] > Y)) X.push(a[0] + (Y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); } X.sort((a, b) => a - b); for (let k = 0; k + 1 < X.length; k += 2) for (let x = Math.max(0, Math.ceil((X[k] - x0) / s - .5)); x < w && x0 + (x + .5) * s < X[k + 1]; x++) m[y * w + x] = 1; } return m; }
// Нэг нүх: тойрог → ховил → бусад хэлбэр. Тодорхойгүй бол detect.js-ийн findCircle-ээр шалгана
function holeAt(img, gray, H, G, V, on, own, tx, ty, c, A, o) {
  const { s, x0, y0 } = V, r0 = Math.sqrt(A / Math.PI), K = trace(own, tx, ty).map(p => [x0 + p[0] * s, y0 + p[1] * s]); if (K.length * s * .8 > 2.6 * TAU * r0) return null;   // нүх биш, нарийн зураас
  const Z = refine(img, G, V, on, K, -1, o); if (!Z || Z.length * dist(Z[0].p, Z[1].p) > 3 * TAU * r0) return null; const far = K.reduce((m, p) => Math.max(m, dist(p, c)), 0), S = shape(Z.map(z => z.p), Z.map(z => clamp((z.m - 2) / 5, .02, 1)), o.u, null, A > .6 * Math.PI * far * far), ring = q => ({ type: 'circle', c: q.c, r: q.r, path: ringOf(q, Math.max(.5, q.r / 12)), A: Math.PI * q.r ** 2, at: q.c });
  if (S?.circle && S.sup > .7) return ring(S.circle); const f = findCircle(gray, applyH(G, c), H, { rMax: r0 * 1.7 + 1, rMin: Math.max(.8, r0 * .5) }); if (f && f.cover > .55 && f.rms < Math.max(.2, .025 * f.r) && dist(f.c, c) < r0 * .7) return ring(f); if (!S || S.sup < .8) return null; if (S.circle) return ring(S.circle);
  const O = S.outline, path = pathOf(O, .5, 5), sl = slotOf(Z.map(z => z.p), O, Math.max(.28, 1.2 * o.u)); if (sl) return sl;
  return A > 12 && O.length < 14 && S.sup > .92 && !odd(O) ? { type: 'poly', pts: path, path, A: poly1(path), at: c } : null;
}
// Ховил: хоёр урт параллель шулуун + хоёр хагас тойрог. Контурын цэгийн 85%-иас олон нь таарах ёстой
function slotOf(P, O, tol) {
  const l = O.filter(q => q.type === 'line').sort((a, b) => dist(b.a, b.b) - dist(a.a, a.b)).slice(0, 2); if (l.length < 2) return null; const d = o => { const L = dist(o.a, o.b); return [(o.b[0] - o.a[0]) / L, (o.b[1] - o.a[1]) / L]; }, e = d(l[0]), g = d(l[1]); if (e[0] * g[0] + e[1] * g[1] > -.998 || dist(l[1].a, l[1].b) < .35 * dist(l[0].a, l[0].b)) return null;
  const n = [-e[1], e[0]], v = p => p[0] * n[0] + p[1] * n[1], t = p => p[0] * e[0] + p[1] * e[1], v0 = (v(l[0].a) + v(l[0].b)) / 2, v1 = (v(l[1].a) + v(l[1].b)) / 2, r = Math.abs(v1 - v0) / 2, m = (v0 + v1) / 2, T = P.map(t), a = Math.min(...T), b = Math.max(...T), md = (a + b) / 2, end = s => { const X = P.filter(p => (t(p) - md) * s > (b - a) / 2 - .8 * r && Math.abs(v(p) - m) < .9 * r).map(p => t(p) - s * Math.sqrt(r * r - (v(p) - m) ** 2)).sort((x, y) => x - y); return X.length > 4 ? X[X.length >> 1] : null; }, c0 = end(-1), c1 = end(1); if (c0 === null || c1 === null || c1 - c0 < .3 * r) return null;
  const off = p => { const x = t(p), y = Math.abs(v(p) - m); return Math.abs(x < c0 ? Math.hypot(x - c0, y) - r : x > c1 ? Math.hypot(x - c1, y) - r : y - r); }; if (P.filter(p => off(p) < tol).length < .85 * P.length) return null; const at = x => [e[0] * x + n[0] * m, e[1] * x + n[1] * m], A = at(c0), B = at(c1), L = c1 - c0, w = r, path = pathOf([{ type: 'arc', a: [A[0] + n[0] * w, A[1] + n[1] * w], b: [A[0] - n[0] * w, A[1] - n[1] * w], c: A, r, ccw: false }, { type: 'line', a: [A[0] - n[0] * w, A[1] - n[1] * w], b: [B[0] - n[0] * w, B[1] - n[1] * w] }, { type: 'arc', a: [B[0] - n[0] * w, B[1] - n[1] * w], b: [B[0] + n[0] * w, B[1] + n[1] * w], c: B, r, ccw: false }, { type: 'line', a: [B[0] + n[0] * w, B[1] + n[1] * w], b: [A[0] + n[0] * w, A[1] + n[1] * w] }], .5, 5);
  return { type: 'slot', a: A, b: B, r, length: L + 2 * r, width: 2 * r, path, A: 2 * r * L + Math.PI * r * r, at: at((c0 + c1) / 2) };
}
// Хамгийн бага талбайтай тэгш өнцөгт. pts: 0→1 урт тал, 1→2 богино тал
function minRect(Q, outline) {
  const dirs = outline.filter(o => o.type === 'line' && dist(o.a, o.b) > 5).map(o => Math.atan2(o.b[1] - o.a[1], o.b[0] - o.a[0])); for (let k = 0; k < 90; k++) dirs.push(k * Math.PI / 180); const at = t => { const c = Math.cos(t), s = Math.sin(t); let a = 1e9, b = -1e9, d = 1e9, e = -1e9; for (const p of Q) { const x = p[0] * c + p[1] * s, y = p[1] * c - p[0] * s; if (x < a) a = x; if (x > b) b = x; if (y < d) d = y; if (y > e) e = y; } return { t, a, b, d, e, A: (b - a) * (e - d) }; };
  const nL = dirs.length - 90; let m = null; dirs.forEach((t, i) => { const r = at(t); r.A *= i < nL ? 1 : 1.002; if (!m || r.A < m.A) { m = r; m.free = i >= nL; } }); if (!m.free) { const lim = m.A * 1.008, L = r => Math.max(r.b - r.a, r.e - r.d); for (let i = 0; i < nL; i++) { const r = at(dirs[i]); if (r.A < lim && L(r) > L(m) + .3) m = r; } }   // гурвалжин мэт хэд хэдэн тэнцүү хувилбартай бол хамгийн урт талаар нь
  if (m.free) for (let d = .5; d > .005; d /= 2) for (const f of [-1, 1]) { const r = at(m.t + f * d * Math.PI / 180); if (r.A * 1.002 < m.A) m = { ...r, A: r.A * 1.002, free: true }; }
  const { t, a, b, d, e } = m, c = Math.cos(t), s = Math.sin(t), g = (x, y) => [x * c - y * s, x * s + y * c], P = [g(a, d), g(b, d), g(b, e), g(a, e)], q = b - a >= e - d ? P : [P[1], P[2], P[3], P[0]]; let ang = Math.atan2(q[1][1] - q[0][1], q[1][0] - q[0][0]) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang <= -90) ang += 180; return { w: dist(q[0], q[1]), h: dist(q[1], q[2]), angle: ang, pts: q };
}
// Ижил нүхнүүдийн хээнд дутуу байгаа байрлалууд [[төв, радиус]…]: тойрог дээр 360/n алхмаар (n = 3…24, талаас илүү нь олдсон), эсвэл тэгш өнцөгтийн 4 дэх булан
function missing(holes, mid) {
  const C = holes.filter(z => z.type === 'circle'), out = [], seen = new Set();
  for (const z of C) {
    const G = C.filter(q => Math.abs(q.r - z.r) < .15 + .04 * z.r); if (G.length < 3 || seen.has(G[0])) continue; seen.add(G[0]); const r = G.reduce((a, q) => a + q.r, 0) / G.length, f = circ(G.map(q => q.c)); let hit = false;
    if (f && G.every(q => Math.abs(dist(q.c, f.c) - f.r) < .5) && (G.length > 3 || (mid && dist(mid, f.c) < 1.2) || C.some(q => !G.includes(q) && dist(q.c, f.c) < 1.2))) {
      const a = G.map(q => Math.atan2(q.c[1] - f.c[1], q.c[0] - f.c[0])), tol = Math.max(.9, .06 * r) / f.r; for (let n = 3; n <= 24 && !hit; n++) { const st = TAU / n, e = a.map(v => { const d = (v - a[0]) / st; return (d - Math.round(d)) * st; }); if (n > 2 * G.length || e.some(v => Math.abs(v) > tol)) continue; hit = true; const a0 = a[0] + e.reduce((x, y) => x + y, 0) / e.length; for (let k = 0; k < n; k++) { const p = [f.c[0] + f.r * Math.cos(a0 + k * st), f.c[1] + f.r * Math.sin(a0 + k * st)]; if (!G.some(q => dist(q.c, p) < 2 * r)) out.push([p, r]); } }
    }
    if (!hit) for (const b of G) for (const p of G) for (const q of G) { if (p === b || q === b || p === q) continue; const u = [p.c[0] - b.c[0], p.c[1] - b.c[1]], v = [q.c[0] - b.c[0], q.c[1] - b.c[1]]; if (Math.abs(u[0] * v[0] + u[1] * v[1]) > .02 * Math.hypot(...u) * Math.hypot(...v)) continue; const d = [b.c[0] + u[0] + v[0], b.c[1] + u[1] + v[1]]; if (!G.some(o => dist(o.c, d) < 2 * r) && !out.some(o => dist(o[0], d) < 2 * r) && out.length < 12) out.push([d, r]); }
  } return out;
}
// Ижил нүхнүүд нэг тойрог дээр жигд зайтай бол → {c, r, n}
function boltCircle(holes) {
  const C = holes.filter(z => z.type === 'circle'); let best = null; for (const z of C) { const G = C.filter(q => Math.abs(q.r - z.r) < .2 + .01 * z.r); if (G.length < 3 || (best && G.length <= best.n)) continue; const f = circ(G.map(q => q.c)); if (!f || G.some(q => Math.abs(dist(q.c, f.c) - f.r) > .35)) continue; const a = G.map(q => Math.atan2(q.c[1] - f.c[1], q.c[0] - f.c[0])).sort((x, y) => x - y), d = a.map((v, i) => (i + 1 < a.length ? a[i + 1] : a[0] + TAU) - v), m = TAU / G.length; if (d.every(v => Math.abs(v - m) * f.r < .8)) best = { c: f.c, r: f.r, n: G.length }; } return best;
}
// Хүрээний гадна талд нүүртэй ойролцоо өнгөтэй сүүдэр залгаатай хэсгийн хувь
function shade({ V, on }, outline) {
  const { w, h, s, x0, y0, C: [L, A, B], out } = V, Q = pathOf(outline, 2, 2), N = normals(Q, 1), v = (p, n, d) => { const x = Math.floor((p[0] + n[0] * d - x0) / s), y = Math.floor((p[1] + n[1] * d - y0) / s), i = y * w + x; return x < 0 || y < 0 || x >= w || y >= h || out[i] ? null : [L[i], A[i], B[i]]; }; let k = 0;
  Q.forEach((p, i) => { const a = v(p, N[i], -1.6), b = v(p, N[i], 1.8); if (!a || !b || Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 16) return; for (const d of [5, 8, 12, 18]) { const c = v(p, N[i], d); if (c && c[0] > b[0] * 1.25 + 8 && Math.abs(c[1] / c[0] - b[1] / b[0]) + Math.abs(c[2] / c[0] - b[2] / b[0]) < .12) { k++; break; } } }); return k / Q.length;
}
// Цэг заагаагүй бол: дэвсгэр, цааснаас бусад, ирмэг нь тогтвортой хамгийн том мужаас эхлэн туршина
function largest({ V, T }, run, ring) {
  const { w, h, s, x0, y0, out } = V, n = T.nn, B = new Float64Array(n), R = new Float64Array(n), at = new Int32Array(n).fill(-1), D = new Float32Array(n); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const l = T.lab[i]; if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || out[i]) B[l]++; if (T.area[l] > D[l]) { D[l] = T.area[l]; at[l] = i; } } let nr = 0; for (const p of ring) { const x = Math.floor((p[0] - x0) / s), y = Math.floor((p[1] - y0) / s); if (x >= 0 && y >= 0 && x < w && y < h) { R[T.lab[y * w + x]]++; nr++; } }
  for (let v = 0; v < n; v++) { const p = T.up[v]; if (p < 0) continue; B[p] += B[v]; R[p] += R[v]; if (D[v] > D[p]) { D[p] = D[v]; at[p] = at[v]; } } const C = []; for (let v = 0; v < n; v++) { const p = T.up[v], A = T.area[v] * s * s; if (p < 0 || A < 80 || T.area[v] > .4 * w * h || B[v] > 3 || R[v] > .3 * nr) continue; const g = Math.log((T.lam[p] + 1.5) / (T.lam[v] + 1.5)); if (g > .35) C.push({ v, A, g }); }
  C.sort((a, b) => b.A * Math.min(1, b.g) - a.A * Math.min(1, a.g)); const seen = [], t0 = performance.now(); for (const c of C) { if (seen.length > 3 || performance.now() - t0 > 2500) break; const i = at[c.v]; if (seen.includes(i)) continue; seen.push(i); const r = run([x0 + (i % w + .5) * s, y0 + (((i / w) | 0) + .5) * s]); if (r && !r.warnings.includes('edge')) return r; } return null;
}

// ── 8. хүнд харуулах хэмжээсүүд ── [{type: 'dist'|'circle'|'radius'|'angle', pts: [мм…], value, n, label}]; ижил хэмжээг n-ээр бүлэглэнэ
export function partDims(part) {
  const D = [], add = (type, pts, value, label, n = 1) => D.push({ type, pts, value, n, label }), P = part.size.pts, O = part.outline, C = part.holes.filter(z => z.type === 'circle'), S = part.holes.filter(z => z.type === 'slot'), lines = O.filter(o => o.type === 'line'), arcs = O.filter(o => o.type === 'arc'), disc = !lines.length && arcs.length === 2 && dist(arcs[0].c, arcs[1].c) < 1e-6;
  const group = (X, val, tol) => { const G = []; for (const x of X) { const g = G.find(g => Math.abs(g.v - val(x)) <= tol); if (g) { g.x.push(x); g.v += (val(x) - g.v) / g.x.length; } else G.push({ v: val(x), x: [x] }); } return G.sort((a, b) => b.v - a.v); };
  if (disc) add('circle', [arcs[0].c], 2 * arcs[0].r, 'Гадна диаметр'); else { add('dist', [P[0], P[1]], part.size.w, 'Урт'); add('dist', [P[1], P[2]], part.size.h, 'Өргөн'); }
  const H = group(C, z => 2 * z.r, .3); for (const g of H) add('circle', g.x.map(z => z.c), g.v, 'Нүх', g.x.length);
  // төв хоорондын зай: бүлэг бүрт хамгийн ойр хөршүүдийн 2 ялгаатай зай (тэгш өнцөгт байрлалд яг 2 тал нь), дараа нь ганц ганц нүхнүүдийн хооронд
  const used = [], gap = (a, b, n) => { const v = dist(a, b); if (used.length < 4 && v > 1 && !used.some(q => Math.abs(q - v) < .4)) { used.push(v); add('dist', [a, b], v, 'Нүхний төв хоорондын зай', n); } };
  for (const g of H) { const c = g.x.map(z => z.c); if (c.length < 2 || (part.pcd && c.length === part.pcd.n && c.every(q => Math.abs(dist(q, part.pcd.c) - part.pcd.r) < .6))) continue; const E = []; for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) E.push({ a: c[i], b: c[j], v: dist(c[i], c[j]) }); group(E, e => e.v, .4).reverse().slice(0, 2).forEach(q => gap(q.x[0].a, q.x[0].b, q.x.length)); }
  const solo = H.filter(g => g.x.length === 1).map(g => g.x[0].c); for (let i = 0; i + 1 < solo.length && solo.length < 4; i++) gap(solo[i], solo[i + 1], 1);
  if (part.pcd) add('circle', [part.pcd.c], 2 * part.pcd.r, 'Нүхний тойргийн диаметр', part.pcd.n);
  for (const g of group(S, z => z.length, .4)) { const z = g.x[0], L = dist(z.a, z.b) || 1, e = [(z.b[0] - z.a[0]) / L * z.r, (z.b[1] - z.a[1]) / L * z.r], m = [(z.a[0] + z.b[0]) / 2, (z.a[1] + z.b[1]) / 2]; add('dist', [[z.a[0] - e[0], z.a[1] - e[1]], [z.b[0] + e[0], z.b[1] + e[1]]], g.v, 'Ховилын урт', g.x.length); add('dist', [[m[0] + e[1], m[1] - e[0]], [m[0] - e[1], m[1] + e[0]]], z.width, 'Ховилын өргөн', g.x.length); }
  if (!disc) for (const [name, X] of [['Булангийн радиус', arcs.filter(o => segLen(o) < 1.75 * o.r)], ['Нумын радиус', arcs.filter(o => segLen(o) >= 1.75 * o.r)]]) group(X, o => o.r, .5).slice(0, 4).forEach(g => { const o = g.x[0], m = [(o.a[0] + o.b[0]) / 2 - o.c[0], (o.a[1] + o.b[1]) / 2 - o.c[1]], l = Math.hypot(...m) || 1; add('radius', [o.c, [o.c[0] + m[0] / l * o.r, o.c[1] + m[1] / l * o.r]], g.v, name, g.x.length); });
  group(lines, o => dist(o.a, o.b), .4).filter(g => Math.abs(g.v - part.size.w) > .4 && Math.abs(g.v - part.size.h) > .4 && g.v > .06 * part.size.w).slice(0, 6).forEach(g => add('dist', [g.x[0].a, g.x[0].b], g.v, 'Талын урт', g.x.length));
  let k = 0; O.forEach((o, i) => { const q = O[(i + 1) % O.length]; if (o.type !== 'line' || q.type !== 'line' || k > 2) return; const u = [o.a[0] - o.b[0], o.a[1] - o.b[1]], v = [q.b[0] - q.a[0], q.b[1] - q.a[1]], a = Math.acos(clamp((u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v)), -1, 1)) * 180 / Math.PI; if (Math.abs(a - 90) < 1.2) return; k++; add('angle', [o.a, o.b, q.b], a, 'Өнцөг'); }); return D;
}

// ── 9. DXF ── хүрээ «KHUREE», нүх «NUKH» давхаргад. Шулуун, тойргийг core.js бичнэ, нумыг (ARC) энд нэмнэ. Залгаа хэсгүүдийн үзүүр яг давхцана
export function partToDXF(part) {
  const R = p => p.map(v => Math.round(v * 1e4) / 1e4), shapes = [], arcs = [], f = v => (Math.round(v * 1e8) / 1e8).toString(), put = (O, layer) => { if (O.length === 2 && O[0].type === 'arc' && O[1].type === 'arc' && dist(O[0].c, O[1].c) < 1e-6) return shapes.push({ type: 'circle', c: O[0].c, r: O[0].r, layer }); for (const o of O) { const a = R(o.a), b = R(o.b); if (o.type === 'line') shapes.push({ type: 'line', a, b, layer }); else { const q = arcBy(a, b, o.c, o.r, o.ccw), t = p => ((Math.atan2(q.c[1] - p[1], p[0] - q.c[0]) * 180 / Math.PI) + 360) % 360, [s, e] = o.ccw ? [a, b] : [b, a]; arcs.push('0', 'ARC', '8', layer, '10', f(q.c[0]), '20', f(-q.c[1]), '30', '0', '40', f(q.r), '50', f(t(s)), '51', f(t(e))); } } };
  put(part.outline, 'KHUREE'); for (const z of part.holes) if (z.type === 'circle') shapes.push({ type: 'circle', c: z.c, r: z.r, layer: 'NUKH' }); else if (z.type === 'poly') shapes.push({ type: 'poly', pts: z.pts, closed: true, layer: 'NUKH' }); else { const L = dist(z.a, z.b) || 1, n = [-(z.b[1] - z.a[1]) / L * z.r, (z.b[0] - z.a[0]) / L * z.r], g = (p, k) => [p[0] + n[0] * k, p[1] + n[1] * k]; put([{ type: 'line', a: g(z.a, -1), b: g(z.b, -1) }, { type: 'arc', a: g(z.b, -1), b: g(z.b, 1), c: z.b, r: z.r, ccw: false }, { type: 'line', a: g(z.b, 1), b: g(z.a, 1) }, { type: 'arc', a: g(z.a, 1), b: g(z.a, -1), c: z.a, r: z.r, ccw: false }], 'NUKH'); }
  const dxf = toDXF(shapes), end = ['0', 'ENDSEC', '0', 'EOF'].join('\r\n'), i = dxf.lastIndexOf(end); return dxf.slice(0, i) + (arcs.length ? arcs.join('\r\n') + '\r\n' : '') + dxf.slice(i);
}
