// Зургийн метр — дэлгэц. Математик core.js-д, зураг таних detect.js-д, зурах нь draw.js-д.
import * as C from './core.js';
import { snapTo, findCircle, shrink, toGray, findPage, findSheet, refineQuad, sharpness } from './detect.js';
import { findAny, fitKind } from './find.js';
import { lens, loadPhoto, toCanvas } from './photo.js';
import { drawItem, labels, dot, path, INK, TAPE } from './draw.js';
import { fmtLen, value, errText, num, dimText } from './text.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const cv = $('#cv'), cx = cv.getContext('2d');
const S = { img: null, gray: null, pyr: [], K: null, fl: [], fs: 0, ref: null, base: null, pose: null, items: [], draft: [], tool: 'part', h: 0, mode: 'measure', V: { k: 1, x: 0, y: 0 }, W: 0, H: 0, aim: null, seq: 1, no: 0 };
const REF = { a4: 'A4 цаас', markers: 'Хэмжих хуудас', card: 'Банкны карт', custom: 'Өөр цаас' }, NAME = { part: 'Сэлбэг', dist: 'Зай', circle: 'Нүх', rect: 'Тэгш өнцөгт', angle: 'Өнцөг', area: 'Талбай' };
const HINT = {
  part: ['Сэлбэг дээрээ нэг дарна. Хүрээ, нүх, бүх хэмжээ нь өөрөө гарна.'], part0: ['Сэлбэг дээрээ нэг дарна. 2 мм-ээс зузаан бол эхлээд дээд талын «Зузаан»-ыг дарж бичнэ үү.'],
  dist: ['Эхний цэгээ дарна. Дарж барьвал томруулж харуулна.', 'Хоёр дахь цэгээ дарна.'],
  circle: ['Нүхний дотор талд нэг дарна.'],
  circle3: ['Тойргийн ирмэг дээр 1-р цэг', 'Ирмэг дээр 2-р цэг', 'Ирмэг дээр 3-р цэг'],
  rect: ['Эхний буланг дарна. Хавтан, хана, хаалга, цонх хэмжинэ.', 'Дараагийн булан', '3 дахь булан', '4 дэх булан'],
  angle: ['Эхний тал дээр нэг цэг', 'Өнцгийн орой', 'Хоёр дахь тал дээр нэг цэг'],
  area: ['Хүрээний эхний буланг дарна.', 'Дараагийн булан', 'Дараагийн булан', 'Дараагийн булан. Эхний цэгээ дарвал хаагдана.'],
  height: ['Босоо ирмэгийн доод үзүүрийг дарна: ширээнд хүрсэн газар нь.', 'Түүний яг дээрх дээд үзүүрийг дарна.'],
  fix: ['Дөрвөн цэгийг цаасны булан бүр дээр чирээд «Болсон» дарна.'], fixCard: ['Дөрвөн цэгийг картын булан бүр дээр чирээд «Болсон» дарна.'],
};

// ── жижиг туслахууд ──
let toastT;
const toast = t => { $$('.toast').forEach(e => e.remove()); const e = document.createElement('p'); e.className = 'toast'; e.setAttribute('role', 'status'); e.textContent = t; ($('dialog[open]') || document.body).append(e); clearTimeout(toastT); toastT = setTimeout(() => e.remove(), 4200); };
const busy = t => { const e = $('#busy'); e.textContent = t || ''; e.hidden = !t; };
const show = id => { for (const s of ['home', 'work', 'vid']) $('#' + s).hidden = s !== id; if (id === 'work') resize(); if (id !== 'vid') $('#v').pause?.(); scrollTo(0, 0); };
const toScr = p => [(p[0] + .5) * S.V.k + S.V.x, (p[1] + .5) * S.V.k + S.V.y], toImg = p => [(p[0] - S.V.x) / S.V.k - .5, (p[1] - S.V.y) / S.V.k - .5];
const camera = f => ({ f, cx: S.img.width / 2 - .5, cy: S.img.height / 2 - .5 });
const pixels = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;

