// Зургийн файл уншина: EXIF дэх фокус {f35: 35 мм-ийн эквивалент, f: жинхэнэ, мм}, 4032 пикселээс ихгүй хэмжээ
function exif(b) {
  const n = b.byteLength; for (let i = 0; i < n - 20; i++) {
    if (b.getUint32(i) !== 0x45786966 || b.getUint16(i + 4) !== 0) continue; const t = i + 6, le = b.getUint16(t) === 0x4949; if (!le && b.getUint16(t) !== 0x4D4D) continue;
    try { const u16 = o => b.getUint16(t + o, le), u32 = o => b.getUint32(t + o, le), find = (ifd, tag) => { const c = u16(ifd); for (let k = 0; k < c; k++) { const o = ifd + 2 + k * 12; if (u16(o) === tag) return o; } return 0; }, p = find(u32(4), 0x8769); if (!p) return {}; const d = u32(p + 8), q = find(d, 0xA405), r = find(d, 0x920A), v = r && u32(r + 8); return { f35: q ? u16(q + 8) : 0, f: v ? u32(v) / u32(v + 4) : 0 }; } catch { return {}; }
  } return null;
}
export async function lens(file) { try { const M = 1 << 20, at = async (a, z) => exif(new DataView(await file.slice(a, z).arrayBuffer())); return await at(0, M) || file.size > M && await at(M - 64, Math.min(file.size, 24 * M)) || {}; } catch { return {}; } }
export const MAX = 4032;
export function toCanvas(src, w, h) { const k = Math.min(1, MAX / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const g = c.getContext('2d', { willReadFrequently: false }); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, c.width, c.height); return c; }
export async function loadPhoto(file) { const url = URL.createObjectURL(file), im = new Image(); im.src = url; try { await im.decode(); } catch { await new Promise((r, j) => { im.onload = r; im.onerror = () => j(new Error('open')); }); } const c = toCanvas(im, im.naturalWidth, im.naturalHeight); URL.revokeObjectURL(url); return c; }
