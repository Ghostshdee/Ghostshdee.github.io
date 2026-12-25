// Хэмжээсийг зураг дээр зурна. Гол тэмдэг: жинхэнэ шар метр шиг хуваарьтай зурвас, зургийн хэтийн төлөвтэй яг таарна.
// S: {pose, h}; to: зургийн пиксел → зурах цэг; z: бичвэр, зурвасын томруулалт
import * as C from './core.js';
import { value, errText, fmtErr, pair, dimText, num } from './text.js';
export const INK = '#14171a', TAPE = '#ffd21f', RED = '#d42a20';
const F = (w, s) => `${w} ${s}px -apple-system, "Segoe UI", Roboto, system-ui, sans-serif`;

export const path = (g, P, close) => { g.beginPath(); P.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); if (close) g.closePath(); };
export const dot = (g, p, z, r = 5) => { g.beginPath(); g.arc(p[0], p[1], (r + 2.2) * z, 0, 7); g.fillStyle = '#fff'; g.fill(); g.beginPath(); g.arc(p[0], p[1], r * z, 0, 7); g.fillStyle = RED; g.fill(); };
// Бичвэрүүдийг хамгийн сүүлд зурна: box = {w, h, used: дарж болохгүй талбайнууд, later: [бичвэр, алдаа, [x, y, гадагш чиглэл, заах цэг]]}
// Ойрхноос нь эхлэн сул байр хайна; олдохгүй бол хамгийн бага давхцах байр. Холдсон бичвэрээс хэмжээс рүү нь нарийн шугам татна.
export function labels(g, box, z) {
  const L = box.later.map(([t, e, [x, y, nx = 0, ny = 0, a]]) => {
    g.font = F(750, 15.5 * z); const w1 = g.measureText(t).width; g.font = F(550, 11.5 * z); const w = w1 + (e ? g.measureText(e).width + 7 * z : 0) + 16 * z, h = 26 * z, x0 = x + nx * (w / 2 + 7 * z), y0 = y + ny * (h / 2 + 7 * z);
    const fit = (v, m, s) => Math.min(m - s / 2 - 4 * z, Math.max(s / 2 + 4 * z, v)), hit = (u, v) => box.used.reduce((s, r) => s + Math.max(0, (r[2] + w) / 2 + 2 * z - Math.abs(r[0] - u)) * Math.max(0, (r[3] + h) / 2 + 2 * z - Math.abs(r[1] - v)) * (r[4] || 1), 0); let best = Infinity, X = x0, Y = y0;
    for (let i = 0; i < 73 && best > 0; i++) { const q = Math.ceil(i / 12), c = i * Math.PI / 6 + (q % 2) * .26, u = fit(x0 + Math.cos(c) * q * (w * .3 + 8 * z), box.w, w), v = fit(y0 + Math.sin(c) * q * (h * .55 + 2 * z), box.h, h), s = hit(u, v); if (s < best * .7) { best = s; X = u; Y = v; } }
    box.used.push([X, Y, w, h, 4]); return { t, e, x: X, y: Y, w, h, w1, a: a && Math.hypot(X - x0, Y - y0) > 16 * z ? a : null };
  });
  for (const l of L) if (l.a) { path(g, [[l.x, l.y], l.a]); g.lineWidth = 3.6 * z; g.strokeStyle = INK; g.stroke(); g.lineWidth = 1.5 * z; g.strokeStyle = TAPE; g.stroke(); g.beginPath(); g.arc(l.a[0], l.a[1], 3.2 * z, 0, 7); g.fillStyle = INK; g.fill(); }
  for (const { t, e, x, y, w, h, w1 } of L) {
    g.fillStyle = INK; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, 7 * z); g.fill();
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = TAPE; g.font = F(750, 15.5 * z); g.fillText(t, x - w / 2 + 8 * z, y + .5 * z); if (e) { g.fillStyle = '#c4ccd2'; g.font = F(550, 11.5 * z); g.fillText(e, x - w / 2 + 15 * z + w1, y + z); }
  }
}