// ── зураг таниулах ── (тусдаа урсгалд; болохгүй бол энд)
let worker, wid = 0; const wait = new Map();
function ask(m, move = []) {
  if (worker === undefined) try {
    worker = new Worker(new URL('worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = e => { const r = wait.get(e.data.id); wait.delete(e.data.id); r?.(e.data); };
    worker.onerror = () => { worker = null; for (const r of wait.values()) r({ error: 'worker' }); wait.clear(); };
  } catch { worker = null; }
  if (!worker) return null; const id = ++wid; return new Promise(r => { wait.set(id, r); worker.postMessage({ ...m, id }, move); });
}
async function look(kind, op) { const c = S.img, width = c.width, height = c.height, f = S.K.f, d = pixels(c), r = await ask({ op, kind, data: d.buffer, width, height, f, fl: S.fl, no: S.no }, [d.buffer]); if (r && !r.error) return r; const im = { data: pixels(c), width, height }; return op ? { gray: toGray(im) } : findAny(im, f, toGray(im), kind, S.fl); }
async function seek1(p, h) {                                                          // «Бүтнээр»: сэлбэгийн хүрээ, нүх, бүх хэмжээ
  const m = { op: 'part', no: S.no, pose: S.pose, o: { h, tap: p, ref: { kind: S.ref.kind, sheet: S.ref.sheet, points: S.ref.points } } }; let r = await ask(m);
  if (!r || r.error) { const A = await import('./auto.js'), part = A.findPart({ data: pixels(S.img), width: S.img.width, height: S.img.height }, S.gray, m.pose, m.o); r = { part, dims: part && A.partDims(part) }; } return r;
}

const KIND = [['a4', 'A4 цаас'], ['card', 'Банкны карт'], ['custom', 'Өөр цаас']], short = k => ({ a4: 'A4 цаас', card: 'Карт' })[k] || 'Цаас';
const FREE = [.9, .45, 0];                                                           // тайрсан зураг: фокус, төв хоёул тодорхойгүй
// Боломжит линзүүд: [фокус, эргэлзээ, торгууль]. EXIF байвал түүгээр. Байхгүй бол (сайтаас шууд авсан зураг) iPhone-ийн 1×, 0,5×, 2×, 5×, бусад утас
function lenses(f35, w, h, video) {
  const L = Math.max(w, h), q = L / Math.min(w, h), sq = q < 1.012, std = sq || [4 / 3, 3 / 2, 16 / 9].some(v => Math.abs(q / v - 1) < .004); S.crop = !std && !video;       // камер яг 4:3, 3:2, 16:9, 1:1 зураг гаргадаг
  const list = S.crop ? [FREE] : video ? [[.74, .07, 0], [.42, .08, 4], [1.5, .1, 4]] : [[.694, .04, 0], [.375, .05, 4], [1.388, .05, 4], [3.47, .05, 6], [.72, .2, 5]]; return f35 && std ? [[C.focalFrom35(f35, w, h), .02, 0]] : list.map(([a, ...r]) => [a * L * (sq ? 4 / 3 : 1), ...r]);
}
const free = c => { if (c) c.width = c.height = 0; };                                 // iPhone зургийн санах ойг өөрөө удаан чөлөөлдөг
async function open(canvas, ex = {}, video) {
  if (S.img !== canvas) free(S.img);
  Object.assign(S, { id: Date.now(), lens: 0, amb: 0, no: ++S.no, img: canvas, gray: null, pyr: [], items: [], draft: [], h: 0, pose: null, base: null, ref: null, wall: null, far: 0, asked: 0, mode: 'measure', aim: null, c3: 0 });
  if (S.tool === 'rect') S.tool = 'part'; S.fl = lenses(ex.f35, canvas.width, canvas.height, video); S.K = camera(S.fl[0][0]);
  if (history.state?.s !== 'work') history.pushState({ s: 'work' }, ''); show('work'); ui(); fit(); busy('Цаасыг хайж байна…'); paint(); await new Promise(r => setTimeout(r, 30));
  const r = await look(); if (S.img !== canvas) return; pyramid(r.gray); busy();
  if (r.ref) { setRef(r.ref, true); focus(); if (S.crop) toast('Энэ зураг тайрагдсан бололтой. Эх зургаа сонговол илүү нарийн гарна.'); else if (ex.f && ex.f < 3 && !S.far) toast('Энэ зургийг 0,5× эсвэл макро камераар авсан байна. Арай холоос, 1× эсвэл 2×-ээр дарвал илүү нарийн гарна.'); } else { startFix(); toast('Цаас олдсонгүй. Дөрвөн буланг нь гараар заана уу.'); } paint(); save();
}
const pyramid = g => { S.gray = g; S.pyr = [g]; for (let i = 1; i < 4; i++) S.pyr.push(shrink(S.pyr[i - 1], 2)); };
// Цаас, сэлбэг орчим руу ойртоно. Цаас нь маш жижиг бол (хана) зургийг бүтнээр нь үлдээнэ
const corners = pose => C.sheetCorners(S.ref.sheet).map(p => C.projectPoint(pose || S.base, [p[0], p[1], 0])), span = P => { const X = P.map(p => p[0]), Y = P.map(p => p[1]); return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; };
function focus() {
  if (S.far) return; const [a, c, b, d] = span(corners()), W = S.img.width, H = S.img.height, k = clamp(Math.min(S.W / ((b - a) * 2.2), (S.H - 208) / ((d - c) * 1.5)), S.V.min, S.V.min * 3), w = S.W / k, h = (S.H - 208) / k, at = (m, lo, hi, v) => v > hi - lo ? clamp(m, hi + v * .04 - v / 2, lo - v * .04 + v / 2) : (lo + hi) / 2;
  const x = clamp(at(W / 2, a, b, w), Math.min(w, W) / 2, W - Math.min(w, W) / 2), y = clamp(at(H / 2, c, d, h), Math.min(h, H) / 2, H - Math.min(h, H) / 2); S.V.k = k; S.V.x = S.W / 2 - x * k; S.V.y = 108 + (S.H - 208) / 2 - y * k;     // цаас бүтэн харагдана, үлдсэн зай нь зургийн төв рүү: сэлбэг тэнд байдаг
}
function setRef(ref, auto) {
  S.ref = { ...ref, auto }; const mm = ref.points.map(p => p.mm), px = ref.points.map(p => p.px), L = Math.max(S.img.width, S.img.height), [a, c, b, d] = span(px), size = Math.max(b - a, d - c);
  const pick = l => C.pickFocal(f => C.solvePose(mm, px, camera(f)), l, px.length, Math.max(auto ? .6 : 2, size * .001)); let q = pick(S.fl);
  if (q && S.fl.length === 1 && !S.crop && !S.lens && q.j > 20) { const l = [[FREE[0] * L, FREE[1], 0]], r = pick(l); if (r && r.j + 15 < q.j) { S.crop = true; S.fl = l; q = r; } }              // талын харьцаа нь зөв ч EXIF-тэй таарахгүй: тайрсан
  if (!q) { S.ref = null; return startFix(); } S.K = camera(q.f); S.fs = q.s;
  S.amb = S.fl.length > 3 && q.js.slice(0, 4).filter(j => j < q.j + 5).length > 1; S.base = S.crop || q.r.rms > Math.max(2.5, size * .003) ? C.loose(q.r, mm, px) : q.r; S.far = size < L * .11;                                     // S.far: цаас маш жижиг харагдвал өрөө, хана
  if (S.far && S.tool === 'part') S.tool = 'rect'; replane(); ui();
}
// Хавтгайг цаасаар; хана шиг том тэгш өнцөгт байвал хамгийн томынх нь 4 булангаар нарийвчилна (масштабыг цаас өгнө)
function replane() {
  S.pose = S.base; S.wall = null; S.wf = 0; const R = S.ref;
  if (S.base && R.kind !== 'markers' && !S.crop) {
    const big = S.items.filter(it => it.type === 'rect' && !it.h).map(it => { const m = it.pts.map(p => C.pxToPlane(p, S.base)); return { it, m, s: Math.max(C.dist(m[0], m[1]), C.dist(m[1], m[2])) }; }).filter(q => q.s > R.sheet.h * 2.2).sort((a, b) => b.s - a.s)[0];
    if (big) { const px = R.points.map(p => p.px), q = C.pickFocal(f => C.solveWall(big.it.pts, px, R.sheet, camera(f)), S.fs < .03 ? [[S.K.f, .02, 0]] : S.fl, 8, 1.2); if (q && q.r.rms < 6 && Math.abs(q.r.w / C.dist(big.m[0], big.m[1]) - 1) < .5) { S.wall = big.it.id; S.pose = q.r.pose; S.wf = q.f; S.ws = q.s; } }
  }
  S.items.forEach(calc);
}

// ── цаасны буланг гараар ──
function startFix(kind) {
  S.mode = 'fix'; S.draft = []; S.force = 0; const r = S.ref, w = S.img.width, h = S.img.height, a = toImg([S.W * .28, S.H * .3]), b = toImg([S.W * .72, S.H * .62]);
  S.quad = r && r.kind !== 'markers' ? r.points.map(p => p.px.slice()) : r ? corners() : [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]].map(p => [clamp(p[0], 0, w), clamp(p[1], 0, h)]);
  S.fixKind = kind || (r && r.kind !== 'markers' ? r.kind : 'a4'); ui(); paint();
}
const around = Q => { const c = [Q.reduce((s, p) => s + p[0], 0) / Q.length, Q.reduce((s, p) => s + p[1], 0) / Q.length]; return Q.slice().sort((a, b) => Math.atan2(a[1] - c[1], a[0] - c[0]) - Math.atan2(b[1] - c[1], b[0] - c[0])); };
function endFix() {
  const k = S.fixKind, sh = k === 'custom' ? S.custom : C.SHEETS[k], q = around(S.quad), r = S.gray && refineQuad(S.gray, q, { R: clamp(Math.round(9 / S.V.k), 6, 26) });
  const ok = r && r.support > .3 && r.quad.every((p, i) => C.dist(p, q[i]) < 40 / S.V.k), Q = ok ? r.quad : q, fit = d => fitKind(Q, d, [...S.fl, [FREE[0] * Math.max(S.img.width, S.img.height), FREE[1], 10]], S.img.width, S.img.height, 2), o = fit(sh); if (!o || C.area(Q) < 400) return toast('Дөрвөн цэг дөрвөлжин үүсгэхгүй байна. Цэгүүдээ шалгана уу.');
  if (!S.force && !S.crop) {
    const [a, c, b, d] = span(Q), alt = KIND.find(([n]) => n !== k && C.SHEETS[n] && fit(C.SHEETS[n]).j + 6 < o.j); if (alt || o.r.rms > Math.max(b - a, d - c) * .012) { S.force = 1; return toast(alt ? `Заасан хэлбэр «${alt[1]}»-тай илүү таарч байна. Төрлөө шалгаад «Болсон»-ыг дахин дарна уу.` : `Заасан хэлбэр «${REF[k]}»-тай таарахгүй байна. Булангуудаа шалгаад «Болсон»-ыг дахин дарна уу.`); }
  }
  S.mode = 'measure'; setRef({ kind: k, sheet: sh, points: o.quad.map((px, i) => ({ px, mm: C.sheetCorners(sh)[i] })) }, false); if (S.ref) S.ref.rough = !ok; S.items.forEach(calc); paint(); save();
}

// ── хэмжээ тооцох ──
const onPlane = (p, h = S.h) => C.pxToPlane(p, S.pose, h);
function calc(it) {
  it.h ??= S.h; if (!S.pose) return it; if (it.type === 'part') return calcPart(it); const m = it.pts.map(p => onPlane(p, it.h)); it.mm = m;
  if (it.type === 'dist') it.v = C.dist(m[0], m[1]);
  if (it.type === 'angle') it.v = C.angle(m[0], m[1], m[2]);
  if (it.type === 'area') { it.v = C.area(m); it.per = C.perimeter(m); }
  if (it.type === 'circle') { const c = C.fitCircle(it.edge ? it.edge.map(p => onPlane(p, it.h)) : m); if (c) { it.c = c.c; it.r = c.r; it.v = c.r * 2; } }
  if (it.type === 'rect') { const [a, b, c, d] = m.map((p, i) => C.dist(p, m[(i + 1) % 4])); it.w = (a + c) / 2; it.hh = (b + d) / 2; it.v = it.w; it.skew = Math.max(Math.abs(a - c), Math.abs(b - d)); }
  return later(it);
}
const later = it => { it.e = it.e2 = null; clearTimeout(it.t); it.t = setTimeout(() => { it.e = error(it); if (it.type === 'rect' && !it.told && it.skew > Math.max(2.5 * Math.max(it.e, it.e2), it.v * .012)) { it.told = 1; toast(`Эсрэг талууд нь ${fmtLen(it.skew)} зөрж байна. Цэгүүдээ шалгана уу, эсвэл жинхэнэ тэгш өнцөгт биш байж магадгүй.`); } ui(); paint(); }, 60); return it; };
// Автоматаар гаргасан сэлбэг. Зузаан, цаас өөрчлөгдвөл дахин таниулна
function calcPart(it) {
  if (it.pose !== S.pose || it.at !== it.h) { clearTimeout(it.t); it.t = setTimeout(() => autoPart(it.pts[0], it), 60); return it; }
  const z = it.part.size; it.mm = z.pts; it.w = C.dist(z.pts[0], z.pts[1]); it.hh = C.dist(z.pts[1], z.pts[2]); it.v = it.w;
  it.round = it.dims.find(d => d.label === 'Гадна диаметр')?.value || 0; if (it.round) { const c = [(z.pts[0][0] + z.pts[2][0]) / 2, (z.pts[0][1] + z.pts[2][1]) / 2], r = it.round / 2; it.mm = [[c[0] - r, c[1] - r], [c[0] + r, c[1] - r], [c[0] + r, c[1] + r], [c[0] - r, c[1] + r]]; }             // дугуй: хэмжээсийг цаастай зэрэгцээ тавина
  return later(it);
}
const WARN = { shadow: 'Сүүдэр унасан тул хүрээ зарим хэсэгтээ зөрсөн байж магадгүй. Зураг дээрээс шалгана уу.', edge: 'Сэлбэг зурагт бүтэн ороогүй байна.', 'low-contrast': 'Сэлбэг, дэвсгэр хоёрын өнгө ойролцоо байна. Хүрээг зураг дээрээс шалгана уу.' };
async function autoPart(p, old) {
  const img = S.img, pose = S.pose, h = old ? old.h : S.h; let r = null; busy('Хэмжиж байна…'); await new Promise(q => setTimeout(q, 30)); try { r = await seek1(p, h); } catch (e) { console.warn(e); } if (S.img !== img) return; busy();
  if (!r?.part) { if (old) drop(old); toast('Сэлбэгийн хүрээг ялгаж чадсангүй. Өнгө нь ялгарах дэвсгэр дээр тавьж дахин дарна уу, эсвэл цэгээр хэмжинэ үү.'); return; }
  const it = Object.assign(old || { type: 'part', pts: [p], ok: true }, { part: r.part, dims: r.dims, pose, h, at: h }); if (old) { calc(it); ui(); paint(); } else { add(it); fly(r.part.px); } const w = (r.part.warnings || []).map(k => WARN[k]).find(Boolean); if (w) toast(w);
}
// Боломжит алдаа ±2σ (мм, өнцөгт градус): цаасны өнцөг, заасан цэг, фокус, зузаан, цаасны өөрийнх нь хүлцэл
function error(it) {
  const R = S.ref, own = S.wall === it.id && it.id, f0 = S.wall ? S.wf : S.K.f, fs = S.wall ? S.ws : S.fs, n = R.points.length * 2, tol = own ? .004 : { a4: .004, card: .0015, markers: .004, custom: .002 }[R.kind], ed = it.type === 'circle' && it.edge, T = it.type === 'part' ? 'rect' : it.type, pts = ed ? [0, .25, .5, .75].map(t => ed[Math.floor(ed.length * t)]) : it.part ? it.mm.map(m => C.projectPoint(S.pose, [m[0], m[1], -it.h])) : it.pts;
  const sR = R.auto ? .35 : R.rough ? 2.5 : .7, sP = ed || it.part ? .3 : it.ok ? .7 : clamp(.4 / S.V.k, 1, 5), x = [...R.points.flatMap(p => p.px), ...pts.flat(), f0, it.h], sg = x.map((_, i) => i < n ? sR : i < x.length - 2 ? sP : i === x.length - 2 ? f0 * fs : it.h ? Math.max(.3, it.h * .02) : 0);
  const pick = (y, two) => {
    const q = R.points.map((_, i) => [y[i * 2], y[i * 2 + 1]]), K = camera(y[y.length - 2]); if (own) { const r = C.solveWall(pts.map((_, i) => [y[n + i * 2], y[n + i * 2 + 1]]), q, R.sheet, K); return r ? two ? r.h : r.w : NaN; }
    const mm = R.points.map(p => p.mm); let P = C.solvePose(mm, q, K); if (!P) return NaN; if (S.base.H) P = C.loose(P, mm, q); const m = pts.map((_, i) => C.pxToPlane([y[n + i * 2], y[n + i * 2 + 1]], P, y[y.length - 1]));
    if (T === 'angle') return C.angle(...m); if (T === 'area') return C.area(m); if (T === 'circle') return ed ? (C.dist(m[0], m[2]) + C.dist(m[1], m[3])) / 2 : 2 * (C.fitCircle(m)?.r || 0);
    if (T === 'rect') return two ? (C.dist(m[1], m[2]) + C.dist(m[0], m[3])) / 2 : (C.dist(m[0], m[1]) + C.dist(m[3], m[2])) / 2; return C.dist(m[0], m[1]);
  };
  const one = two => { const v = pick(x, two), s = C.propagate(y => pick(y, two), x, sg), sys = T === 'angle' ? 0 : v * (tol + (S.crop ? .5 * it.h / S.base.height : 0)) * (T === 'area' ? 2 : 1); return Math.hypot(2 * s, sys) + (T === 'area' ? 0 : .1); };
  if (T === 'rect') it.e2 = one(1); return one(0);
}

// ── цэг тавих ── ойрын өнцөг, ирмэгт том зургаас нарийн руу наана
const snapAt = (p, R) => snapTo(S.pyr, p, R);
const reach = () => clamp((S.mode === 'height' ? 8 : 15) / S.V.k, 5, 120), tool = () => S.mode === 'height' ? 'height' : S.tool === 'circle' && S.c3 ? 'circle3' : S.tool, NEED = { dist: 2, circle3: 3, rect: 4, angle: 3, height: 2, area: 99 };
// same: өмнө тавьсан цэг дээр дарвал яг тэр цэгийг дахин ашиглана
function place(p, same) {
  if (!S.pose || S.mode === 'fix' || p[0] < 0 || p[1] < 0 || p[0] > S.img.width - 1 || p[1] > S.img.height - 1) return; const t = tool();
  if (t === 'part') return autoPart(p);
  if (t === 'circle') {
    const q = onPlane(p), mm = Math.max(C.dist(q, onPlane([p[0] + 1, p[1]])), C.dist(q, onPlane([p[0], p[1] + 1]))), r = findCircle(S.gray, p, C.planeH(S.pose, S.h), { rMax: Math.min(S.img.width, S.img.height) * .48 * mm, rMin: 3 * mm });
    if (r) add({ type: 'circle', pts: [p], edge: r.px, ok: true }); else { S.c3 = 1; toast('Ирмэгийг өөрөө олсонгүй. Тойргийн ирмэг дээр гурван цэг заана уу.'); ui(); } return;
  }
  if (t === 'area' && S.draft.length > 2 && C.dist(toScr(p), toScr(S.draft[0].p)) < 26) return finishArea();
  let s = same ? { p: same.slice(), type: 'same' } : snapAt(p, reach()); const last = S.draft[S.draft.length - 1]; if (last && C.dist(last.p, s.p) < 2) { if (C.dist(last.p, p) < 9 / S.V.k) return; s = { p, type: 'none' }; }       // өмнөх цэг рүү наалдвал дарсан газраа үлдэнэ
  S.draft.push({ p: s.p, ok: s.type !== 'none' });
  if (S.draft.length >= NEED[t]) {
    const d = S.draft, pts = d.map(q => q.p), ok = d.every(q => q.ok); S.draft = [];
    if (t === 'height') { const h = C.heightFromEdge(pts[0], pts[1], S.pose); S.mode = 'measure'; if (h == null || h < .3) toast('Зураг бараг эгц дээрээс авагдсан тул зузааныг тооцож чадсангүй. Ташуу талаас нь дарна уу, эсвэл зузааныг нь бичнэ үү.'); else { setH(Math.round(h * 10) / 10); toast(`Зузааныг ${num(h, 1)} мм гэж тооцлоо.`); } }
    else if (t === 'rect') { add({ type: 'rect', pts: around(pts), ok }); if (!S.h) { replane(); ui(); } }
    else { add({ type: t === 'circle3' ? 'circle' : t, pts, ok }); S.c3 = 0; }
  }
  ui(); paint();
}
function finishArea() { if (S.draft.length < 3) return; const d = S.draft; S.draft = []; add({ type: 'area', pts: d.map(q => q.p), ok: d.every(q => q.ok) }); }
function add(it) {
  it.id = S.seq++; it.h ??= S.h; S.items.push(it); calc(it); ui(); paint(); save();
  if (!S.h && !S.far && !S.asked) { S.asked = 1; toast('Зузааныг 0 мм гэж тооцлоо. Сэлбэг зузаан бол дээд талын «Зузаан»-ыг дарж бичнэ үү.'); } return it;
}
function drop(it) { clearTimeout(it.t); S.items = S.items.filter(q => q !== it); if (S.wall === it.id) replane(); ui(); paint(); save(); }
function undo() { if (S.draft.length) S.draft.pop(); else if (S.mode === 'height') S.mode = 'measure'; else if (S.c3) S.c3 = 0; else if (S.items.length) return drop(S.items[S.items.length - 1]); ui(); paint(); }
// Зузаан: өмнө нь зузаангүй хэмжсэн зүйлс дагаж өөрчлөгдөнө; өөр зузаантай хэмжсэн байвал зөвхөн хэрэглэгч «Бүх хэмжээнд» гэвэл
function setH(h, all = !S.items.some(it => it.h)) { S.h = h; S.asked = 1; if (all) S.items.forEach(it => { it.h = h; }); replane(); ui(); paint(); save(); }

// ── дэлгэц ──
let raf = 0; const paint = () => { if (!raf) raf = requestAnimationFrame(draw); };
function draw() {
  raf = 0; if (!S.img || $('#work').hidden) return; const d = Math.min(3, devicePixelRatio || 1), { k, x, y } = S.V, line = (P, close, w, c) => { path(cx, P, close); cx.lineWidth = w; cx.strokeStyle = c; cx.stroke(); };
  cx.setTransform(d, 0, 0, d, 0, 0); cx.fillStyle = INK; cx.fillRect(0, 0, S.W, S.H); cx.imageSmoothingEnabled = k * d < 3; cx.imageSmoothingQuality = 'medium'; cx.drawImage(S.img, x, y, S.img.width * k, S.img.height * k);
  if (S.mode === 'fix') { const P = S.quad.map(toScr); path(cx, P, true); cx.fillStyle = 'rgba(255,210,31,.16)'; cx.fill(); line(P, true, 2.4, TAPE); P.forEach(p => dot(cx, p, 1, 9)); }
  else if (S.pose) {
    cx.setLineDash([7, 5]); line((S.ref.kind === 'markers' ? corners() : S.ref.points.map(p => p.px)).map(toScr), true, 2, 'rgba(69,208,124,.95)'); cx.setLineDash([]);
    const box = { w: S.W, h: S.H, used: [], later: [] }; S.items.forEach((it, i) => { box.err = i === S.items.length - 1; drawItem(cx, it, S, toScr, 1, true, box); }); labels(cx, box, 1); const D = S.draft.map(q => toScr(q.p)); if (D.length > 1) line(D, false, 2.6, TAPE); D.forEach(p => dot(cx, p, 1));
  }
  $('#hint').style.visibility = S.aim ? 'hidden' : ''; if (S.aim) loupe(S.aim);
}
function loupe({ f, p, s }) {
  const R = 66, z = clamp(S.V.k * 4, 1.3, 6), x = f[0] < S.W / 2 ? S.W - R - 14 : R + 14, y = R + 74, ring = (r, w, c) => { cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.lineWidth = w; cx.strokeStyle = c; cx.stroke(); };
  cx.save(); cx.beginPath(); cx.arc(x, y, R, 0, 7); cx.clip(); cx.fillStyle = INK; cx.fillRect(x - R, y - R, R * 2, R * 2); cx.imageSmoothingEnabled = z < 2.4; cx.drawImage(S.img, x - (p[0] + .5) * z, y - (p[1] + .5) * z, S.img.width * z, S.img.height * z);
  cx.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { cx.moveTo(x + a * 9, y + b * 9); cx.lineTo(x + a * R, y + b * R); } cx.strokeStyle = 'rgba(20,23,26,.7)'; cx.lineWidth = 3; cx.stroke(); cx.strokeStyle = '#fff'; cx.lineWidth = 1.4; cx.stroke(); if (s) dot(cx, [x + (s[0] - p[0]) * z, y + (s[1] - p[1]) * z], 1, 4); cx.restore(); ring(R, 3, '#fff'); ring(R + 2, 1, INK);
}
function resize() { const r = cv.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); if (!r.width) return; const ch = S.W !== r.width || S.H !== r.height; S.W = r.width; S.H = r.height; cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); if (ch) fit(); paint(); }
function fit() { if (!S.img || !S.W) return; const t = 108, b = 100, k = Math.min(S.W / S.img.width, (S.H - t - b) / S.img.height); S.V = { k, x: (S.W - S.img.width * k) / 2, y: t + (S.H - t - b - S.img.height * k) / 2, min: k }; }
// Хэмжсэн сэлбэг рүү зөөлөн ойртоно
let flight = 0; function fly(P) {
  const [a, c, b, d] = span(P), k = clamp(Math.min(S.W / ((b - a) * 1.75), (S.H - 250) / ((d - c) * 1.7)), S.V.min, S.V.min * 9), A = { ...S.V }, B = { k, x: S.W / 2 - (a + b) / 2 * k, y: 116 + (S.H - 240) / 2 - (c + d) / 2 * k }, T = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 380, t0 = performance.now(), my = ++flight;
  const step = t => { if (my !== flight || P0.size) return; const u = T ? clamp((t - t0) / T, 0, 1) : 1, e = 1 - (1 - u) ** 3; S.V.k = A.k * (B.k / A.k) ** e; const q = A.k === B.k ? e : (S.V.k - A.k) / (B.k - A.k); S.V.x = A.x + (B.x - A.x) * q; S.V.y = A.y + (B.y - A.y) * q; paint(); if (u < 1) requestAnimationFrame(step); }; requestAnimationFrame(step);
}
function zoom(k, c) { const V = S.V, n = clamp(k, V.min * .8, 8), q = n / V.k; V.x = c[0] - (c[0] - V.x) * q; V.y = c[1] - (c[1] - V.y) * q; V.k = n; }
function keep() { const V = S.V, w = S.img.width * V.k, h = S.img.height * V.k; V.x = clamp(V.x, S.W * .35 - w, S.W * .65); V.y = clamp(V.y, S.H * .4 - h, S.H * .6); }

