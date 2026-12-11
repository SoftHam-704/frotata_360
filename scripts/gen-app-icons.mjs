// Gera os icones do app instalavel (PWA) a partir do icone oficial quadrado (512x512, logotipo/Icone Neon 512_png.png,
// copiado para apps/web/public/frotas360-icon-source.png). So REDUZ (media de area, alfa pre-multiplicado). Sem dependencias.
// icon-512.png e a propria fonte (copiada, sem reamostrar). any: fundo transparente preservado. maskable e apple-touch: fundo cheio #0C1114 e icone a 82% (zona segura de 80% do maskable).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../apps/web/public');
const SRC = path.join(dir, 'frotas360-icon-source.png');
const BG = [0x0c, 0x11, 0x14, 0xff];

function decode(buf) {
  let off = 8, w = 0, h = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off), type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      if (data[8] !== 8 || data[9] !== 6 || data[12] !== 0) throw new Error('so RGBA 8 bits sem entrelacamento');
    } else if (type === 'IDAT') idat.push(data);
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = 4, stride = w * bpp, px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= bpp ? px[y * stride + x - bpp] : 0;
      const b = y > 0 ? px[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? px[(y - 1) * stride + x - bpp] : 0;
      let r;
      if (f === 0) r = v;
      else if (f === 1) r = v + a;
      else if (f === 2) r = v + b;
      else if (f === 3) r = v + ((a + b) >> 1);
      else {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      }
      px[y * stride + x] = r & 255;
    }
  }
  return { w, h, px };
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(b) {
  let c = 0xffffffff;
  for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const t = Buffer.from(type, 'ascii'), len = Buffer.alloc(4), crc = Buffer.alloc(4);
  len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
function encode(w, h, px) {
  const stride = w * 4, raw = Buffer.alloc(h * (stride + 1));
  for (let y = 0; y < h; y++) px.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}


function render(src, size, scale, bg) {
  const out = Buffer.alloc(size * size * 4);
  if (bg) for (let i = 0; i < size * size; i++) out.set(bg, i * 4);
  const inner = Math.round(size * scale), margin = Math.round((size - inner) / 2), ratio = src.w / inner;
  if (ratio < 1) throw new Error('upscale recusado');
  for (let y = 0; y < inner; y++) for (let x = 0; x < inner; x++) {
    const x0 = Math.floor(x * ratio), x1 = Math.max(x0 + 1, Math.floor((x + 1) * ratio));
    const y0 = Math.floor(y * ratio), y1 = Math.max(y0 + 1, Math.floor((y + 1) * ratio));
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
      const o = (yy * src.w + xx) * 4, al = src.px[o + 3];
      r += src.px[o] * al; g += src.px[o + 1] * al; b += src.px[o + 2] * al; a += al; n++;
    }
    const o = ((y + margin) * size + x + margin) * 4;
    if (!a) continue;
    const al = a / n / 255;
    if (bg) {
      out[o] = Math.round(r / a * al + bg[0] * (1 - al)); out[o + 1] = Math.round(g / a * al + bg[1] * (1 - al));
      out[o + 2] = Math.round(b / a * al + bg[2] * (1 - al)); out[o + 3] = 255;
    } else {
      out[o] = Math.round(r / a); out[o + 1] = Math.round(g / a); out[o + 2] = Math.round(b / a); out[o + 3] = Math.round(al * 255);
    }
  }
  return encode(size, size, out);
}
const src = decode(fs.readFileSync(SRC));
if (src.w !== src.h) throw new Error('fonte precisa ser quadrada');
const jobs = [
  ['icon-192.png', 192, 1, null],
  ['icon-maskable-512.png', 512, 0.82, BG], ['icon-maskable-192.png', 192, 0.82, BG], ['apple-touch-icon.png', 180, 0.86, BG],
];
for (const [name, size, scale, bg] of jobs) { fs.writeFileSync(path.join(dir, name), render(src, size, scale, bg)); console.log('gerado', name, size + 'x' + size); }