// A, B: мм цэг. away: (зурах цэг) зурвас түүнээс холдсон талд гарна. Буцаах: үзүүрүүд ба бичвэрийн төв
export function tape(g, S, A, B, to, z, away, box) {
  const L = C.dist(A, B); if (!(L > 0)) return null; const pr = X => to(C.projectPoint(S.pose, [X[0], X[1], -S.h])), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], a = pr(A), b = pr(B), sx = b[0] - a[0], sy = b[1] - a[1], sl = Math.hypot(sx, sy); if (sl < 3 * z) return null;
  const mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], m0 = pr(mid); let n = [u[1], -u[0]]; { const q = pr([mid[0] + n[0] * L * .02, mid[1] + n[1] * L * .02]), d = [q[0] - m0[0], q[1] - m0[1]], out = away ? d[0] * (m0[0] - away[0]) + d[1] * (m0[1] - away[1]) : Math.abs(sx) > Math.abs(sy) ? -d[1] : d[0]; if (out < 0) n = [-n[0], -n[1]]; }
  const px = sl / L, w = 25 * z / px, at = (t, k) => pr([A[0] + u[0] * t + n[0] * w * k, A[1] + u[1] * t + n[1] * w * k]); path(g, [at(0, 0), at(L, 0), at(L, 1), at(0, 1)], true); g.fillStyle = 'rgba(255,210,31,.95)'; g.fill(); g.lineWidth = 1.1 * z; g.strokeStyle = INK; g.stroke();
  // хуваарь: дэлгэц дээр багтах хамгийн нарийн алхам
  const ST = [1, 5, 10, 50, 100, 500, 1000, 5000, 10000], mi = ST.find(s => s * px >= 4.4 * z) || 10000, md = ST[ST.indexOf(mi) + 1] || 1e5, mj = ST.find(s => s >= Math.max(10, md) && s * px >= 25 * z) || 1e5; g.lineWidth = .95 * z; g.beginPath();
  for (let i = 1; i * mi < L - 1e-6 && i < 900; i++) { const t = i * mi, p = at(t, 0), q = at(t, t % mj < 1e-6 ? .52 : t % md < 1e-6 ? .4 : .25); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); } g.stroke();
  let an = Math.atan2(sy, sx); if (an > Math.PI / 2 || an <= -Math.PI / 2) an += Math.PI; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = F(700, 11 * z);
  for (let t = mj; t < L - 5 * z / px; t += mj) { const p = at(t, .75); g.save(); g.translate(p[0], p[1]); g.rotate(an); g.fillStyle = t % 100 < 1e-6 ? RED : INK; g.fillText(mj >= 1000 ? `${t / 1000} м` : String(t / 10), 0, 0); g.restore(); }
  const k = 3.4 * z / px; path(g, [at(0, -.18), at(0, 1.06), at(-k, 1.06), at(-k, -.18)], true); g.fillStyle = '#aeb7be'; g.fill(); g.lineWidth = .9 * z; g.stroke();                       // үзүүрийн дэгээ
  for (let i = 0, m = Math.min(60, Math.ceil(sl / (22 * z))); i <= m; i++) { const p = at(L * i / m, .5); box.used.push([p[0], p[1], 21 * z, 21 * z]); }     // бичвэр зурвасыг дарахгүй
  const o = at(L / 2, 1), v = [o[0] - m0[0], o[1] - m0[1]], l = Math.hypot(...v) || 1; return { a, b, c: [o[0], o[1], v[0] / l, v[1] / l, o] };
}