// ── хуруу ── богино дарвал цэг, удаан дарвал томруулагчаар онилно, чирвэл зөөнө, хоёр хуруугаар томруулна
const P0 = new Map(), P = P0; let G = null, hold = 0;
const handles = () => S.mode === 'fix' ? S.quad.map((p, i) => ({ p, set: q => { S.quad[i] = q; } })) : [...S.draft.map(d => ({ p: d.p, set: (q, ok) => { d.p = q; d.ok = ok; } })), ...S.items.flatMap(it => it.edge || it.part ? [] : it.pts.map((p, i) => ({ p, it, set: (q, ok) => { it.pts[i] = q; it.ok = ok; calc(it); } })))];
const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const aimAt = f => { const p = toImg(f); S.aim = { f, p, s: snapAt(p, reach()).p }; };
cv.addEventListener('pointerdown', e => {
  if (!S.gray) return; cv.setPointerCapture?.(e.pointerId); const p = pos(e); P.set(e.pointerId, p);
  if (P.size === 2) { clearTimeout(hold); S.aim = null; const [a, b] = [...P.values()]; G = { m: 'pinch', d: C.dist(a, b), k: S.V.k, c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; return paint(); } if (P.size > 2) return;
  const h = handles().map(q => ({ ...q, d: C.dist(toScr(q.p), p) })).sort((a, b) => a.d - b.d)[0];
  if (h && h.d < (S.mode === 'fix' ? 44 : 22)) { const q = toScr(h.p); G = { m: 'drag', h, off: [q[0] - p[0], q[1] - p[1]], p0: p }; if (S.mode === 'fix') { S.aim = { f: p, p: h.p }; paint(); } return; }
  G = { m: 'maybe', p0: p, V: { ...S.V } }; clearTimeout(hold); if (S.mode !== 'fix' && S.pose) hold = setTimeout(() => { if (G?.m === 'maybe') { G.m = 'aim'; aimAt(p); paint(); } }, 210);
});
cv.addEventListener('pointermove', e => {
  if (!P.has(e.pointerId)) return; const p = pos(e); P.set(e.pointerId, p); if (!G) return;
  if (G.m === 'pinch' && P.size >= 2) { const [a, b] = [...P.values()], c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; S.V.x += c[0] - G.c[0]; S.V.y += c[1] - G.c[1]; G.c = c; zoom(G.k * C.dist(a, b) / Math.max(20, G.d), c); keep(); return paint(); }
  if (G.m === 'maybe' && C.dist(p, G.p0) > 9) { clearTimeout(hold); G.m = 'pan'; } if (G.m === 'pan') { S.V.x = G.V.x + p[0] - G.p0[0]; S.V.y = G.V.y + p[1] - G.p0[1]; keep(); paint(); } if (G.m === 'aim') { aimAt(p); paint(); }
  if (G.m === 'drag') { if (!G.moved && C.dist(p, G.p0) < 5) return; G.moved = 1; const q = toImg([p[0] + G.off[0], p[1] + G.off[1]]); G.h.set(q, false); S.aim = { f: p, p: q, s: S.mode === 'fix' ? null : snapAt(q, reach()).p }; paint(); }
});
function up(e) {
  if (!P.has(e.pointerId)) return; const p = P.get(e.pointerId), g = G; P.delete(e.pointerId); clearTimeout(hold); if (g?.m === 'pinch') { G = P.size ? { m: 'pan', p0: [...P.values()][0], V: { ...S.V } } : null; return; } G = null; S.aim = null; if (e.type === 'pointercancel' || !g) return paint();
  if (g.m === 'drag') { if (!g.moved) { if (S.mode !== 'fix') place(toImg(p), g.h.p); return paint(); } if (S.mode !== 'fix') { const s = snapAt(toImg([p[0] + g.off[0], p[1] + g.off[1]]), reach()); g.h.set(s.p, s.type !== 'none'); if (g.h.it?.type === 'rect' && !g.h.it.h) replane(); ui(); save(); } return paint(); }
  if (g.m === 'maybe' || g.m === 'aim') place(toImg(p)); paint();
}
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('wheel', e => { e.preventDefault(); zoom(S.V.k * Math.exp(-e.deltaY * .0016), pos(e)); keep(); paint(); }, { passive: false });
for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, e => { if (!$('#work').hidden) e.preventDefault(); });
cv.addEventListener('keydown', e => { const s = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key], c = [S.W / 2, S.H / 2]; if (s) { S.V.x += s[0]; S.V.y += s[1]; } else if (e.key === '+' || e.key === '=') zoom(S.V.k * 1.25, c); else if (e.key === '-') zoom(S.V.k / 1.25, c); else if (e.key === 'Enter') return place(toImg(c)); else if (e.key === 'Backspace') return undo(); else return; e.preventDefault(); keep(); paint(); });
new ResizeObserver(resize).observe(cv);

