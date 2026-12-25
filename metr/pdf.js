// Сэлбэгийг яг 1:1 хэмжээгээр хэвлэх загвар (PDF). Хэвлээд хайчилж жийргэвч, тэмдэглэгээ хийнэ. DOM байхгүй.
// Том сэлбэг хэд хэдэн A4 хуудсанд хуваагдана (10 мм давхцалтай). Хуудас бүрийн доор 100 мм-ийн шалгах шугам бий.
import { pathOf } from './auto.js';
import { dist } from './core.js';
const K = 72 / 25.4, W = 210, H = 297, M = 8, FOOT = 15, UW = W - 2 * M, UH = H - 2 * M - FOOT, OV = 10;
const n = v => String(+v.toFixed(3)), comma = v => v.toFixed(1).replace('.', ','), esc = t => [...t].map(c => { const k = c.charCodeAt(0); return k > 126 || c === '(' || c === ')' || c === '\\' ? '\\' + k.toString(8).padStart(3, '0') : c; }).join('');

// Сэлбэгийн цэг (мм) → урт тал нь хэвтээ, зүүн дээд буланд (0,0). Толин тусгал үүсгэхгүй
function frame(part) {
  const p = part.size.pts, L = dist(p[0], p[1]), B = dist(p[1], p[2]), u = [(p[1][0] - p[0][0]) / L, (p[1][1] - p[0][1]) / L], v = [-u[1], u[0]], s = (p[2][0] - p[1][0]) * v[0] + (p[2][1] - p[1][1]) * v[1], o = s < 0 ? p[3] : p[0]; let w = L, h = B, T = q => [(q[0] - o[0]) * u[0] + (q[1] - o[1]) * u[1], (q[0] - o[0]) * v[0] + (q[1] - o[1]) * v[1]];
  const pages = (a, b) => (a <= UW ? 1 : Math.ceil((a - OV) / (UW - OV))) * (b <= UH ? 1 : Math.ceil((b - OV) / (UH - OV)));
  if (pages(h, w) < pages(w, h)) { const t = T; T = q => { const [x, y] = t(q); return [B - y, x]; }; w = B; h = L; } return { T, w, h };                    // босоогоор нь тавибал цөөн хуудас
}
const slotPath = z => { const L = dist(z.a, z.b) || 1, k = [-(z.b[1] - z.a[1]) / L * z.r, (z.b[0] - z.a[0]) / L * z.r], g = (p, s) => [p[0] + k[0] * s, p[1] + k[1] * s]; return pathOf([{ type: 'line', a: g(z.a, -1), b: g(z.b, -1) }, { type: 'arc', a: g(z.b, -1), b: g(z.b, 1), c: z.b, r: z.r, ccw: false }, { type: 'line', a: g(z.b, 1), b: g(z.a, 1) }, { type: 'arc', a: g(z.a, 1), b: g(z.a, -1), c: z.a, r: z.r, ccw: false }], .4, 1e9); };
const ring = (c, r) => Array.from({ length: Math.max(24, Math.ceil(r * 14)) }, (_, i, m = Math.max(24, Math.ceil(r * 14))) => [c[0] + r * Math.cos(i * 2 * Math.PI / m), c[1] + r * Math.sin(i * 2 * Math.PI / m)]);

export function templatePDF(part) {
  const { T, w, h } = frame(part), nx = w <= UW ? 1 : Math.ceil((w - OV) / (UW - OV)), ny = h <= UH ? 1 : Math.ceil((h - OV) / (UH - OV)), pages = [];
  for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
    const ox = nx === 1 ? M + (UW - w) / 2 : M - ix * (UW - OV), oy = ny === 1 ? M + (UH - h) / 2 : M - iy * (UH - OV), at = q => { const [x, y] = T(q); return [x + ox, y + oy]; }, P = ([x, y]) => `${n(x * K)} ${n((H - y) * K)}`, o = [];
    const line = (A, close, mm, dash) => o.push(`${n(mm * K)} w [${dash ? dash.map(d => n(d * K)).join(' ') : ''}] 0 d ${A.map((q, i) => P(q) + (i ? ' l' : ' m')).join(' ')} ${close ? 'h S' : 'S'}`), text = (t, x, y, pt) => o.push(`BT /F ${pt} Tf ${P([x, y])} Td (${esc(t)}) Tj ET`);
    o.push('0 G 0 g 1 J 1 j q', `${n(M * K)} ${n((H - M - UH) * K)} ${n(UW * K)} ${n(UH * K)} re W n`); line(pathOf(part.outline, .4, 1e9).map(at), true, .3);
    if (part.pcd) line(ring(part.pcd.c, part.pcd.r).map(at), true, .12, [4, 1.2, .6, 1.2]);
    for (const z of part.holes) {
      line((z.type === 'circle' ? ring(z.c, z.r) : z.type === 'slot' ? slotPath(z) : z.pts).map(at), true, .3); if (z.type === 'poly') continue;
      for (const c of z.type === 'slot' ? [z.a, z.b] : [z.c]) { const [x, y] = at(c), k = z.r + 2; line([[x - k, y], [x + k, y]], false, .12); line([[x, y - k], [x, y + k]], false, .12); }                                      // төвийн тэмдэг: өрмийн цэг
      const [x, y] = at(z.type === 'slot' ? z.b : z.c); text(z.type === 'slot' ? `${comma(z.length)} × ${comma(z.width)}` : `Ø ${comma(z.r * 2)}`, x + z.r * .75 + 1.2, y - z.r * .75 - 1.2, 7);
    }
    o.push('Q'); const y = H - M - 5, X = M + 2; line([[X, y], [X + 100, y]], false, .25); for (let i = 0; i <= 10; i++) line([[X + i * 10, y], [X + i * 10, y - (i % 5 ? 2 : 4)]], false, .25); text('100 mm', X + 103, y, 9); text(`1:1   ${part.outline.every(s => s.type === 'arc') && Math.abs(w - h) < w * .008 ? `Ø ${comma((w + h) / 2)}` : `${comma(Math.max(w, h))} × ${comma(Math.min(w, h))}`} mm${nx * ny > 1 ? `   ${iy * nx + ix + 1} / ${nx * ny}` : ''}`, X, y + 5, 9);
    if (nx * ny > 1) { const d = [2, 2]; if (ix) line([[M + OV, M], [M + OV, M + UH]], false, .12, d); if (iy) line([[M, M + OV], [M + UW, M + OV]], false, .12, d); line([[M, M], [M + UW, M], [M + UW, M + UH], [M, M + UH]], true, .1); }        // давхцлын зураас: өмнөх хуудасны ирмэгийг энд тааруулж наана
    pages.push(o.join('\n'));
  }
  const obj = ['<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>', `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', ...pages.flatMap((c, i) => [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(W * K)} ${n(H * K)}] /Resources << /Font << /F 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${c.length} >>\nstream\n${c}\nendstream`])];
  let s = '%PDF-1.4\n'; const off = obj.map((b, i) => { const p = s.length; s += `${i + 1} 0 obj\n${b}\nendobj\n`; return p; }), x = s.length; return s + `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${off.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${obj.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
}