export function drawItem(g, it, S, to, z, hot, box) {
  if (!it.mm || !S.pose) return; S = { pose: S.pose, h: it.h || 0 }; const e = box.err ? errText(it) : '', pr = X => to(C.projectPoint(S.pose, [X[0], X[1], -S.h])), line = (P, close) => { path(g, P, close); g.lineJoin = 'round'; g.lineWidth = 5 * z; g.strokeStyle = 'rgba(20,23,26,.75)'; g.stroke(); g.lineWidth = 2.6 * z; g.strokeStyle = TAPE; g.stroke(); }, mean = P => [P.reduce((s, p) => s + p[0], 0) / P.length, P.reduce((s, p) => s + p[1], 0) / P.length], tags = [];
  if (it.type === 'dist') { const r = tape(g, S, it.mm[0], it.mm[1], to, z, null, box); if (r) { tags.push([value(it), e, r.c]); if (hot) { dot(g, r.a, z); dot(g, r.b, z); } } }
  if (it.type === 'circle' && it.c) {
    const P = Array.from({ length: 72 }, (_, i) => pr([it.c[0] + it.r * Math.cos(i * Math.PI / 36), it.c[1] + it.r * Math.sin(i * Math.PI / 36)])), c = pr(it.c), k = 7 * z; line(P, true); g.lineWidth = 1.6 * z; g.strokeStyle = RED; g.beginPath(); g.moveTo(c[0] - k, c[1]); g.lineTo(c[0] + k, c[1]); g.moveTo(c[0], c[1] - k); g.lineTo(c[0], c[1] + k); g.stroke();
    const top = P.reduce((q, p) => p[1] < q[1] ? p : q); box.used.push([c[0], c[1], 2 * (Math.max(...P.map(p => p[0])) - c[0]), 2 * (c[1] - top[1]), .5]); tags.push([value(it), e, [top[0], top[1], 0, -1, top]]); if (hot && !it.edge) it.pts.forEach(p => dot(g, to(p), z));
  }
  if (it.type === 'rect') { const Q = it.pts.map(to), c = mean(Q); line(Q, true); const a = tape(g, S, it.mm[0], it.mm[1], to, z, c, box), b = tape(g, S, it.mm[1], it.mm[2], to, z, c, box), [ta, tb] = pair(it); if (a) tags.push([ta, e && fmtErr(it.e), a.c]); if (b) tags.push([tb, e && fmtErr(it.e2), b.c]); if (hot) Q.forEach(p => dot(g, p, z)); }
  if (it.type === 'part') {
    const A = it.part, m = it.mm, c = pr([(m[0][0] + m[2][0]) / 2, (m[0][1] + m[2][1]) / 2]), a = tape(g, S, m[0], m[1], to, z, c, box), b = it.round ? null : tape(g, S, m[1], m[2], to, z, c, box), [ta, tb] = it.round ? [value(it)] : pair(it); line(A.px.map(to), true); for (const q of A.holes) if (q.px) line(q.px.map(to), true);
    if (a) tags.push([ta, e && fmtErr(it.e), a.c]); if (b) tags.push([tb, e && fmtErr(it.e2), b.c]);
    for (const d of it.dims) if (d.type === 'circle' && d.label === 'Нүх') { const q = pr(d.pts[0]), t = pr([d.pts[0][0], d.pts[0][1] - d.value / 2]); box.used.push([q[0], q[1], 2 * Math.abs(q[1] - t[1]), 2 * Math.abs(q[1] - t[1]), .5]); tags.push([dimText(d), '', [t[0], t[1], 0, -1, t]]); }
    if (A.pcd) { path(g, Array.from({ length: 73 }, (_, i) => pr([A.pcd.c[0] + A.pcd.r * Math.cos(i * Math.PI / 36), A.pcd.c[1] + A.pcd.r * Math.sin(i * Math.PI / 36)])), true); g.setLineDash([9 * z, 4 * z, 2 * z, 4 * z]); g.lineWidth = 1.5 * z; g.strokeStyle = RED; g.stroke(); g.setLineDash([]); const h = A.holes.find(q => q.type === 'circle' && Math.abs(C.dist(q.c, A.pcd.c) - A.pcd.r) < 2), t = h ? Math.atan2(h.c[1] - A.pcd.c[1], h.c[0] - A.pcd.c[0]) + Math.PI / (A.pcd.n || 6) : 1.2, q = pr([A.pcd.c[0] + A.pcd.r * Math.cos(t), A.pcd.c[1] + A.pcd.r * Math.sin(t)]); tags.push([`тойрог Ø ${num(A.pcd.r * 2, 1)} мм`, '', [q[0], q[1], 0, 1, q]]); }
  }
  if (it.type === 'angle') { const Q = it.pts.map(to), [a, v, b] = Q, r = Math.min(C.dist(a, v), C.dist(b, v), 46 * z) * .8, A = Math.atan2(a[1] - v[1], a[0] - v[0]); let d = Math.atan2(b[1] - v[1], b[0] - v[0]) - A; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; line(Q); g.beginPath(); g.arc(v[0], v[1], r, A, A + d, d < 0); g.lineWidth = 3 * z; g.strokeStyle = RED; g.stroke(); tags.push([value(it), e, [v[0] + Math.cos(A + d / 2) * (r + 46 * z), v[1] + Math.sin(A + d / 2) * (r + 24 * z)]]); if (hot) Q.forEach(p => dot(g, p, z)); }
  if (it.type === 'area') { const Q = it.pts.map(to); path(g, Q, true); g.fillStyle = 'rgba(255,210,31,.24)'; g.fill(); line(Q, true); tags.push([value(it), e, mean(Q)]); if (hot) Q.forEach(p => dot(g, p, z)); }
  box.later.push(...tags);
}