// ── товч, самбар ──
const el = (t, x = '') => { const e = document.createElement(t); e.textContent = x; return e; }, sub = it => { if (!it.part) return []; const D = it.dims.filter(d => !/^(Урт|Өргөн|Гадна диаметр)$/.test(d.label)), Z = D.filter(d => d.label === 'Нүхний төв хоорондын зай'), L = []; for (const d of D) { if (Z.length === 2 && Z[0].n === 2 && Z[1].n === 2 && d === Z[1]) continue; const pr = Z.length === 2 && Z[0].n === 2 && Z[1].n === 2 && d === Z[0]; L.push([d.label === 'Нүхний төв хоорондын зай' ? d.label : d.n > 1 && d.type !== 'circle' ? `${d.label}, ${d.n} ширхэг` : d.label, pr ? Z.map(q => num(q.value, 1)).sort((a, b) => parseFloat(b) - parseFloat(a)).join(' × ') + ' мм' : dimText(d)]); } return L; };
function ui() {
  const fix = S.mode === 'fix', H = fix ? HINT[S.fixKind === 'card' ? 'fixCard' : 'fix'] : HINT[tool() === 'part' && !S.h ? 'part0' : tool()], r = $('#bRef'); $('#bUndo').hidden = fix || !(S.draft.length || S.items.length || S.c3 || S.mode === 'height'); $('#hint').textContent = H[Math.min(S.draft.length, H.length - 1)]; r.textContent = fix ? 'Болсон' : S.ref ? REF[S.ref.kind] : 'Цаас'; r.classList.toggle('ok', !fix && !!S.ref); r.classList.toggle('done', fix); $('#bH').textContent = `Зузаан ${num(S.h, S.h % 1 ? 1 : 0)} мм`; $('#bH').classList.toggle('ask', !S.h && !S.far && !!S.items.length); for (const q of ['#bH', '#bList', '#tools']) $(q).hidden = fix; $('#kinds').hidden = !fix; if (fix) $$('#kinds button').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === S.fixKind)); $$('.tool[data-t]').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === S.tool && S.mode === 'measure'));
  $('#ulNone').hidden = !!S.items.length; $('#ulErr').hidden = !S.items.length; $('#pdfBox').hidden = !S.items.some(it => it.part); for (const q of ['#sImg', '#sTxt', '#sDxf']) $(q).disabled = !S.items.length;
  $('#ul').replaceChildren(...S.items.flatMap((it, i) => {
    const li = el('li'), n = el('input'), b = el('b', value(it)), x = el('button'); n.value = it.name || `${NAME[it.type]} ${i + 1}`; n.setAttribute('aria-label', 'Нэр'); n.oninput = () => { it.name = n.value; save(); }; b.append(el('small', [errText(it), it.type === 'area' && `хүрээ ${fmtLen(it.per)}`, it.h && `зузаан ${num(it.h, it.h % 1 ? 1 : 0)}`].filter(Boolean).join(', ')));
    x.type = 'button'; x.setAttribute('aria-label', 'Устгах'); x.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>'; x.onclick = () => drop(it); li.append(n, b, x); return [li, ...sub(it).map(([a, t]) => { const q = el('li', a); q.className = 'sub'; q.append(el('b', t)); return q; })];
  }));
}
function refOptions() {
  const cur = S.mode === 'fix' ? S.fixKind : S.ref?.kind, D = { a4: '210 × 297 мм', card: '85,6 × 54 мм', custom: S.custom ? `${num(S.custom.w, 1)} × ${num(S.custom.h, 1)} мм` : 'Хоёр талын хэмжээг нь бичнэ' };
  $('#refOpts').replaceChildren(...KIND.map(([k, a]) => { const e = el('button'), t = el('span', a); e.type = 'button'; e.className = 'opt'; e.setAttribute('aria-pressed', k === cur); t.append(el('small', D[k])); e.append(t); e.onclick = () => k === 'custom' ? customForm() : pickRef(k); return e; }));
}
// Төрлөө сонгомогц эхлээд зургаас тэр төрлийг хайна, олдохгүй бол гараар заалгана
async function pickRef(k) { $('#dRef').close(); if (k !== 'custom') { const c = S.img; busy('Хайж байна…'); const r = await look(k); if (S.img !== c) return; busy(); if (r.ref) { S.mode = 'measure'; setRef(r.ref, true); paint(); return save(); } } const had = S.ref && S.ref.kind !== 'markers'; startFix(k); if (k === 'custom') return had ? endFix() : undefined; toast(`${k === 'card' ? 'Карт' : 'Цаас'} өөрөө олдсонгүй. Дөрвөн буланг нь гараар заана уу.`); }
function customForm() { const f = document.createElement('form'); f.className = 'cust'; f.innerHTML = '<div class="row"><label class="fld">Богино тал, мм<input inputmode="decimal" name="w" autocomplete="off"></label><label class="fld">Урт тал, мм<input inputmode="decimal" name="h" autocomplete="off"></label></div><button class="big y">Хэрэглэх</button>'; f.onsubmit = e => { e.preventDefault(); const v = q => parseFloat(f.elements[q].value.replace(',', '.')), a = v('w'), b = v('h'); if (!(a > 5 && b > 5)) return toast('Хоёр хэмжээгээ мм-ээр бичнэ үү.'); S.custom = { w: Math.min(a, b), h: Math.max(a, b) }; if (S.mode === 'fix') { $('#dRef').close(); S.fixKind = 'custom'; ui(); } else pickRef('custom'); }; $('#refOpts').replaceChildren(f); f.elements.w.focus(); }
$('#bRef').onclick = () => { if (S.mode === 'fix') return endFix(); if (!S.gray) return; refOptions(); $('#dRef').showModal(); }; $('#refFix').onclick = () => { $('#dRef').close(); startFix(); };
$('#refAuto').onclick = async () => { $('#dRef').close(); busy('Цаасыг хайж байна…'); const c = S.img, r = await look(); if (S.img !== c) return; busy(); if (r.ref) { S.mode = 'measure'; setRef(r.ref, true); } else { startFix(); toast('Цаас олдсонгүй. Дөрвөн буланг нь гараар заана уу.'); } paint(); save(); };
$$('#kinds button').forEach(b => { b.onclick = () => { if (b.dataset.k === 'custom') { customForm(); return $('#dRef').showModal(); } S.fixKind = b.dataset.k; S.force = 0; ui(); }; });
// Зузаан: өмнөх хэмжээнүүд өөр зузаантай байвал аль алийг нь өөрчлөхийг асууна. Цонхны гадуур дарсан ч бичсэн тоо алга болохгүй
const readH = () => { const v = parseFloat($('#iH').value.replace(',', '.')); return v >= 0 && v < 5000 ? v : null; }, mixed = () => S.items.some(it => it.h);
$('#bH').onclick = () => { $('#iH').value = num(S.h, S.h % 1 ? 1 : 0); const m = mixed(); $('#hNext').hidden = !m; lensRow(); $('#hOk').textContent = m ? 'Бүх хэмжээнд' : 'Болсон'; $('#dH').showModal(); $('#iH').select(); };
// EXIF-гүй, эгц дээрээс авсан зураг: 1× үү, 2× уу гэдэг нь зөвхөн зузаан сэлбэгт нөлөөлнө
const lensRow = () => { $('#lens').hidden = !S.amb && !S.lens; const L = Math.max(S.img.width, S.img.height), now = S.lens || (S.K && S.K.f / L); let best = null; for (const b of $$('#lens button')) { const d = Math.abs(Math.log(b.dataset.l / now)); b.setAttribute('aria-pressed', false); if (!best || d < best[0]) best = [d, b]; } best[1].setAttribute('aria-pressed', true); };
$$('#lens button').forEach(b => { b.onclick = () => { S.lens = +b.dataset.l; S.fl = [[S.lens * Math.max(S.img.width, S.img.height), .03, 0]]; setRef(S.ref, S.ref.auto); lensRow(); paint(); save(); }; });
const useH = all => { const v = readH(); if (v == null) { toast('Зузааныг мм-ээр бичнэ үү. Жишээ нь: 12'); return false; } if (v !== S.h || all) { const keep = mixed() && !all; setH(v, !keep); if (keep) toast(`Дараагийн хэмжээнүүдийг ${num(v, v % 1 ? 1 : 0)} мм зузаанаар тооцно. Өмнөх хэмжээнүүд хэвээр үлдэнэ.`); } S.asked = 1; return true; };
$('#dH form').onsubmit = e => { if (!useH(e.submitter?.id !== 'hNext')) e.preventDefault(); }; $('#dH').addEventListener('click', e => { if (e.target === $('#dH') && readH() != null && readH() !== S.h) useH(false); });
$('#hPick').onclick = () => { $('#dH').close(); S.mode = 'height'; S.draft = []; ui(); paint(); };
$$('.tool[data-t]').forEach(b => { b.onclick = () => { S.tool = b.dataset.t; S.mode = 'measure'; S.draft = []; S.c3 = 0; ui(); paint(); }; }); $('#bUndo').onclick = undo; $('#bList').onclick = () => { ui(); $('#dList').showModal(); };
$$('[data-x]').forEach(b => { b.onclick = () => b.closest('dialog').close(); }); $$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
$('#bBack').onclick = () => history.back(); addEventListener('popstate', () => { $$('dialog[open]').forEach(d => d.close()); home(); });

