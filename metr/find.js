// Масштабын зүйлийг хайх дараалал: хэвлэсэн хуудас, A4, банкны карт. Карт ташуу A4 шиг харагддаг тул хэлбэрийг нь хоёуланд нь тааруулж, сайн таарсныг нь авна
import { toGray, findPage, findSheet } from './detect.js';
import { SHEETS, sheetCorners, solvePose, pickFocal } from './core.js';
const extent = P => Math.max(...[0, 1].map(k => Math.max(...P.map(p => p[k])) - Math.min(...P.map(p => p[k]))));
// Дөрвөн цэг тухайн цаасны хэлбэртэй хэр таарч байна вэ (j бага нь сайн). fl: боломжит линзүүд. Хэвтээ, босоо байрлалын сайныг нь буцаана
export function fitKind(px, sheet, fl, w, h, noise = Math.max(.6, extent(px) * .001)) {
  let best = null; for (const s of [0, 1]) { const quad = [0, 1, 2, 3].map(i => px[(i + s) % 4]), r = pickFocal(f => solvePose(sheetCorners(sheet), quad, { f, cx: w / 2 - .5, cy: h / 2 - .5 }), fl, 4, noise); if (r && (!best || r.j < best.j)) best = { ...r, quad }; } return best;
}
// kind заавал бол зөвхөн тэр төрлийг хайна
export function findAny(img, f, gray = toGray(img), kind, fl = [[f, .05, 0]]) {
  const w = img.width, h = img.height, find = k => findSheet(img, { kind: k, gray, f }), any = [...fl, [.9 * Math.max(w, h), .45, 10]], J = (r, k) => r ? fitKind(r.points.map(p => p.px), SHEETS[k], any, w, h)?.j ?? 1e9 : 1e9, crop = fl[0][1] > .3; let r = kind ? find(kind) : findPage(img, { gray, f });
  if (r && kind && !crop && J(r, kind === 'a4' ? 'card' : 'a4') + 6 < J(r, kind)) r = null;                       // нөгөө төрөлд илүү таарвал буруу зүйл байна
  if (!r && !kind) {
    r = find('a4'); if (crop) r ||= find('card'); else { const a = J(r, 'a4'); if (a > 12) { const c = find('card'), same = J(r, 'card'); if (c && Math.min(J(c, 'card'), same) + 6 < a) r = c; } }
  }
  return { gray, ref: r && { kind: r.kind, sheet: { w: r.sheet.w, h: r.sheet.h }, points: r.points, support: r.support, ids: r.ids, confidence: r.confidence } };
}
