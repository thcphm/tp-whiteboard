import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const outDir = path.resolve(process.cwd(), 'public', 'icons');
fs.mkdirSync(outDir, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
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
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, combined, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blendPixel(buf, width, height, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= width || y >= height || a <= 0) return;
  const idx = (y * width + x) * 4;
  const alpha = a / 255;
  const inv = 1 - alpha;
  buf[idx] = Math.round(r * alpha + buf[idx] * inv);
  buf[idx + 1] = Math.round(g * alpha + buf[idx + 1] * inv);
  buf[idx + 2] = Math.round(b * alpha + buf[idx + 2] * inv);
  buf[idx + 3] = Math.min(255, Math.round(a + buf[idx + 3] * inv));
}

function fillRoundedRect(buf, width, height, rx, ry, rw, rh, radius, r, g, b, a = 255) {
  const x0 = Math.floor(rx);
  const y0 = Math.floor(ry);
  const x1 = Math.ceil(rx + rw);
  const y1 = Math.ceil(ry + rh);

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const cx = Math.max(rx + radius, Math.min(px, rx + rw - radius));
      const cy = Math.max(ry + radius, Math.min(py, ry + rh - radius));
      const dx = px - cx;
      const dy = py - cy;
      const dist = Math.hypot(dx, dy);
      if (dist <= radius + 0.5) {
        const cov = dist <= radius - 0.5 ? 1 : Math.max(0, Math.min(1, radius + 0.5 - dist));
        blendPixel(buf, width, height, x, y, r, g, b, Math.round(a * cov));
      }
    }
  }
}

function drawCircle(buf, width, height, cx, cy, rad, r, g, b, a = 255) {
  const x0 = Math.floor(cx - rad - 1);
  const y0 = Math.floor(cy - rad - 1);
  const x1 = Math.ceil(cx + rad + 1);
  const y1 = Math.ceil(cy + rad + 1);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d <= rad + 0.5) {
        const cov = d <= rad - 0.5 ? 1 : Math.max(0, Math.min(1, rad + 0.5 - d));
        blendPixel(buf, width, height, x, y, r, g, b, Math.round(a * cov));
      }
    }
  }
}

function renderIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const s = size / 512;

  // Aluminum outer whiteboard frame
  fillRoundedRect(buf, size, size, 24 * s, 44 * s, 464 * s, 424 * s, 44 * s, 206, 213, 222, 255);
  // Subtle inner frame edge
  fillRoundedRect(buf, size, size, 32 * s, 52 * s, 448 * s, 408 * s, 36 * s, 236, 239, 243, 255);
  // Porcelain whiteboard surface
  fillRoundedRect(buf, size, size, 48 * s, 68 * s, 416 * s, 376 * s, 24 * s, 247, 248, 250, 255);

  // Subtle column divider lines
  fillRoundedRect(buf, size, size, 212 * s, 96 * s, 4 * s, 280 * s, 2 * s, 214, 220, 229, 255);

  // Blue marker header line + task strips on left
  fillRoundedRect(buf, size, size, 78 * s, 110 * s, 108 * s, 12 * s, 6 * s, 29, 95, 214, 255);
  fillRoundedRect(buf, size, size, 78 * s, 150 * s, 114 * s, 36 * s, 8 * s, 255, 255, 255, 255);
  fillRoundedRect(buf, size, size, 78 * s, 150 * s, 114 * s, 36 * s, 8 * s, 218, 225, 234, 130);
  fillRoundedRect(buf, size, size, 88 * s, 163 * s, 68 * s, 10 * s, 5 * s, 36, 41, 47, 210);

  // Lemon highlight task strip
  fillRoundedRect(buf, size, size, 78 * s, 204 * s, 114 * s, 38 * s, 8 * s, 254, 243, 180, 255);
  fillRoundedRect(buf, size, size, 88 * s, 218 * s, 82 * s, 10 * s, 5 * s, 36, 41, 47, 220);

  // Green marker underline + task in center
  fillRoundedRect(buf, size, size, 238 * s, 110 * s, 104 * s, 12 * s, 6 * s, 30, 126, 85, 255);
  fillRoundedRect(buf, size, size, 238 * s, 150 * s, 110 * s, 38 * s, 8 * s, 255, 255, 255, 255);
  fillRoundedRect(buf, size, size, 238 * s, 150 * s, 110 * s, 38 * s, 8 * s, 218, 225, 234, 130);
  fillRoundedRect(buf, size, size, 250 * s, 164 * s, 74 * s, 10 * s, 5 * s, 36, 41, 47, 210);

  // Warm butter sticky note on right-bottom
  fillRoundedRect(buf, size, size, 294 * s, 232 * s, 142 * s, 140 * s, 8 * s, 218, 198, 130, 120);
  fillRoundedRect(buf, size, size, 290 * s, 226 * s, 142 * s, 140 * s, 8 * s, 255, 243, 176, 255);
  fillRoundedRect(buf, size, size, 290 * s, 226 * s, 142 * s, 24 * s, 4 * s, 247, 228, 132, 255);
  fillRoundedRect(buf, size, size, 310 * s, 274 * s, 94 * s, 10 * s, 5 * s, 52, 58, 66, 200);
  fillRoundedRect(buf, size, size, 310 * s, 300 * s, 72 * s, 10 * s, 5 * s, 52, 58, 66, 170);

  // Red magnet pin on sticky note & blue marker tray ledge at bottom
  drawCircle(buf, size, size, 361 * s, 238 * s, 12 * s, 209, 56, 56, 255);
  fillRoundedRect(buf, size, size, 124 * s, 416 * s, 264 * s, 24 * s, 10 * s, 212, 216, 222, 255);
  fillRoundedRect(buf, size, size, 152 * s, 410 * s, 48 * s, 10 * s, 5 * s, 29, 95, 214, 255);
  fillRoundedRect(buf, size, size, 212 * s, 410 * s, 48 * s, 10 * s, 5 * s, 209, 56, 56, 255);
  fillRoundedRect(buf, size, size, 272 * s, 410 * s, 48 * s, 10 * s, 5 * s, 30, 126, 85, 255);

  return encodePng(size, size, buf);
}

for (const [name, size] of [
  ['tray.png', 32],
  ['icon-192.png', 192],
  ['icon-512.png', 512],
]) {
  fs.writeFileSync(path.join(outDir, name), renderIcon(size));
}
console.log('Generated PNG icons in public/icons');
