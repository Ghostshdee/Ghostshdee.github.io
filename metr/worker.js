// Зураг танихыг тусад нь ажиллуулна (дэлгэц гацахгүй). Сүүлийн зургийг санаж, «Бүтнээр» хэрэгсэлд дахин ашиглана
import { toGray } from './detect.js';
import { findAny } from './find.js';
let im = null, gray = null;
onmessage = async ({ data: m }) => {
  try {
    if (m.op === 'ready') return void import('./auto.js').catch(() => {});                 // эхлэхэд урьдчилан ачаална
    if (m.op === 'part') { if (!im || im.no !== m.no) throw new Error('image'); const A = await import('./auto.js'), part = A.findPart(im, gray, m.pose, m.o); postMessage({ id: m.id, part, dims: part && A.partDims(part) }); return; }
    im = { data: new Uint8ClampedArray(m.data), width: m.width, height: m.height, no: m.no }; gray = toGray(im); postMessage({ id: m.id, ...(m.op === 'gray' ? { gray } : findAny(im, m.f, gray, m.kind, m.fl)) });
  } catch (x) { postMessage({ id: m.id, error: String(x) }); }
};
