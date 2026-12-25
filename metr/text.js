// Хэмжээг хүнд ойлгомжтой бичнэ. Алдаа нь их бол оронг нь цөөлнө (4,20 м ±2 см гэх мэт)
export const num = (v, d = 0) => v.toFixed(d).replace('.', ',');
export const fmtLen = (v, e = .5) => v < 1000 ? `${num(v, e < 2.5 ? 1 : 0)} мм` : `${num(v / 1000, e < 2.5 ? 3 : 2)} м`;
// Хоёр талыг нэг нэгжээр: аль нэг нь 1 м-ээс бага бол хоёулаа мм
export const pair = it => { const m = Math.min(it.w, it.hh) >= 1000, f = (v, e) => m ? fmtLen(v, e) : `${num(v, e < 2.5 ? 1 : 0)} мм`; return [f(it.w, it.e ?? .5), f(it.hh, it.e2 ?? .5)]; };
export const fmtErr = e => e == null || !isFinite(e) ? '' : e < 10 ? `±${num(Math.max(.1, e), 1)} мм` : `±${num(e / 10, e < 100 ? 1 : 0)} см`;
export const fmtArea = v => v < 1e4 ? `${num(v)} мм²` : v < 1e6 ? `${num(v / 100, 1)} см²` : `${num(v / 1e6, 2)} м²`;
export const value = it => it.type === 'angle' ? `${num(it.v, 1)}°` : it.type === 'area' ? fmtArea(it.v) : it.type === 'circle' ? `Ø ${fmtLen(it.v, it.e ?? .5)}` : it.round ? `Ø ${fmtLen(it.round, it.e ?? .5)}` : it.type === 'rect' || it.type === 'part' ? pair(it).join(' × ').replace(/ (мм|м) ×/, (t, u) => pair(it)[1].endsWith(' ' + u) ? ' ×' : t) : fmtLen(it.v, it.e ?? .5);
export const errText = it => it.e == null || !isFinite(it.e) ? '' : it.type === 'angle' ? `±${num(it.e, 1)}°` : it.type === 'area' ? `±${fmtArea(it.e)}` : fmtErr(it.type === 'rect' || it.type === 'part' ? Math.max(it.e, it.e2 || 0) : it.e);
// Автомат хэмжээсийн нэг мөр: 4 × Ø 12,0 мм
export const dimText = d => d.type === 'angle' ? `${num(d.value, 1)}°` : `${d.type === 'circle' && d.n > 1 && d.label === 'Нүх' ? `${d.n} × ` : ''}${d.type === 'circle' ? 'Ø ' : d.type === 'radius' ? 'R ' : ''}${fmtLen(d.value)}`;