// ── хуваалцах ──
async function send(blob, name) { const f = new File([blob], name, { type: blob.type }); if (navigator.canShare?.({ files: [f] })) try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }
// Хуваалцах зураг: хэмжсэн хэсэг рүүгээ тайрч, доор нь хэмжээнүүдийг бичнэ
// Хуваалцах зураг: хэмжсэн зүйл рүүгээ ойртоно. bare: жагсаалтын жижиг зурагт доод бичвэргүй
function render(bare) {
  const W = S.img.width, H = S.img.height, Q = S.items.flatMap(it => it.edge || it.part?.px || it.pts), X = Q.map(p => p[0]), Y = Q.map(p => p[1]), m = Math.max(Math.max(...X) - Math.min(...X), Math.max(...Y) - Math.min(...Y), 200) * (S.wall ? .16 : .36);
  const x0 = Math.max(0, Math.min(...X) - m), y0 = Math.max(0, Math.min(...Y) - m), w = Math.min(W, Math.max(...X) + m) - x0, h = Math.min(H, Math.max(...Y) + m) - y0, k = Math.max(1, Math.min(2.5, 1600 / Math.max(w, h))), z = Math.max(w, h) * k / 900, L = bare ? [] : lines().join('\n').split('\n'), row = 27 * z, c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k + (bare ? 0 : row * (L.length + .7)));
  const g = c.getContext('2d'); g.fillStyle = INK; g.fillRect(0, 0, c.width, c.height); g.save(); g.beginPath(); g.rect(0, 0, c.width, h * k); g.clip(); g.imageSmoothingQuality = 'high'; g.drawImage(S.img, x0, y0, w, h, 0, 0, w * k, h * k); const box = { w: c.width, h: h * k, used: [], later: [], err: false }; for (const it of S.items) drawItem(g, it, S, p => [(p[0] + .5 - x0) * k, (p[1] + .5 - y0) * k], z, false, box); labels(g, box, z); g.restore();
  g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = `600 ${15 * z}px -apple-system, "Segoe UI", system-ui, sans-serif`; L.forEach((t, i) => g.fillText(t, 16 * z, h * k + row * (i + .85))); return c;
}
const lines = () => S.items.map((it, i) => `${it.name || `${NAME[it.type]} ${i + 1}`}: ${value(it)}${errText(it) ? ` (${errText(it)})` : ''}${sub(it).map(([a, t]) => `\n   ${a}: ${t}`).join('')}`);
$('#sImg').onclick = () => { const c = render(); c.toBlob(b => { free(c); send(b, 'hemjee.jpg'); }, 'image/jpeg', .9); };
$('#sTxt').onclick = async () => { try { await navigator.clipboard.writeText(lines().join('\n')); toast('Хуулагдлаа.'); } catch { toast('Хуулж чадсангүй. Хөтчийн зөвшөөрлөө шалгана уу.'); } };
$('#sDxf').onclick = async () => {
  const pt = S.items.filter(it => it.part); if (pt.length) { const { partToDXF } = await import('./auto.js'); return send(new Blob([partToDXF(pt[pt.length - 1].part)], { type: 'application/dxf' }), 'selbeg.dxf'); }        // сэлбэг байвал зөвхөн хүрээ, нүх нь: лазер хайчинд шууд өгнө
  const o = []; for (const it of S.items) { const m = it.mm, T = p => o.push({ type: 'text', p, text: value(it), size: Math.max(2.5, (it.type === 'angle' || it.type === 'area' ? C.dist(m[0], m[1]) : it.v) * .03) }); if (it.type === 'dist') { o.push({ type: 'line', a: m[0], b: m[1] }); T([(m[0][0] + m[1][0]) / 2, (m[0][1] + m[1][1]) / 2]); } if (it.type === 'circle') { o.push({ type: 'circle', c: it.c, r: it.r }); T(it.c); } if (it.type === 'rect' || it.type === 'area') { o.push({ type: 'poly', pts: m, closed: true }); T(m[0]); } if (it.type === 'angle') { o.push({ type: 'poly', pts: m, closed: false }); T(m[1]); } }
  send(new Blob([C.toDXF(o)], { type: 'application/dxf' }), 'hemjee.dxf');
};

