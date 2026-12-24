import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let j = 0; j < 8; j++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function insideRoundedRect(x, y, rx, ry, rw, rh, radius) {
  if (x < rx || x >= rx + rw || y < ry || y >= ry + rh) return false;
  const cx = Math.max(rx + radius, Math.min(x, rx + rw - radius - 1));
  const cy = Math.max(ry + radius, Math.min(y, ry + rh - radius - 1));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

function generateIcon(size, outPath) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const teal = [15, 118, 110, 255]; // #0f766e
  const white = [255, 255, 255, 255];
  const mint = [153, 246, 228, 255]; // #99f6e4

  const padX = Math.round(size * 0.23);
  const padY = Math.round(size * 0.17);
  const cardW = size - padX * 2;
  const cardH = size - padY * 2;
  const cardR = Math.round(size * 0.08);

  const crossW = Math.round(size * 0.095);
  const crossArm = Math.round(size * 0.28);
  const crossCx = Math.round(size * 0.5);
  const crossCy = Math.round(size * 0.45);

  const barX = Math.round(size * 0.34);
  const barY = Math.round(size * 0.69);
  const barW = Math.round(size * 0.32);
  const barH = Math.round(size * 0.05);

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter: None
    for (let x = 0; x < size; x++) {
      let color = teal;
      if (insideRoundedRect(x, y, padX, padY, cardW, cardH, cardR)) {
        color = white;
        const inV =
          x >= crossCx - Math.floor(crossW / 2) &&
          x < crossCx + Math.ceil(crossW / 2) &&
          y >= crossCy - Math.floor(crossArm / 2) &&
          y < crossCy + Math.ceil(crossArm / 2);
        const inH =
          y >= crossCy - Math.floor(crossW / 2) &&
          y < crossCy + Math.ceil(crossW / 2) &&
          x >= crossCx - Math.floor(crossArm / 2) &&
          x < crossCx + Math.ceil(crossArm / 2);
        if (inV || inH) {
          color = teal;
        } else if (x >= barX && x < barX + barW && y >= barY && y < barY + barH) {
          color = mint;
        }
      }
      const idx = rowStart + 1 + x * 4;
      raw[idx] = color[0];
      raw[idx + 1] = color[1];
      raw[idx + 2] = color[2];
      raw[idx + 3] = color[3];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, png);
}

generateIcon(192, 'public/pwa-192x192.png');
generateIcon(512, 'public/pwa-512x512.png');
console.log('Generated public/pwa-192x192.png and public/pwa-512x512.png');