// ── хэмжсэн зүйлс ── зураг, хэмжээ бүр зөвхөн энэ утсанд хадгалагдана. Апп хаагдсан ч сэргэнэ
const store = (mode, run) => new Promise((ok, no) => { const o = indexedDB.open('metr', 1); o.onupgradeneeded = () => o.result.createObjectStore('s'); o.onerror = () => no(o.error); o.onsuccess = () => { const d = o.result, t = d.transaction('s', mode), q = run(t.objectStore('s')); t.oncomplete = () => { d.close(); ok(q?.result); }; t.onerror = t.onabort = () => { d.close(); no(t.error); }; }; });
const read = k => store('readonly', q => q.get(k)), book = async () => (await read('list').catch(() => null)) || [], KEEP = ['K', 'fl', 'fs', 'crop', 'lens', 'amb', 'ref', 'far', 'h', 'asked', 'tool', 'seq', 'custom'], MOST = 40;
function thumb() { const c = S.items.length ? render(true) : S.img, t = document.createElement('canvas'), n = 176, k = Math.max(n / c.width, n / c.height); t.width = t.height = n; const g = t.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, (n - c.width * k) / 2, (n - c.height * k) / 2, c.width * k, c.height * k); const u = t.toDataURL('image/jpeg', .74); if (c !== S.img) free(c); free(t); return u; }
const card = () => { const a = S.items[0], n = a?.part?.holes.length; return { id: S.id, n: S.items.length, title: a ? a.name || value(a) : 'Хэмжээ алга', sub: [a?.name && value(a), n && `${n} нүх`, S.items.length > 1 && `${S.items.length} хэмжээ`].filter(Boolean).join(', '), thumb: thumb() }; };
// Зургийг цэвэр өгөгдлөөр (ArrayBuffer) хадгална: Safari-н хувийн горим Blob хадгалдаггүй. Хэмжээгүй хуучин зураг, 40-өөс илүү нь хасагдана
let saveT, saved = 0; const save = () => { clearTimeout(saveT); saveT = setTimeout(keep1, 900); };
async function keep1() {
  clearTimeout(saveT); const id = S.id, img = S.img; if (!img || !S.ref || S.mode === 'fix' || !$('#busy').hidden) return;
  try {
    const st = Object.fromEntries(KEEP.map(k => [k, S[k]])); st.items = S.items.map(({ type, name, pts, ok, h, edge, part, dims }) => ({ type, name, pts, ok, h, edge, part, dims })); const c = card(), b = saved === id ? null : await new Promise(r => img.toBlob(r, 'image/jpeg', .9)).then(x => x.arrayBuffer()); if (S.id !== id) return;
    const L = await book(), i = L.findIndex(q => q.id === id); if (i < 0) L.unshift(c); else L[i] = c; const dead = L.filter((q, k) => q.id !== id && (!q.n || k >= MOST)), live = L.filter(q => !dead.includes(q)); await store('readwrite', q => { if (b) q.put(b, id + 'i'); q.put(st, id + 's'); q.put(live, 'list'); for (const d of dead) { q.delete(d.id + 'i'); q.delete(d.id + 's'); } }); if (!saved) navigator.storage?.persist?.().catch(() => {}); saved = id; if (!$('#home').hidden) shelf();
  } catch (e) { console.warn(e); }
}
async function restore(id) {
  if (S.id === id && S.img) return true; await keep1();
  try { const b = await read(id + 'i'), st = await read(id + 's'); if (!b || !st) return false; const c = await loadPhoto(new Blob([b], { type: 'image/jpeg' })); free(S.img); Object.assign(S, st, { id, no: ++S.no, img: c, gray: null, items: [], draft: [], mode: 'measure', c3: 0, aim: null, fresh: 1 }); saved = id; pyramid((await look(null, 'gray')).gray);
    const mm = S.ref.points.map(p => p.mm), px = S.ref.points.map(p => p.px), p = C.solvePose(mm, px, S.K), [x, , z] = span(px); S.base = S.crop || p.rms > Math.max(2.5, (z - x) * .003) ? C.loose(p, mm, px) : p; S.pose = S.base; S.items = st.items.map(it => ({ ...it, id: S.seq++, told: 1, pose: it.part ? S.base : undefined, at: it.h })); replane(); return true; } catch (e) { console.warn(e); return false; }
}
async function reopen(id) { busy('Нээж байна…'); const ok = await restore(id); busy(); if (!ok) return toast('Энэ зургийг нээж чадсангүй.'); history.pushState({ s: 'work' }, ''); show('work'); ui(); if (S.fresh) { S.fresh = 0; fit(); const a = S.items[0]; if (a?.part) fly(a.part.px); else if (S.pose) focus(); } paint(); }
let all = false; async function shelf() {
  const L = await book(); $('#hist').hidden = !L.length; $('#hAll').hidden = all || L.length <= 4; $('#hAll').textContent = `Бүгдийг харах (${L.length})`;
  $('#hUl').replaceChildren(...L.slice(0, all ? MOST : 4).map(e => { const li = el('li'), b = el('button'), i = el('img'), t = el('span'), x = el('button'), d = new Date(e.id); b.type = x.type = 'button'; b.className = 'rec'; i.src = e.thumb; i.alt = ''; i.width = i.height = 64; t.append(el('b', e.title), el('small', [`${d.getMonth() + 1}-р сарын ${d.getDate()}`, e.sub].filter(Boolean).join(', '))); b.append(i, t); b.onclick = () => reopen(e.id);
    x.className = 'del'; x.setAttribute('aria-label', `Устгах: ${e.title}`); x.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>'; x.onclick = async () => { if (!x.sure) { x.sure = 1; x.textContent = 'Дахин дарж устгана'; setTimeout(() => { if (x.isConnected) shelf(); }, 3500); return; } await store('readwrite', q => { q.put(L.filter(k => k.id !== e.id), 'list'); q.delete(e.id + 'i'); q.delete(e.id + 's'); }).catch(() => {}); if (S.id === e.id) { free(S.img); S.img = null; S.id = 0; } shelf(); }; li.append(b, x); return li; }));
}
$('#hAll').onclick = () => { all = true; shelf(); };
async function home() { show('home'); await keep1(); shelf(); }
store('readwrite', q => { q.delete('img'); q.delete('state'); }).catch(() => {}); shelf().catch(() => {});                 // эхний хувилбарын үлдэгдэл
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#work').hidden) { resize(); paint(); } });

// 1:1 хэвлэх загвар: хэвлээд жийргэвч хайчлах, нүх тэмдэглэх
$('#sPdf').onclick = async () => { const L = S.items.filter(it => it.part), { templatePDF } = await import('./pdf.js'); send(new Blob([templatePDF(L[L.length - 1].part)], { type: 'application/pdf' }), 'zagvar-1-1.pdf'); };

// ── файл ──
async function take(file, h) { if (!file) return; if (file.type.startsWith('video/') || /\.(mov|mp4|m4v)$/i.test(file.name)) return video(file); try { const [c, f] = await Promise.all([loadPhoto(file), lens(file)]); await open(c, f, false); if (h && S.pose) { setH(h); toast(`Жишээ сэлбэгийн зузааныг ${h} мм гэж оруулсан.`); } } catch (e) { console.warn(e); toast('Энэ зургийг нээж чадсангүй. Өөр зураг сонгоно уу.'); } }
for (const [b, f] of [['#bCam', '#fCam'], ['#bPick', '#fPick']]) { $(b).onclick = () => $(f).click(); $(f).onchange = e => { const x = e.target.files[0]; e.target.value = ''; take(x); }; }
$('#bTry').onclick = async () => { try { const r = await fetch('img/jishee.jpg'); if (!r.ok) throw 0; take(new File([await r.blob()], 'jishee.jpg', { type: 'image/jpeg' }), 18); } catch { toast('Жишээ зургийг татаж чадсангүй. Интернэтээ шалгана уу.'); } };

// ── бичлэгээс кадр ──
const v = $('#v'); let vurl;
const seek = t => new Promise(r => { let done = 0; const go = () => { if (done) return; done = 1; v.removeEventListener('seeked', go); setTimeout(r, 40); }; v.addEventListener('seeked', go); v.currentTime = clamp(t, 0, Math.max(0, v.duration - .04)); setTimeout(go, 2500); });
function video(file) {
  if (vurl) URL.revokeObjectURL(vurl); vurl = URL.createObjectURL(file); if (history.state?.s !== 'vid') history.pushState({ s: 'vid' }, ''); show('vid'); $('#vR').value = 0; v.onerror = () => { toast('Энэ бичлэгийг нээж чадсангүй.'); history.back(); };
  v.onloadeddata = async () => { v.onloadeddata = null; try { await v.play(); v.pause(); } catch { /* iPhone заримдаа зөвшөөрдөггүй */ } await seek(v.duration * .1); $('#vR').value = 100; }; v.src = vurl; v.load();
}
$('#vR').oninput = () => { if (v.duration) v.currentTime = v.duration * $('#vR').value / 1000; }; $('#vBack').onclick = () => history.back();
$('#vUse').onclick = () => { if (!v.videoWidth) return toast('Бичлэг нээгдэж байна. Түр хүлээнэ үү.'); const c = toCanvas(v, v.videoWidth, v.videoHeight); history.replaceState({ s: 'work' }, ''); open(c, {}, true); };
$('#vAuto').onclick = async e => {                                                // бичлэгийг жигд түүж, цаас танигдсан хамгийн хурц кадрыг авна
  if (!v.duration) return; const b = e.currentTarget, t0 = b.textContent, N = clamp(Math.round(v.duration * 3), 8, 28), L = [], k = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas'); c.width = v.videoWidth * k; c.height = v.videoHeight * k; const g = c.getContext('2d', { willReadFrequently: true }); b.disabled = true;
  try { for (let i = 0; i < N; i++) { b.textContent = `Хайж байна ${Math.round(i / N * 100)}%`; const t = v.duration * (i + .5) / N; await seek(t); g.drawImage(v, 0, 0, c.width, c.height); const im = g.getImageData(0, 0, c.width, c.height), gr = toGray(im), ref = findPage(im, { gray: gr }) || findSheet(im, { kind: 'a4', gray: gr }); L.push({ t, ref: !!ref, s: sharpness(gr) * (ref ? 1 : .02) }); }
    L.sort((a, b) => b.s - a.s); await seek(L[0].t); $('#vR').value = L[0].t / v.duration * 1000; if (!L[0].ref) toast('Цаас танигдсан кадр олдсонгүй. Гараар сонгоно уу.');
  } finally { free(c); b.disabled = false; b.textContent = t0; }
};

if (!worker) ask({ op: 'ready' });
if (location.protocol === 'https:' && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (new URLSearchParams(location.search).has('test')) window.__metr = { S, C, place, toScr, toImg, render, open, calc, setH, ui, paint, lines, setRef, replane, restore };
ui();
