import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

export function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

export function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOffset = y * (stride + 1);
    raw[rowOffset] = 0; // filter type None
    rgba.copy(raw, rowOffset + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

export function hex(c) {
  if (Array.isArray(c)) return c;
  const s = c.replace("#", "");
  const r = parseInt(s.slice(0, 2), 16);
  const g = parseInt(s.slice(2, 4), 16);
  const b = parseInt(s.slice(4, 6), 16);
  const a = s.length >= 8 ? parseInt(s.slice(6, 8), 16) : 255;
  return [r, g, b, a];
}

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function lerpColor(c1, c2, t) {
  const a = hex(c1);
  const b = hex(c2);
  const k = Math.max(0, Math.min(1, t));
  return [
    clampByte(a[0] + (b[0] - a[0]) * k),
    clampByte(a[1] + (b[1] - a[1]) * k),
    clampByte(a[2] + (b[2] - a[2]) * k),
    clampByte(a[3] + (b[3] - a[3]) * k)
  ];
}

function shadeColor(c, factor) {
  const a = hex(c);
  return [
    clampByte(a[0] * factor),
    clampByte(a[1] * factor),
    clampByte(a[2] * factor),
    a[3]
  ];
}

function hash2d(x, y, seed) {
  let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export class Canvas {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.buf = Buffer.alloc(w * h * 4);
  }

  get(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return [0, 0, 0, 0];
    const i = (iy * this.w + ix) * 4;
    return [this.buf[i], this.buf[i + 1], this.buf[i + 2], this.buf[i + 3]];
  }

  set(x, y, color) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return;
    const c = hex(color);
    const a = c[3] / 255;
    if (a <= 0) return;
    const i = (iy * this.w + ix) * 4;
    if (a >= 1 || this.buf[i + 3] === 0) {
      this.buf[i] = c[0];
      this.buf[i + 1] = c[1];
      this.buf[i + 2] = c[2];
      this.buf[i + 3] = c[3];
      return;
    }
    const da = this.buf[i + 3] / 255;
    const oa = a + da * (1 - a);
    this.buf[i] = Math.round((c[0] * a + this.buf[i] * da * (1 - a)) / oa);
    this.buf[i + 1] = Math.round((c[1] * a + this.buf[i + 1] * da * (1 - a)) / oa);
    this.buf[i + 2] = Math.round((c[2] * a + this.buf[i + 2] * da * (1 - a)) / oa);
    this.buf[i + 3] = Math.round(oa * 255);
  }

  addGlow(x, y, color) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return;
    const c = hex(color);
    const a = c[3] / 255;
    if (a <= 0) return;
    const i = (iy * this.w + ix) * 4;
    if (this.buf[i + 3] === 0) {
      this.buf[i] = c[0];
      this.buf[i + 1] = c[1];
      this.buf[i + 2] = c[2];
      this.buf[i + 3] = c[3];
      return;
    }
    this.buf[i] = clampByte(this.buf[i] + c[0] * a);
    this.buf[i + 1] = clampByte(this.buf[i + 1] + c[1] * a);
    this.buf[i + 2] = clampByte(this.buf[i + 2] + c[2] * a);
    this.buf[i + 3] = Math.max(this.buf[i + 3], c[3]);
  }

  rect(x, y, w, h, color) {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        this.set(x + dx, y + dy, color);
      }
    }
  }

  rectOutline(x, y, w, h, t, color) {
    this.rect(x, y, w, t, color);
    this.rect(x, y + h - t, w, t, color);
    this.rect(x, y, t, h, color);
    this.rect(x + w - t, y, t, h, color);
  }

  bevelRect(x, y, w, h, baseHex, hiHex, loHex, rimHex) {
    this.rect(x, y, w, h, baseHex);
    // Top & left highlight
    this.rect(x, y, w, 1, hiHex);
    this.rect(x, y, 1, h, hiHex);
    if (w > 4 && h > 4) {
      this.rect(x + 1, y + 1, w - 2, 1, lerpColor(baseHex, hiHex, 0.45));
      this.rect(x + 1, y + 1, 1, h - 2, lerpColor(baseHex, hiHex, 0.35));
    }
    // Bottom & right shadow
    this.rect(x, y + h - 1, w, 1, loHex);
    this.rect(x + w - 1, y, 1, h, loHex);
    if (rimHex) {
      this.rectOutline(x, y, w, h, 1, rimHex);
      this.rect(x + 1, y + 1, w - 2, 1, hiHex);
      this.rect(x + 1, y + 1, 1, h - 2, hiHex);
      this.rect(x + 1, y + h - 2, w - 2, 1, loHex);
      this.rect(x + w - 2, y + 1, 1, h - 2, loHex);
    }
  }

  disc(cx, cy, r, color) {
    const r2 = r * r;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r2) {
          this.set(x, y, color);
        }
      }
    }
  }

  glowDisc(cx, cy, r, innerHex, outerHex, additive = false) {
    const r2 = r * r;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const dx = x - cx;
        const dy = y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 <= r2) {
          const t = Math.sqrt(d2) / r;
          const col = lerpColor(innerHex, outerHex, t * t);
          if (additive) this.addGlow(x, y, col);
          else this.set(x, y, col);
        }
      }
    }
  }

  ring(cx, cy, rInner, rOuter, color) {
    const ri2 = rInner * rInner;
    const ro2 = rOuter * rOuter;
    for (let y = Math.floor(cy - rOuter); y <= Math.ceil(cy + rOuter); y++) {
      for (let x = Math.floor(cx - rOuter); x <= Math.ceil(cx + rOuter); x++) {
        const dx = x - cx;
        const dy = y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= ri2 && d2 <= ro2) {
          this.set(x, y, color);
        }
      }
    }
  }

  shadedRing(cx, cy, rInner, rOuter, baseHex, hiHex, loHex) {
    const ri2 = rInner * rInner;
    const ro2 = rOuter * rOuter;
    for (let y = Math.floor(cy - rOuter); y <= Math.ceil(cy + rOuter); y++) {
      for (let x = Math.floor(cx - rOuter); x <= Math.ceil(cx + rOuter); x++) {
        const dx = x - cx;
        const dy = y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= ri2 && d2 <= ro2) {
          const dir = (-dx * 0.7 - dy * 0.7) / (rOuter + 0.01);
          const col = dir > 0 ? lerpColor(baseHex, hiHex, dir * 0.85) : lerpColor(baseHex, loHex, -dir * 0.85);
          this.set(x, y, col);
        }
      }
    }
  }

  diamond(cx, cy, r, color) {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if (Math.abs(x - cx) + Math.abs(y - cy) <= r) {
          this.set(x, y, color);
        }
      }
    }
  }

  facetedDiamond(cx, cy, r, topLeftHex, topRightHex, botLeftHex, botRightHex) {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (Math.abs(dx) + Math.abs(dy) <= r) {
          let col;
          if (dx <= 0 && dy <= 0) col = topLeftHex;
          else if (dx > 0 && dy <= 0) col = topRightHex;
          else if (dx <= 0 && dy > 0) col = botLeftHex;
          else col = botRightHex;
          this.set(x, y, col);
        }
      }
    }
  }

  octagon(cx, cy, r, cut, color) {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const ax = Math.abs(x - cx);
        const ay = Math.abs(y - cy);
        if (ax <= r && ay <= r && ax + ay <= r * 2 - cut) {
          this.set(x, y, color);
        }
      }
    }
  }

  bevelOctagon(cx, cy, r, cut, darkHex, midHex, hiHex, seed = 11) {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const dx = x - cx;
        const dy = y - cy;
        const ax = Math.abs(dx);
        const ay = Math.abs(dy);
        const edgeDist = Math.min(r - ax, r - ay, (r * 2 - cut - (ax + ay)) * 0.72);
        if (edgeDist < 0) continue;
        // Directional top-left light shading
        const light = (-dx * 0.65 - dy * 0.75) / (r + 1);
        let col;
        if (edgeDist < 2.1) {
          col = light >= 0 ? lerpColor(midHex, hiHex, 0.75) : lerpColor(darkHex, "#0d0f18", 0.35);
        } else {
          const grain = (hash2d(x, y, seed) - 0.5) * 0.1;
          const t = Math.max(-1, Math.min(1, light * 0.7 + grain));
          col = t >= 0 ? lerpColor(midHex, hiHex, t * 0.65) : lerpColor(midHex, darkHex, -t * 0.75);
        }
        this.set(x, y, col);
      }
    }
  }

  poly(points, color) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [px, py] of points) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      for (let x = Math.floor(minX); x <= Math.ceil(maxX); x++) {
        let inside = false;
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const xi = points[i][0], yi = points[i][1];
          const xj = points[j][0], yj = points[j][1];
          const intersect = ((yi > y) !== (yj > y)) &&
            (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-6) + xi);
          if (intersect) inside = !inside;
        }
        if (inside) this.set(x, y, color);
      }
    }
  }

  line(x0, y0, x1, y1, width, color) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * 2.5);
    if (steps === 0) {
      this.disc(x0, y0, width / 2, color);
      return;
    }
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      this.disc(x0 + dx * t, y0 + dy * t, width / 2, color);
    }
  }

  metalBarrel(x, y, w, h, darkHex, midHex, hiHex, specHex, ribInterval = 5) {
    for (let dy = 0; dy < h; dy++) {
      const isRib = ribInterval > 0 && dy > 2 && dy < h - 3 && (dy % ribInterval === 0);
      for (let dx = 0; dx < w; dx++) {
        const u = w <= 1 ? 0.5 : dx / (w - 1); // 0 left, 1 right
        let col;
        if (dx === 0 || dx === w - 1) {
          col = darkHex;
        } else if (u < 0.35) {
          col = hiHex;
        } else if (u < 0.52) {
          col = specHex;
        } else if (u < 0.78) {
          col = midHex;
        } else {
          col = darkHex;
        }
        if (isRib) {
          col = shadeColor(col, 0.72);
        }
        this.set(x + dx, y + dy, col);
      }
    }
  }

  rivet(x, y, rimHex = "#1e2230", headHex = "#d8b068", specHex = "#fff1c2") {
    this.rect(x, y, 3, 3, rimHex);
    this.set(x + 1, y + 1, headHex);
    this.set(x, y, lerpColor(rimHex, headHex, 0.4));
    this.set(x + 1, y, specHex);
  }

  composite(srcCanvas, dx = 0, dy = 0, additive = false) {
    for (let y = 0; y < srcCanvas.h; y++) {
      for (let x = 0; x < srcCanvas.w; x++) {
        const c = srcCanvas.get(x, y);
        if (c[3] === 0) continue;
        if (additive) this.addGlow(dx + x, dy + y, c);
        else this.set(dx + x, dy + y, c);
      }
    }
  }

  blitScaled(srcCanvas, dx, dy, scale, additive = false) {
    for (let y = 0; y < srcCanvas.h; y++) {
      for (let x = 0; x < srcCanvas.w; x++) {
        const c = srcCanvas.get(x, y);
        if (c[3] === 0) continue;
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            if (additive) this.addGlow(dx + x * scale + sx, dy + y * scale + sy, c);
            else this.set(dx + x * scale + sx, dy + y * scale + sy, c);
          }
        }
      }
    }
  }
}

function drawOutlineFromAlpha(canvas, outlineHex, thickness = 1) {
  for (let pass = 0; pass < thickness; pass++) {
    const src = Buffer.from(canvas.buf);
    const w = canvas.w;
    const h = canvas.h;
    const c = hex(outlineHex);
    const isOpaque = (x, y) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return false;
      return src[(y * w + x) * 4 + 3] > 24;
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (isOpaque(x, y)) continue;
        if (
          isOpaque(x - 1, y) || isOpaque(x + 1, y) ||
          isOpaque(x, y - 1) || isOpaque(x, y + 1) ||
          (pass === 0 && (
            isOpaque(x - 1, y - 1) || isOpaque(x + 1, y - 1) ||
            isOpaque(x - 1, y + 1) || isOpaque(x + 1, y + 1)
          ))
        ) {
          const i = (y * w + x) * 4;
          canvas.buf[i] = c[0];
          canvas.buf[i + 1] = c[1];
          canvas.buf[i + 2] = c[2];
          canvas.buf[i + 3] = c[3];
        }
      }
    }
  }
}

// =========================================================================
// Shared Bespoke Armored Turret Pedestal Base (-base.png, 64x64)
// =========================================================================
function makeTurretBase(accentHex, trimHex, darkPlateHex, midPlateHex, hiPlateHex, seed) {
  const c = new Canvas(64, 64);
  const cx = 31.5;
  const cy = 31.5;

  // Heavy chamfered industrial foundation slab
  c.bevelOctagon(cx, cy, 29, 9, darkPlateHex, midPlateHex, hiPlateHex, seed);

  // Corner heavy clamp brackets
  const corners = [
    [4, 4], [52, 4], [4, 52], [52, 52]
  ];
  for (const [bx, by] of corners) {
    c.bevelRect(bx, by, 8, 8, midPlateHex, hiPlateHex, darkPlateHex, "#1a1e29");
    c.rivet(bx + 2, by + 2, "#191c26", trimHex, "#fff2c6");
  }

  // Recessed armored inner trench & brass conduits
  c.octagon(cx, cy, 22, 7, "#1e2330");
  c.bevelOctagon(cx, cy, 20, 6, darkPlateHex, lerpColor(midPlateHex, darkPlateHex, 0.25), hiPlateHex, seed + 7);

  // Cardinal energy bus channels with subtle elemental glow
  c.rect(29, 5, 6, 54, "#1b202d");
  c.rect(5, 29, 54, 6, "#1b202d");
  c.rect(30, 7, 4, 50, lerpColor(accentHex, "#1b202d", 0.45));
  c.rect(7, 30, 50, 4, lerpColor(accentHex, "#1b202d", 0.45));
  c.rect(31, 8, 2, 48, accentHex);
  c.rect(8, 31, 48, 2, accentHex);

  // Central turret bearing gear ring (dark recess where rotating head sits)
  c.disc(cx, cy, 16, "#171b26");
  c.shadedRing(cx, cy, 13.5, 16, "#4d566b", "#8a98b8", "#222736");
  c.shadedRing(cx, cy, 11.5, 13.2, trimHex, "#ffe39a", "#6e5124");
  c.disc(cx, cy, 11, "#1c2231");

  // 8 precision bearing notches around ring
  for (let a = 0; a < 8; a++) {
    const rad = (a * Math.PI) / 4;
    const nx = cx + Math.cos(rad) * 14.8;
    const ny = cy + Math.sin(rad) * 14.8;
    c.rect(nx - 1, ny - 1, 2, 2, "#141822");
  }

  drawOutlineFromAlpha(c, "#12151f", 1);
  return c;
}

// =========================================================================
// 1. sr-flame-pylon (64x64): Twin Molten Furnace Cannon + Brass Filigree
// =========================================================================
function makeFlamePylonCanvas() {
  const c = new Canvas(64, 64);
  const cx = 31.5;
  const cy = 34.5;

  // Rear heavy blast shield & radiator fins
  c.bevelRect(16, 46, 32, 10, "#4a3329", "#785341", "#2b1c17", "#1a110e");
  for (let rx = 19; rx <= 43; rx += 6) {
    c.rect(rx, 48, 3, 6, "#2a1914");
    c.rect(rx + 1, 49, 1, 4, "#ff8f3a");
  }

  // Twin armored magma shoulder pods
  c.poly([[9, 24], [19, 19], [20, 45], [11, 47], [8, 36]], "#3c2922");
  c.poly([[54, 24], [44, 19], [43, 45], [52, 47], [55, 36]], "#3c2922");
  c.bevelRect(10, 24, 9, 19, "#634334", "#9c6d54", "#3b271f", "#1d130f");
  c.bevelRect(45, 24, 9, 19, "#634334", "#9c6d54", "#3b271f", "#1d130f");
  // Glowing magma heat-vent louvers on shoulders
  for (let vy = 27; vy <= 38; vy += 4) {
    c.rect(12, vy, 5, 2, "#ff681f");
    c.rect(13, vy, 3, 1, "#ffe082");
    c.rect(47, vy, 5, 2, "#ff681f");
    c.rect(48, vy, 3, 1, "#ffe082");
  }

  // Main forged bronze-iron octagonal turret chassis
  c.bevelOctagon(cx, cy, 20, 7, "#3a2720", "#694737", "#a67558", 101);
  // Brass armor trim band
  c.shadedRing(cx, cy, 13, 16, "#b58643", "#f5d07a", "#5c3f18");

  // Twin ribbed heavy vulcan flame barrels pointing UP
  c.metalBarrel(19, 5, 9, 28, "#30201a", "#634435", "#8f654e", "#c99873", 5);
  c.metalBarrel(36, 5, 9, 28, "#30201a", "#634435", "#8f654e", "#c99873", 5);
  // Barrel center gas manifold bridge
  c.bevelRect(27, 13, 10, 12, "#4a3329", "#7e5946", "#2a1c17", "#1a110e");
  c.rect(30, 14, 4, 10, "#ff782b");
  c.rect(31, 15, 2, 8, "#fff0a8");
  // Engraved brass muzzle flash-suppressors
  c.bevelRect(18, 3, 11, 5, "#b3833e", "#f7d481", "#614217", "#1c120d");
  c.bevelRect(35, 3, 11, 5, "#b3833e", "#f7d481", "#614217", "#1c120d");
  c.rect(20, 4, 7, 2, "#ff9e2c");
  c.rect(37, 4, 7, 2, "#ff9e2c");
  c.rect(22, 4, 3, 1, "#fff6c2");
  c.rect(39, 4, 3, 1, "#fff6c2");

  // Central molten ember reactor core with radial glow
  c.disc(cx, cy, 11.5, "#1f120d");
  c.glowDisc(cx, cy, 10, "#fff29e", "#d83c0c");
  c.facetedDiamond(cx, cy, 6, "#ffffff", "#ffe082", "#ff9800", "#d84315");
  c.rect(30, 33, 3, 3, "#ffffff");

  // Corner brass rivets
  c.rivet(18, 22, "#241712", "#d9a959", "#fff2bd");
  c.rivet(43, 22, "#241712", "#d9a959", "#fff2bd");
  c.rivet(18, 43, "#241712", "#d9a959", "#fff2bd");
  c.rivet(43, 43, "#241712", "#d9a959", "#fff2bd");

  drawOutlineFromAlpha(c, "#1a110e", 2);
  return c;
}

function makeFlamePylonHeatCanvas() {
  const c = new Canvas(64, 64);
  c.glowDisc(23.5, 6, 6, "#fff5b8", "#ff572200", true);
  c.glowDisc(40.5, 6, 6, "#fff5b8", "#ff572200", true);
  c.glowDisc(31.5, 34.5, 11, "#ffe57f", "#ff450000", true);
  return c;
}

// =========================================================================
// 2. sr-frost-obelisk (64x64): Faceted Cryo-Prism Spire & Condenser Fins
// =========================================================================
function makeFrostObeliskCanvas() {
  const c = new Canvas(64, 64);
  const cx = 31.5;
  const cy = 35.5;

  // Swept wing cryo-condenser fins
  c.poly([[7, 39], [16, 20], [22, 24], [19, 46], [10, 46]], "#2a3b4f");
  c.poly([[56, 39], [47, 20], [41, 24], [44, 46], [53, 46]], "#2a3b4f");
  c.poly([[10, 38], [16, 24], [20, 26], [18, 43]], "#4f6b8a");
  c.poly([[53, 38], [47, 24], [43, 26], [45, 43]], "#425b78");
  // Cryo coolant pipes on fins
  c.line(14, 27, 12, 41, 2.4, "#5ee0ff");
  c.line(49, 27, 51, 41, 2.4, "#5ee0ff");
  c.line(14, 27, 12, 41, 1, "#e6fbff");
  c.line(49, 27, 51, 41, 1, "#e6fbff");

  // Main glacial-titanium armored chassis
  c.bevelOctagon(cx, cy, 19, 8, "#253447", "#48617d", "#87a8c9", 202);
  // Brass-silver astrolabe collar
  c.shadedRing(cx, cy, 12, 15, "#a68b5b", "#f0dca8", "#4d3e24");

  // Rear counterweight radiator
  c.bevelRect(22, 49, 20, 8, "#33475e", "#6a88a8", "#1d2a38", "#101924");
  c.rect(25, 51, 14, 3, "#7ae6ff");
  c.rect(27, 51, 10, 1, "#f0fdff");

  // Twin side rail guides flanking crystal spire
  c.metalBarrel(18, 12, 6, 22, "#243547", "#496380", "#7c9dbf", "#b8d4f0", 4);
  c.metalBarrel(40, 12, 6, 22, "#243547", "#496380", "#7c9dbf", "#b8d4f0", 4);

  // Faceted diamond-cut cryo obelisk prism barrel pointing UP
  c.poly([[31.5, 3], [23, 16], [24, 35], [31.5, 35]], "#84e8ff");
  c.poly([[31.5, 3], [40, 16], [39, 35], [31.5, 35]], "#2b94cc");
  c.poly([[31.5, 3], [27, 17], [31.5, 33]], "#d9fbff");
  c.poly([[31.5, 3], [36, 17], [31.5, 33]], "#4fc3f7");
  // Razor white crystal ridge
  c.rect(31, 5, 2, 27, "#ffffff");
  // Brass binding ring around spire
  c.bevelRect(22, 21, 20, 4, "#b89352", "#f7dc94", "#5c4520", "#17202b");

  // Central snowflake cryo-core
  c.disc(cx, cy, 10.5, "#152333");
  c.glowDisc(cx, cy, 9.5, "#e0fbff", "#157ab5");
  c.facetedDiamond(cx, cy, 6.5, "#ffffff", "#8cecff", "#35a7e0", "#155f8c");
  // 6-point frost rune glint
  c.line(cx - 5, cy, cx + 5, cy, 1.2, "#ffffff");
  c.line(cx, cy - 5, cx, cy + 5, 1.2, "#ffffff");

  c.rivet(20, 44, "#15212e", "#d8ba78", "#fff6d6");
  c.rivet(41, 44, "#15212e", "#d8ba78", "#fff6d6");

  drawOutlineFromAlpha(c, "#101a26", 2);
  return c;
}

function makeFrostObeliskHeatCanvas() {
  const c = new Canvas(64, 64);
  c.glowDisc(31.5, 8, 7, "#ffffff", "#4fc3f700", true);
  c.glowDisc(31.5, 35.5, 10, "#bdf4ff", "#1976d200", true);
  return c;
}

// =========================================================================
// 3. sr-vine-snare (64x64): Botanical-Industrial Thorn Mortar
// =========================================================================
function makeVineSnareCanvas() {
  const c = new Canvas(64, 64);
  const cx = 31.5;
  const cy = 35.5;

  // Armored olive-slate octagonal chassis
  c.bevelOctagon(cx, cy, 19, 7, "#243020", "#455c3c", "#749164", 303);

  // Braided armored thorn-conduit vine arms wrapping chassis
  c.line(15, 48, 9, 32, 6, "#1f4f28");
  c.line(48, 48, 54, 32, 6, "#1f4f28");
  c.line(9, 32, 19, 17, 5, "#2d7539");
  c.line(54, 32, 44, 17, 5, "#2d7539");
  // Highlight emerald ridges on vine coils
  c.line(14, 46, 10, 32, 2.5, "#59c968");
  c.line(49, 46, 53, 32, 2.5, "#4ab358");
  c.line(10, 31, 19, 18, 2, "#8cf084");
  c.line(53, 31, 44, 18, 2, "#6dd669");
  // Thorn spikes
  c.poly([[6, 31], [11, 28], [11, 34]], "#a8ff8c");
  c.poly([[57, 31], [52, 28], [52, 34]], "#a8ff8c");
  c.poly([[11, 20], [16, 19], [14, 24]], "#c7ff9e");
  c.poly([[52, 20], [47, 19], [49, 24]], "#c7ff9e");

  // Central pressurized spore mortar barrel
  c.metalBarrel(24, 10, 16, 22, "#243822", "#476e42", "#6e9e63", "#9fd48c", 4);
  // Flared scalloped blossom-muzzle with bronze clamps
  c.poly([[17, 5], [46, 5], [42, 14], [21, 14]], "#2b6334");
  c.poly([[19, 6], [44, 6], [40, 12], [23, 12]], "#56bf65");
  c.bevelRect(20, 12, 24, 4, "#9e7c44", "#e6c37a", "#523d1c", "#141f14");
  // Bioluminescent spore nozzle glow
  c.rect(25, 5, 14, 5, "#b7ff96");
  c.rect(28, 6, 8, 3, "#f2ffe0");

  // Brass-framed central spore pod chamber
  c.shadedRing(cx, cy, 10.5, 13.5, "#9c7b43", "#e8c57c", "#4d3918");
  c.disc(cx, cy, 10, "#142917");
  c.glowDisc(cx, cy, 9, "#e6ffbf", "#257a34");
  c.facetedDiamond(cx, cy, 5.5, "#f5ffe0", "#9af57a", "#48ba57", "#1e6b2d");

  // Rear stabilizer leaf plates & rivets
  c.bevelRect(20, 48, 24, 7, "#364a2f", "#5e7d52", "#1e2b1a", "#101a11");
  c.rivet(22, 50, "#172115", "#cfa457", "#fff0ba");
  c.rivet(39, 50, "#172115", "#cfa457", "#fff0ba");
  c.rivet(18, 26, "#172115", "#cfa457", "#fff0ba");
  c.rivet(43, 26, "#172115", "#cfa457", "#fff0ba");

  drawOutlineFromAlpha(c, "#101c12", 2);
  return c;
}

function makeVineSnareHeatCanvas() {
  const c = new Canvas(64, 64);
  c.glowDisc(31.5, 8, 7, "#eaffcc", "#4caf5000", true);
  c.glowDisc(31.5, 35.5, 9, "#ccff90", "#2e7d3200", true);
  return c;
}

// =========================================================================
// 4. sr-rift-repulsor (64x64): Gravity Induction Cannon & Parabolic Dish
// =========================================================================
function makeRiftRepulsorCanvas() {
  const c = new Canvas(64, 64);
  const cx = 31.5;
  const cy = 36.5;

  // Heavy obsidian-violet armored chassis
  c.bevelOctagon(cx, cy, 20, 8, "#221b33", "#40335c", "#735f9c", 404);

  // Twin magnetic induction coil pylons flanking chassis
  c.bevelRect(9, 17, 10, 29, "#32274a", "#5c4a82", "#1d162e", "#110c1c");
  c.bevelRect(45, 17, 10, 29, "#32274a", "#5c4a82", "#1d162e", "#110c1c");
  for (let cyCoil = 20; cyCoil <= 40; cyCoil += 5) {
    c.rect(11, cyCoil, 6, 3, "#8b4ce0");
    c.rect(12, cyCoil, 4, 1, "#ebd1ff");
    c.rect(47, cyCoil, 6, 3, "#8b4ce0");
    c.rect(48, cyCoil, 4, 1, "#ebd1ff");
  }

  // Arched parabolic repulsor emitter dish pointing UP
  c.poly([[14, 14], [19, 5], [44, 5], [49, 14], [43, 18], [20, 18]], "#3b2d59");
  c.poly([[17, 12], [21, 6], [42, 6], [46, 12], [41, 15], [22, 15]], "#7e46cf");
  // Dish glowing inner lip
  c.rect(21, 6, 22, 4, "#d39bff");
  c.rect(25, 6, 14, 2, "#ffffff");
  // Twin brass-armored focus prongs
  c.bevelRect(20, 13, 5, 14, "#a67e43", "#ebd086", "#543d1a", "#161024");
  c.bevelRect(39, 13, 5, 14, "#a67e43", "#ebd086", "#543d1a", "#161024");
  // Central gravity beam conduit
  c.rect(28, 10, 8, 17, "#5e33a6");
  c.rect(30, 10, 4, 17, "#c98eff");
  c.rect(31, 11, 2, 15, "#ffffff");

  // Central singularity reactor core
  c.shadedRing(cx, cy, 11, 14, "#9e7c44", "#f0cf80", "#4d3816");
  c.disc(cx, cy, 10.5, "#140b24");
  c.glowDisc(cx, cy, 9.5, "#f3dbff", "#6628b8");
  c.ring(cx, cy, 5.5, 7.5, "#e0b5ff");
  c.facetedDiamond(cx, cy, 4.5, "#ffffff", "#d9a3ff", "#8d4be0", "#4a1d8a");

  // Rear heavy brace
  c.bevelRect(20, 50, 24, 7, "#312747", "#594880", "#1b1429", "#100a1a");
  c.rect(24, 52, 16, 3, "#b680ff");

  drawOutlineFromAlpha(c, "#110b1c", 2);
  return c;
}

function makeRiftRepulsorHeatCanvas() {
  const c = new Canvas(64, 64);
  c.glowDisc(31.5, 8, 9, "#f5e0ff", "#8a2be200", true);
  c.glowDisc(31.5, 36.5, 10, "#e5b8ff", "#7b1fa200", true);
  return c;
}

// =========================================================================
// 5. sr-storm-capacitor (NEW, 64x64): Dual Tesla Coil & Arc Capacitor Turret
// =========================================================================
function makeStormCapacitorCanvas() {
  const c = new Canvas(64, 64);
  const cx = 31.5;
  const cy = 35.5;

  // Cobalt-steel industrial octagonal housing
  c.bevelOctagon(cx, cy, 20, 8, "#1e2a3d", "#374f70", "#688bb8", 505);

  // Twin side copper-wound high-voltage capacitor banks
  c.bevelRect(9, 22, 10, 24, "#2c3d57", "#55729c", "#172130", "#0e1521");
  c.bevelRect(45, 22, 10, 24, "#2c3d57", "#55729c", "#172130", "#0e1521");
  // Copper coil windings
  for (let wy = 24; wy <= 42; wy += 4) {
    c.rect(10, wy, 8, 2, "#c97a38");
    c.rect(11, wy, 4, 1, "#ffd08a");
    c.rect(46, wy, 8, 2, "#c97a38");
    c.rect(47, wy, 4, 1, "#ffd08a");
  }

  // Dual forward Tesla arc spires (left & right) with ceramic rings
  c.metalBarrel(16, 6, 7, 25, "#2a3b52", "#517096", "#83a7d4", "#cce3ff", 4);
  c.metalBarrel(41, 6, 7, 25, "#2a3b52", "#517096", "#83a7d4", "#cce3ff", 4);
  // Copper insulator collars on spires
  for (const iy of [11, 17, 23]) {
    c.bevelRect(14, iy, 11, 3, "#bf7d3b", "#ffd78c", "#663e15", "#141c29");
    c.bevelRect(39, iy, 11, 3, "#bf7d3b", "#ffd78c", "#663e15", "#141c29");
  }
  // Glowing Tesla orb tips
  c.glowDisc(19.5, 6, 4.5, "#ffffff", "#2cc9ff");
  c.glowDisc(44.5, 6, 4.5, "#ffffff", "#2cc9ff");
  // Crackling plasma arc bridging the two spires!
  c.line(22, 6, 28, 9, 1.8, "#6eeeff");
  c.line(28, 9, 35, 5, 1.8, "#6eeeff");
  c.line(35, 5, 42, 6, 1.8, "#6eeeff");
  c.line(22, 6, 28, 9, 0.8, "#ffffff");
  c.line(28, 9, 35, 5, 0.8, "#ffffff");
  c.line(35, 5, 42, 6, 0.8, "#ffffff");

  // Central lightning rail needle
  c.metalBarrel(29, 10, 6, 18, "#29394f", "#537299", "#94bce8", "#e8f6ff", 3);

  // High-voltage storm dynamo core
  c.shadedRing(cx, cy, 11, 14.5, "#b87a3d", "#ffd685", "#5c3917");
  c.disc(cx, cy, 10.5, "#0d1a2b");
  c.glowDisc(cx, cy, 9.5, "#e0fdff", "#0e88d4");
  // Lightning bolt rune inside core
  c.poly([[33, 28], [27, 36], [31, 36], [29, 43], [36, 34], [32, 34]], "#ffffff");

  // Rear discharge bus
  c.bevelRect(21, 50, 22, 7, "#27384f", "#547299", "#15202e", "#0e1521");
  c.rect(24, 52, 16, 3, "#5ce6ff");
  c.rivet(20, 46, "#141d2b", "#deb062", "#fff2bd");
  c.rivet(41, 46, "#141d2b", "#deb062", "#fff2bd");

  drawOutlineFromAlpha(c, "#0e1521", 2);
  return c;
}

function makeStormCapacitorHeatCanvas() {
  const c = new Canvas(64, 64);
  c.glowDisc(19.5, 6, 6, "#ffffff", "#00d8ff00", true);
  c.glowDisc(44.5, 6, 6, "#ffffff", "#00d8ff00", true);
  c.glowDisc(31.5, 35.5, 11, "#bdf7ff", "#00aaff00", true);
  return c;
}

// =========================================================================
// 6. sr-astral-prism (NEW, 64x64): Multi-Element Catalyst Celestial Beam Turret
// =========================================================================
function makeAstralPrismCanvas() {
  const c = new Canvas(64, 64);
  const cx = 31.5;
  const cy = 35.5;

  // Swept obsidian-and-gold celestial stabilizer wings
  c.poly([[6, 38], [14, 17], [22, 22], [20, 47], [10, 48]], "#1e2238");
  c.poly([[57, 38], [49, 17], [41, 22], [43, 47], [53, 48]], "#1e2238");
  c.poly([[9, 37], [15, 21], [20, 24], [19, 44]], "#333d63");
  c.poly([[54, 37], [48, 21], [43, 24], [44, 44]], "#2a3254");
  // Gold filigree edge trim on wings
  c.line(8, 37, 15, 20, 1.8, "#e6be6c");
  c.line(55, 37, 48, 20, 1.8, "#d1a454");
  // 4 mini elemental catalyst pips inlaid on wings (Flame, Frost, Vine, Rift)
  c.rect(13, 27, 4, 4, "#ff7838");
  c.rect(47, 27, 4, 4, "#66dcff");
  c.rect(12, 36, 4, 4, "#6ee67c");
  c.rect(48, 36, 4, 4, "#c58cff");

  // Main midnight-indigo octagonal turret hull
  c.bevelOctagon(cx, cy, 19, 7, "#1a2036", "#313c63", "#5a6ca6", 606);
  // Concentric engraved brass astrolabe rings
  c.shadedRing(cx, cy, 13.5, 16.5, "#b88e44", "#ffe496", "#5e4318");
  c.shadedRing(cx, cy, 10.5, 12.2, "#3a7ca6", "#8ceeff", "#183952");

  // Forward tri-petal golden focusing aperture cradle
  c.poly([[21, 9], [26, 26], [22, 27], [16, 13]], "#b58b42");
  c.poly([[42, 9], [37, 26], [41, 27], [47, 13]], "#9c7435");
  c.line(21, 9, 25, 25, 1.2, "#fff0b8");
  c.line(42, 9, 38, 25, 1.2, "#f0c975");

  // Suspended central golden-sapphire focusing prism barrel pointing UP
  c.poly([[31.5, 2], [25, 14], [27, 26], [31.5, 26]], "#ffe89e");
  c.poly([[31.5, 2], [38, 14], [36, 26], [31.5, 26]], "#d99d3b");
  c.poly([[31.5, 5], [28, 14], [31.5, 23]], "#ffffff");
  c.poly([[31.5, 5], [35, 14], [31.5, 23]], "#7ce2ff");

  // Radiant central Celestial Star Catalyst core
  c.disc(cx, cy, 10, "#12172b");
  c.glowDisc(cx, cy, 9.5, "#fff8d6", "#d49a35");
  c.facetedDiamond(cx, cy, 7, "#ffffff", "#ffe082", "#7ce2ff", "#3888c4");
  c.rect(30, 34, 4, 4, "#ffffff");

  // Rear brass counterweight
  c.bevelRect(21, 50, 22, 7, "#273052", "#4d5d91", "#151a2e", "#0d111f");
  c.rect(24, 52, 16, 3, "#f5d07a");

  drawOutlineFromAlpha(c, "#0e1121", 2);
  return c;
}

function makeAstralPrismHeatCanvas() {
  const c = new Canvas(64, 64);
  c.glowDisc(31.5, 9, 8, "#fff8d6", "#f5b84100", true);
  c.glowDisc(31.5, 35.5, 11, "#fff2bd", "#5cd6ff00", true);
  return c;
}

// =========================================================================
// 7. sr-bastion-wall (64x64): Heavy Laser-Absorbing Astral Fortress Wall
// =========================================================================
function makeBastionWallCanvas() {
  const c = new Canvas(64, 64);
  const cx = 31.5;
  const cy = 31.5;

  // Heavy chamfered outer bastion hull
  c.bevelOctagon(cx, cy, 30, 6, "#232a3b", "#4c5a78", "#889bc2", 707);
  // Inner recessed armor frame
  c.bevelRect(8, 8, 48, 48, "#384359", "#647599", "#212736", "#171c26");

  // Four interlocking recessed titanium quadrants with laser-dispersal grooves
  const quads = [[11, 11], [35, 11], [11, 35], [35, 35]];
  for (const [qx, qy] of quads) {
    c.bevelRect(qx, qy, 18, 18, "#44516b", "#778aad", "#283042", "#1c2230");
    // Diagonal heat-sink grooves
    c.line(qx + 4, qy + 13, qx + 13, qy + 4, 1.5, "#2b3347");
    c.line(qx + 5, qy + 14, qx + 14, qy + 5, 1, "#627396");
  }

  // Heavy steel-and-brass reinforcing cross ribs
  c.bevelRect(28, 5, 8, 54, "#5b6a8a", "#99add6", "#313b52", "#1b202e");
  c.bevelRect(5, 28, 54, 8, "#5b6a8a", "#99add6", "#313b52", "#1b202e");
  // Gold inlay pinstripe along ribs
  c.rect(31, 7, 2, 50, "#cfa259");
  c.rect(7, 31, 50, 2, "#cfa259");

  // 8 gilded bastion rivets
  const rivets = [
    [13, 13], [48, 13], [13, 48], [48, 48],
    [22, 13], [39, 13], [22, 48], [39, 48]
  ];
  for (const [rx, ry] of rivets) {
    c.rivet(rx, ry, "#1b202e", "#cfa359", "#fff2bd");
  }

  // Central Astral Resonance Anchor Socket (amplifies Rift Wall Slam)
  c.octagon(cx, cy, 13, 4, "#1b2030");
  c.bevelOctagon(cx, cy, 11.5, 4, "#6e4e1e", "#b88a42", "#f7d98c", 711);
  c.disc(cx, cy, 7.5, "#19132b");
  c.glowDisc(cx, cy, 6.5, "#f2dbff", "#6f3ec2");
  c.facetedDiamond(cx, cy, 4.5, "#ffffff", "#d9adff", "#8d52de", "#472285");

  drawOutlineFromAlpha(c, "#11141c", 1);
  return c;
}

// =========================================================================
// 8. sr-star-conduit (64x64): Celestial Astrolabe Relay Altar
// =========================================================================
function makeStarConduitCanvas() {
  const c = new Canvas(64, 64);
  const cx = 31.5;
  const cy = 31.5;

  // Chamfered midnight-obsidian plinth
  c.bevelOctagon(cx, cy, 30, 8, "#141a2e", "#253154", "#465a8f", 808);
  // Double-stepped engraved gilded brass bezel
  c.bevelRect(6, 6, 52, 52, "#1c2542", "#3a4d80", "#111629", "#0c101d");
  c.rectOutline(6, 6, 52, 52, 3, "#a8803e");
  c.rectOutline(7, 7, 50, 50, 1, "#f7dc92");

  // 4 diagonal constellation hairlines
  c.line(10, 10, 53, 53, 1.2, "#354878");
  c.line(53, 10, 10, 53, 1.2, "#354878");
  // Cardinal precision axes
  c.rect(30, 9, 4, 46, "#3a4e82");
  c.rect(9, 30, 46, 4, "#3a4e82");

  // 4 corner elemental rune sockets (Flame, Frost, Vine, Rift)
  const gems = [
    [12, 12, "#ff6f2e", "#ffe082"],
    [51, 12, "#30b8f0", "#d9faff"],
    [12, 51, "#48bf5c", "#d9ffcf"],
    [51, 51, "#9b5be8", "#f0d9ff"]
  ];
  for (const [gx, gy, gMid, gHi] of gems) {
    c.bevelRect(gx - 4, gy - 4, 8, 8, "#6e5124", "#ebd086", "#3b2a10", "#111524");
    c.rect(gx - 2, gy - 2, 4, 4, gMid);
    c.rect(gx - 1, gy - 1, 2, 2, gHi);
  }

  // Concentric astrolabe rings with degree ticks
  c.shadedRing(cx, cy, 17, 21, "#9e7738", "#fae096", "#4f3915");
  c.shadedRing(cx, cy, 11.5, 14, "#24668c", "#8beeff", "#11364f");
  for (let a = 0; a < 12; a++) {
    const rad = (a * Math.PI) / 6;
    const x0 = cx + Math.cos(rad) * 17.5;
    const y0 = cy + Math.sin(rad) * 17.5;
    const x1 = cx + Math.cos(rad) * 20.5;
    const y1 = cy + Math.sin(rad) * 20.5;
    c.line(x0, y0, x1, y1, 1, "#2a2012");
  }

  // Radiant 8-point shattered star core
  c.disc(cx, cy, 11, "#121830");
  c.glowDisc(cx, cy, 10, "#fff8d6", "#3489c7");
  // 4-point long gold star
  c.poly([[cx, cy - 11], [cx + 3, cy - 3], [cx + 11, cy], [cx + 3, cy + 3], [cx, cy + 11], [cx - 3, cy + 3], [cx - 11, cy], [cx - 3, cy - 3]], "#ffe394");
  c.facetedDiamond(cx, cy, 6, "#ffffff", "#8ceeff", "#48b6e8", "#1d5d99");
  c.rect(30, 30, 4, 4, "#ffffff");

  drawOutlineFromAlpha(c, "#0c101d", 1);
  return c;
}

// =========================================================================
// 9. sr-cryo-mender (NEW, 64x64 + -top.png): Frost-Aura Repair & Cooling Projector
// =========================================================================
function makeCryoMenderCanvas() {
  const c = new Canvas(64, 64);
  const cx = 31.5;
  const cy = 31.5;

  // Heavy frost-steel octagonal base housing
  c.bevelOctagon(cx, cy, 29, 9, "#1f2e3d", "#3d5975", "#7ba1c7", 909);

  // 4 diagonal cryo-emitter projector arms with silver-slate louvers
  const diags = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  for (const [sx, sy] of diags) {
    const px = cx + sx * 17;
    const py = cy + sy * 17;
    c.bevelRect(px - 6, py - 6, 12, 12, "#324961", "#6b8fb3", "#1b2836", "#111924");
    c.rect(px - 3, py - 3, 6, 6, "#289cc9");
    c.rect(px - 2, py - 2, 4, 4, "#9ef2ff");
    c.rivet(px + sx * 3 - 1, py + sy * 3 - 1, "#14202b", "#cfa65b", "#fff2bd");
  }

  // Cardinal cryogenic radiator slots
  c.bevelRect(24, 5, 16, 10, "#2f4459", "#6588ab", "#1b2836", "#111924");
  c.bevelRect(24, 49, 16, 10, "#2f4459", "#6588ab", "#1b2836", "#111924");
  c.bevelRect(5, 24, 10, 16, "#2f4459", "#6588ab", "#1b2836", "#111924");
  c.bevelRect(49, 24, 10, 16, "#2f4459", "#6588ab", "#1b2836", "#111924");
  c.rect(27, 8, 10, 4, "#4fd4ff");
  c.rect(27, 52, 10, 4, "#4fd4ff");
  c.rect(8, 27, 4, 10, "#4fd4ff");
  c.rect(52, 27, 4, 10, "#4fd4ff");

  // Brass-mounted central cryo-mend chamber
  c.shadedRing(cx, cy, 13, 17, "#9c7c46", "#f0d48d", "#4a381b");
  c.disc(cx, cy, 12.5, "#112230");
  c.glowDisc(cx, cy, 11, "#d9fbff", "#178ab8");
  // Mender medical-frost cross crest
  c.rect(29, 23, 6, 18, "#6ee8ff");
  c.rect(23, 29, 18, 6, "#6ee8ff");
  c.rect(30, 24, 4, 16, "#e8fdff");
  c.rect(24, 30, 16, 4, "#e8fdff");
  c.rect(30, 30, 4, 4, "#ffffff");

  drawOutlineFromAlpha(c, "#101a24", 1);
  return c;
}

function makeCryoMenderTopCanvas() {
  const c = new Canvas(64, 64);
  const cx = 31.5;
  const cy = 31.5;
  // MendProjector topRegion gets tinted with baseColor/phaseColor and drawn smoothly over the base
  c.glowDisc(cx, cy, 13, "#ffffff", "#ffffff00", true);
  c.rect(29, 21, 6, 22, "#ffffff");
  c.rect(21, 29, 22, 6, "#ffffff");
  c.ring(cx, cy, 17, 19.5, "#ffffffcc");
  c.rect(27, 8, 10, 4, "#ffffffdd");
  c.rect(27, 52, 10, 4, "#ffffffdd");
  c.rect(8, 27, 4, 10, "#ffffffdd");
  c.rect(52, 27, 4, 10, "#ffffffdd");
  return c;
}

// =========================================================================
// 10. sr-tectonic-pylon (NEW, 64x64 + -heat.png): Seismic Shockwave & Knockback Pylon
// =========================================================================
function makeTectonicPylonCanvas() {
  const c = new Canvas(64, 64);
  const cx = 31.5;
  const cy = 31.5;

  // Heavy bronze-iron octagonal seismic foundation
  c.bevelOctagon(cx, cy, 29, 9, "#2b2520", "#54473d", "#8c7866", 1010);

  // 4 reinforced hydraulic seismic buttresses (N, S, E, W)
  c.bevelRect(23, 4, 18, 13, "#473c33", "#7d6a5a", "#26201b", "#171310");
  c.bevelRect(23, 47, 18, 13, "#473c33", "#7d6a5a", "#26201b", "#171310");
  c.bevelRect(4, 23, 13, 18, "#473c33", "#7d6a5a", "#26201b", "#171310");
  c.bevelRect(47, 23, 13, 18, "#473c33", "#7d6a5a", "#26201b", "#171310");
  // Piston rods & gold shock coils inside buttresses
  c.rect(27, 6, 10, 8, "#261f1a");
  c.rect(29, 7, 6, 6, "#d99d43");
  c.rect(30, 8, 4, 4, "#ffe294");

  c.rect(27, 50, 10, 8, "#261f1a");
  c.rect(29, 51, 6, 6, "#d99d43");
  c.rect(30, 52, 4, 4, "#ffe294");

  c.rect(6, 27, 8, 10, "#261f1a");
  c.rect(7, 29, 6, 6, "#d99d43");
  c.rect(8, 30, 4, 4, "#ffe294");

  c.rect(50, 27, 8, 10, "#261f1a");
  c.rect(51, 29, 6, 6, "#d99d43");
  c.rect(52, 30, 4, 4, "#ffe294");

  // Diagonal armored anchor rivets
  const anchors = [[13, 13], [48, 13], [13, 48], [48, 48]];
  for (const [ax, ay] of anchors) {
    c.bevelRect(ax - 3, ay - 3, 9, 9, "#3d332b", "#6e5c4d", "#1f1915", "#14100d");
    c.rivet(ax, ay, "#1a1511", "#e0b35e", "#fff2bd");
  }

  // Concentric seismic hammer rings
  c.shadedRing(cx, cy, 14, 18.5, "#9c7435", "#f7d481", "#473212");
  c.disc(cx, cy, 13.5, "#1a1410");
  c.shadedRing(cx, cy, 9.5, 12.2, "#c76c26", "#ffb85c", "#5c2a0c");
  c.glowDisc(cx, cy, 9, "#fff0bd", "#d95b16");
  // Octagonal seismic anvil emblem
  c.facetedDiamond(cx, cy, 6, "#ffffff", "#ffe082", "#ff912b", "#b8450f");

  drawOutlineFromAlpha(c, "#14100d", 1);
  return c;
}

function makeTectonicPylonHeatCanvas() {
  const c = new Canvas(64, 64);
  const cx = 31.5;
  const cy = 31.5;
  c.glowDisc(cx, cy, 14, "#ffe082", "#ff572200", true);
  c.ring(cx, cy, 16, 18.5, "#ffae42cc");
  c.rect(29, 7, 6, 6, "#ffcf70cc");
  c.rect(29, 51, 6, 6, "#ffcf70cc");
  c.rect(7, 29, 6, 6, "#ffcf70cc");
  c.rect(51, 29, 6, 6, "#ffcf70cc");
  return c;
}

// =========================================================================
// 11. sprites/ui/sr-emblem.png (64x64): Transparent Celestial Star Crest
// =========================================================================
function makeUiEmblemCanvas() {
  const c = new Canvas(64, 64);
  const cx = 31.5;
  const cy = 31.5;

  c.shadedRing(cx, cy, 22, 26, "#a67f3d", "#ffe396", "#4f3915");
  c.shadedRing(cx, cy, 14.5, 17, "#286b94", "#8ceeff", "#12344d");
  c.line(31.5, 6, 31.5, 57, 2, "#b58d45");
  c.line(6, 31.5, 57, 31.5, 2, "#b58d45");

  // 8-point shattered star centerpiece
  c.poly([
    [cx, cy - 20], [cx + 5, cy - 5], [cx + 20, cy], [cx + 5, cy + 5],
    [cx, cy + 20], [cx - 5, cy + 5], [cx - 20, cy], [cx - 5, cy - 5]
  ], "#f5cf76");
  c.poly([
    [cx, cy - 15], [cx + 3.5, cy - 3.5], [cx + 15, cy], [cx + 3.5, cy + 3.5],
    [cx, cy + 15], [cx - 3.5, cy + 3.5], [cx - 15, cy], [cx - 3.5, cy - 3.5]
  ], "#fff3c4");
  c.facetedDiamond(cx, cy, 8, "#ffffff", "#8ceeff", "#3fa9e0", "#1a5c96");
  c.rect(30, 30, 4, 4, "#ffffff");

  // 4 cardinal elemental sparks
  c.diamond(31.5, 7, 4, "#ff7838");
  c.diamond(56, 31.5, 4, "#66dcff");
  c.diamond(31.5, 56, 4, "#6ee67c");
  c.diamond(7, 31.5, 4, "#c58cff");

  drawOutlineFromAlpha(c, "#0e1221", 1);
  return c;
}

// =========================================================================
// 12. icon.png (256x256): High-Detail Celestial-Atlas 6-Element Astrolabe
// =========================================================================
function makeIconCanvas() {
  const W = 256;
  const H = 256;
  const c = new Canvas(W, H);
  const cx = 127.5;
  const cy = 127.5;

  // Deep stepped celestial nebula gradient
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const t = Math.min(1, dist / 160);
      const grain = (hash2d(x >> 1, y >> 1, 99) - 0.5) * 0.04;
      const base = lerpColor("#253466", "#0b0f21", Math.pow(Math.max(0, Math.min(1, t + grain)), 1.15));
      c.set(x, y, base);
    }
  }

  // Deterministic pixel starfield & subtle constellation lines
  const stars = [
    [28, 34, 3, "#ffe49c"], [56, 22, 2, "#a8d2ff"], [214, 32, 3, "#ffe49c"],
    [232, 60, 2, "#9ec4ff"], [34, 206, 3, "#a8d2ff"], [224, 212, 3, "#ffe49c"],
    [192, 230, 2, "#9ec4ff"], [58, 226, 2, "#ffe49c"], [22, 118, 2, "#9ec4ff"],
    [234, 142, 2, "#a8d2ff"], [92, 24, 2, "#ffffff"], [168, 26, 2, "#ffffff"],
    [98, 232, 2, "#ffe49c"], [162, 232, 2, "#9ec4ff"], [44, 72, 2, "#8ceeff"],
    [212, 88, 2, "#ff9e5e"], [42, 172, 2, "#8ef08a"], [214, 174, 2, "#d19cff"]
  ];
  // Faint constellation web
  c.line(28, 34, 56, 22, 1, "#2f447888");
  c.line(56, 22, 92, 24, 1, "#2f447888");
  c.line(168, 26, 214, 32, 1, "#2f447888");
  c.line(214, 32, 232, 60, 1, "#2f447888");
  c.line(34, 206, 58, 226, 1, "#2f447888");
  c.line(192, 230, 224, 212, 1, "#2f447888");
  for (const [sx, sy, sz, scol] of stars) {
    c.rect(sx, sy, sz, sz, scol);
    if (sz >= 3) {
      c.set(sx - 1, sy + 1, "#ffffff88");
      c.set(sx + 3, sy + 1, "#ffffff88");
      c.set(sx + 1, sy - 1, "#ffffff88");
      c.set(sx + 1, sy + 3, "#ffffff88");
    }
  }

  // Engraved beveled outer brass frame with corner filigree brackets
  c.rectOutline(2, 2, 252, 252, 6, "#2c2218");
  c.rectOutline(6, 6, 244, 244, 6, "#8c6932");
  c.rectOutline(8, 8, 240, 240, 2, "#f2cf7e");
  c.rectOutline(14, 14, 228, 228, 2, "#4a381d");
  // Corner ornate brass L-brackets
  const cornerCoords = [[12, 12, 1, 1], [243, 12, -1, 1], [12, 243, 1, -1], [243, 243, -1, -1]];
  for (const [bx, by, sx, sy] of cornerCoords) {
    for (let k = 0; k < 24; k++) {
      c.rect(bx + sx * k - (sx < 0 ? 4 : 0), by - (sy < 0 ? 4 : 0), 4, 4, "#d4a855");
      c.rect(bx - (sx < 0 ? 4 : 0), by + sy * k - (sy < 0 ? 4 : 0), 4, 4, "#d4a855");
    }
    c.rivet(bx + sx * 6 - 1, by + sy * 6 - 1, "#2a1e10", "#ffe08c", "#ffffff");
  }

  // Astrolabe radial axes & golden/cyan orbital rings
  c.line(cx, 24, cx, 232, 3, "#2d3f6b");
  c.line(24, cy, 232, cy, 3, "#2d3f6b");
  c.line(48, 48, 208, 208, 2, "#24355c");
  c.line(208, 48, 48, 208, 2, "#24355c");

  // Outer engraved gold astrolabe ring with 24 degree ticks
  c.shadedRing(cx, cy, 84, 95, "#9c7435", "#fae096", "#4d3614");
  c.ring(cx, cy, 88.5, 90.5, "#fff1c2");
  for (let a = 0; a < 24; a++) {
    const rad = (a * Math.PI) / 12;
    const inner = a % 2 === 0 ? 84.5 : 86.5;
    c.line(
      cx + Math.cos(rad) * inner, cy + Math.sin(rad) * inner,
      cx + Math.cos(rad) * 94.5, cy + Math.sin(rad) * 94.5,
      a % 4 === 0 ? 2 : 1,
      "#291e10"
    );
  }
  // Inner starlight cyan ring
  c.shadedRing(cx, cy, 56, 63, "#25668f", "#8ceeff", "#12344d");
  c.ring(cx, cy, 58.8, 60.2, "#e0fbff");

  // 6 Orbiting Faceted Elemental Crystal Nodes on the Astrolabe Ring (hexagonal symmetry!)
  const nodes = [
    { deg: -90, glow: "#ff6d2d", tl: "#fff3c4", tr: "#ffb74d", bl: "#ff6d2d", br: "#bf360c" }, // Flame (Top)
    { deg: -30, glow: "#4fc3f7", tl: "#f0fdff", tr: "#80e5ff", bl: "#29b6f6", br: "#0277bd" }, // Frost (Top-Right)
    { deg: 30, glow: "#5ce6ff", tl: "#ffffff", tr: "#7ef5ff", bl: "#29b6f6", br: "#1565c0" },  // Storm (Bot-Right)
    { deg: 90, glow: "#66e074", tl: "#ebffdb", tr: "#8ef084", bl: "#43a047", br: "#1b5e20" },  // Vine (Bottom)
    { deg: 150, glow: "#c58cff", tl: "#fae8ff", tr: "#d59eff", bl: "#8e44ad", br: "#4a148c" }, // Rift (Bot-Left)
    { deg: 210, glow: "#f5d07a", tl: "#ffffff", tr: "#ffe596", bl: "#e0a943", br: "#8c5c16" }  // Astral (Top-Left)
  ];
  for (const nd of nodes) {
    const rad = (nd.deg * Math.PI) / 180;
    const nx = cx + Math.cos(rad) * 89.5;
    const ny = cy + Math.sin(rad) * 89.5;
    c.glowDisc(nx, ny, 24, nd.glow + "88", nd.glow + "00", true);
    c.octagon(nx, ny, 19, 6, "#14182b");
    c.shadedRing(nx, ny, 15, 18.5, "#9c7435", "#fce195", "#4f3714");
    c.facetedDiamond(nx, ny, 14, nd.tl, nd.tr, nd.bl, nd.br);
    c.rect(nx - 2, ny - 2, 4, 4, "#ffffff");
  }

  // Central Shattered Realms 8-point Star Crest & Fractured Sapphire-Gold Crystal
  c.glowDisc(cx, cy, 56, "#ffe69c55", "#3489c700", true);
  // Diagonal gold star rays
  c.poly([
    [cx - 34, cy - 34], [cx, cy - 12], [cx + 34, cy - 34], [cx + 12, cy],
    [cx + 34, cy + 34], [cx, cy + 12], [cx - 34, cy + 34], [cx - 12, cy]
  ], "#b8893c");
  // Cardinal grand star rays
  c.poly([
    [cx, cy - 52], [cx + 13, cy - 13], [cx + 52, cy], [cx + 13, cy + 13],
    [cx, cy + 52], [cx - 13, cy + 13], [cx - 52, cy], [cx - 13, cy - 13]
  ], "#f5cf76");
  c.poly([
    [cx, cy - 42], [cx + 9, cy - 9], [cx + 42, cy], [cx + 9, cy + 9],
    [cx, cy + 42], [cx - 9, cy + 9], [cx - 42, cy], [cx - 9, cy - 9]
  ], "#fff3c7");

  // Fractured sapphire-cyan heart crystal
  c.diamond(cx, cy, 27, "#161d38");
  c.facetedDiamond(cx, cy, 23, "#e8fbff", "#7ce2ff", "#2ca0db", "#144d82");
  // Subtle golden fracture crack across crystal
  c.line(cx - 14, cy - 8, cx - 2, cy - 1, 2.2, "#ffe596");
  c.line(cx - 2, cy - 1, cx + 13, cy + 9, 2.2, "#ffe596");
  c.line(cx - 2, cy - 1, cx + 7, cy - 12, 1.6, "#ffffff");
  c.disc(cx, cy, 6, "#ffffff");

  return c;
}

// =========================================================================
// 13. 6 Status Effect Icons (32x32 each in sprites/status/)
// =========================================================================
function makeStatusWildfireBurn() {
  const c = new Canvas(32, 32);
  c.glowDisc(15.5, 17, 13, "#ff6d2d88", "#ff3d0000", true);
  // Layered roaring flame silhouette
  c.poly([[16, 2], [23, 12], [26, 20], [21, 28], [11, 28], [6, 20], [9, 12]], "#d84315");
  c.poly([[16, 6], [21, 14], [23, 21], [19, 27], [13, 27], [9, 21], [11, 14]], "#ff8a2b");
  c.poly([[16, 11], [19, 17], [18, 25], [14, 25], [13, 17]], "#ffe57f");
  c.rect(15, 18, 3, 5, "#ffffff");
  // Rising ember sparks
  c.rect(8, 7, 2, 2, "#ffd54f");
  c.rect(23, 5, 2, 2, "#ffab40");
  drawOutlineFromAlpha(c, "#1f0e09", 1);
  return c;
}

function makeStatusFrostMarked() {
  const c = new Canvas(32, 32);
  const cx = 15.5, cy = 15.5;
  c.glowDisc(cx, cy, 13, "#4fc3f788", "#0277bd00", true);
  // 6-branch glacial crystal star
  for (let a = 0; a < 6; a++) {
    const rad = (a * Math.PI) / 3 - Math.PI / 2;
    const ex = cx + Math.cos(rad) * 12;
    const ey = cy + Math.sin(rad) * 12;
    c.line(cx, cy, ex, ey, 2.4, "#4fc3f7");
    c.line(cx, cy, ex, ey, 1.1, "#e8fbff");
    // Side barbs
    const mx = cx + Math.cos(rad) * 7.5;
    const my = cy + Math.sin(rad) * 7.5;
    c.line(mx, my, mx + Math.cos(rad + 0.7) * 4, my + Math.sin(rad + 0.7) * 4, 1.4, "#8ceeff");
    c.line(mx, my, mx + Math.cos(rad - 0.7) * 4, my + Math.sin(rad - 0.7) * 4, 1.4, "#8ceeff");
  }
  c.facetedDiamond(cx, cy, 5, "#ffffff", "#8ceeff", "#29b6f6", "#0277bd");
  drawOutlineFromAlpha(c, "#0c1c2b", 1);
  return c;
}

function makeStatusVineRooted() {
  const c = new Canvas(32, 32);
  const cx = 15.5, cy = 15.5;
  c.glowDisc(cx, cy, 12, "#43a04777", "#1b5e2000", true);
  // Braided briar snare ring
  c.shadedRing(cx, cy, 8, 12, "#2e7d32", "#7ef07a", "#143d18");
  c.line(7, 23, 24, 8, 3, "#3ea849");
  c.line(7, 23, 24, 8, 1.2, "#b7ff96");
  // Sharp thorns & leaf blades
  c.poly([[16, 2], [19, 8], [13, 8]], "#9af57a");
  c.poly([[29, 16], [23, 19], [23, 13]], "#7ae06c");
  c.poly([[16, 29], [19, 23], [13, 23]], "#56bf65");
  c.poly([[2, 16], [8, 19], [8, 13]], "#9af57a");
  c.disc(cx, cy, 4, "#1b4520");
  c.diamond(cx, cy, 3, "#c7ff9e");
  drawOutlineFromAlpha(c, "#0d1f10", 1);
  return c;
}

function makeStatusPermafrostShatter() {
  const c = new Canvas(32, 32);
  const cx = 15.5, cy = 15.5;
  c.glowDisc(cx, cy, 14, "#9ef0ff99", "#0088cc00", true);
  // Four explosive fractured crystal wedges bursting from center
  c.poly([[14, 3], [14, 13], [5, 13]], "#d9fbff");
  c.poly([[17, 3], [26, 13], [17, 13]], "#66dcff");
  c.poly([[14, 28], [5, 18], [14, 18]], "#38a8e0");
  c.poly([[17, 28], [17, 18], [26, 18]], "#1976b5");
  // Flying ice splinters
  c.poly([[4, 5], [9, 6], [6, 10]], "#ffffff");
  c.poly([[27, 5], [22, 6], [25, 10]], "#b8f4ff");
  c.poly([[4, 26], [9, 25], [6, 21]], "#80e5ff");
  c.poly([[27, 26], [22, 25], [25, 21]], "#4fc3f7");
  // Bright shatter shock fissure
  c.rect(14, 14, 4, 4, "#ffffff");
  drawOutlineFromAlpha(c, "#0c1929", 1);
  return c;
}

function makeStatusElectrifiedMist() {
  const c = new Canvas(32, 32);
  // Soft conductive mist cloud at base
  c.glowDisc(11, 20, 8, "#5ce6ffaa", "#1976d200", true);
  c.glowDisc(21, 21, 8, "#8ceeffaa", "#1976d200", true);
  c.disc(11, 21, 5.5, "#3a8fc7");
  c.disc(21, 21, 5.5, "#2d7ab0");
  c.disc(16, 19, 6.5, "#66d4ff");
  // Crisp high-voltage lightning bolt piercing down
  c.poly([[18, 2], [9, 15], [15, 15], [12, 29], [23, 14], [17, 14]], "#ffe875");
  c.poly([[17, 5], [11, 14], [16, 14], [14, 25], [20, 15], [16, 15]], "#ffffff");
  // Static sparks
  c.rect(5, 10, 2, 2, "#8ceeff");
  c.rect(25, 8, 2, 2, "#ffe875");
  drawOutlineFromAlpha(c, "#0d1626", 1);
  return c;
}

function makeStatusAstralVulnerable() {
  const c = new Canvas(32, 32);
  const cx = 15.5, cy = 15.5;
  c.glowDisc(cx, cy, 13, "#f5d07a99", "#8c5c1600", true);
  // Celestial target reticle ring
  c.shadedRing(cx, cy, 9.5, 12.2, "#b88a3d", "#fff0b5", "#5c4115");
  // Reticle crosshairs
  c.rect(15, 2, 2, 28, "#ffe494");
  c.rect(2, 15, 28, 2, "#ffe494");
  // Fractured gold-sapphire vulnerable mark
  c.facetedDiamond(cx, cy, 7.5, "#ffffff", "#ffe28a", "#7ce2ff", "#d49a35");
  c.rect(14, 14, 4, 4, "#ffffff");
  drawOutlineFromAlpha(c, "#1a1426", 1);
  return c;
}

function makeTurretPreview(baseFn, headFn, heatFn) {
  return () => {
    const out = new Canvas(64, 64);
    out.composite(baseFn(), 0, 0, false);
    out.composite(headFn(), 0, 0, false);
    // Subtle 35% ambient glow so the build icon gleams
    const heat = heatFn();
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const p = heat.get(x, y);
        if (p[3] > 0) {
          out.addGlow(x, y, [p[0], p[1], p[2], Math.round(p[3] * 0.35)]);
        }
      }
    }
    return out;
  };
}

const flameBase = () => makeTurretBase("#ff7a3d", "#d4a14c", "#2d211c", "#4d3930", "#7a5b4c", 11);
const frostBase = () => makeTurretBase("#66dcff", "#b89f69", "#1f2b3b", "#3a506b", "#6384ab", 22);
const vineBase = () => makeTurretBase("#63d973", "#c49c52", "#202b1e", "#3a4f34", "#5c7a52", 33);
const riftBase = () => makeTurretBase("#c58cff", "#c79e54", "#1f192e", "#3a2f54", "#5e4e85", 44);
const stormBase = () => makeTurretBase("#5ce6ff", "#d48d46", "#1a2538", "#314769", "#5574a3", 55);
const astralBase = () => makeTurretBase("#f5d07a", "#e6bc65", "#171c30", "#2c365c", "#506199", 66);

// =========================================================================
// Exported Asset Table (38 deterministic PNG assets)
// =========================================================================
export const ASSET_BUILDERS = [
  { rel: "icon.png", w: 256, h: 256, build: makeIconCanvas },
  { rel: "sprites/ui/sr-emblem.png", w: 64, h: 64, build: makeUiEmblemCanvas },

  // 6 Elemental Turrets (head + stationary base + firing heat + composite preview)
  { rel: "sprites/blocks/sr-flame-pylon.png", w: 64, h: 64, build: makeFlamePylonCanvas },
  { rel: "sprites/blocks/sr-flame-pylon-base.png", w: 64, h: 64, build: flameBase },
  { rel: "sprites/blocks/sr-flame-pylon-heat.png", w: 64, h: 64, build: makeFlamePylonHeatCanvas },
  { rel: "sprites/blocks/sr-flame-pylon-preview.png", w: 64, h: 64, build: makeTurretPreview(flameBase, makeFlamePylonCanvas, makeFlamePylonHeatCanvas) },

  { rel: "sprites/blocks/sr-frost-obelisk.png", w: 64, h: 64, build: makeFrostObeliskCanvas },
  { rel: "sprites/blocks/sr-frost-obelisk-base.png", w: 64, h: 64, build: frostBase },
  { rel: "sprites/blocks/sr-frost-obelisk-heat.png", w: 64, h: 64, build: makeFrostObeliskHeatCanvas },
  { rel: "sprites/blocks/sr-frost-obelisk-preview.png", w: 64, h: 64, build: makeTurretPreview(frostBase, makeFrostObeliskCanvas, makeFrostObeliskHeatCanvas) },

  { rel: "sprites/blocks/sr-vine-snare.png", w: 64, h: 64, build: makeVineSnareCanvas },
  { rel: "sprites/blocks/sr-vine-snare-base.png", w: 64, h: 64, build: vineBase },
  { rel: "sprites/blocks/sr-vine-snare-heat.png", w: 64, h: 64, build: makeVineSnareHeatCanvas },
  { rel: "sprites/blocks/sr-vine-snare-preview.png", w: 64, h: 64, build: makeTurretPreview(vineBase, makeVineSnareCanvas, makeVineSnareHeatCanvas) },

  { rel: "sprites/blocks/sr-rift-repulsor.png", w: 64, h: 64, build: makeRiftRepulsorCanvas },
  { rel: "sprites/blocks/sr-rift-repulsor-base.png", w: 64, h: 64, build: riftBase },
  { rel: "sprites/blocks/sr-rift-repulsor-heat.png", w: 64, h: 64, build: makeRiftRepulsorHeatCanvas },
  { rel: "sprites/blocks/sr-rift-repulsor-preview.png", w: 64, h: 64, build: makeTurretPreview(riftBase, makeRiftRepulsorCanvas, makeRiftRepulsorHeatCanvas) },

  { rel: "sprites/blocks/sr-storm-capacitor.png", w: 64, h: 64, build: makeStormCapacitorCanvas },
  { rel: "sprites/blocks/sr-storm-capacitor-base.png", w: 64, h: 64, build: stormBase },
  { rel: "sprites/blocks/sr-storm-capacitor-heat.png", w: 64, h: 64, build: makeStormCapacitorHeatCanvas },
  { rel: "sprites/blocks/sr-storm-capacitor-preview.png", w: 64, h: 64, build: makeTurretPreview(stormBase, makeStormCapacitorCanvas, makeStormCapacitorHeatCanvas) },

  { rel: "sprites/blocks/sr-astral-prism.png", w: 64, h: 64, build: makeAstralPrismCanvas },
  { rel: "sprites/blocks/sr-astral-prism-base.png", w: 64, h: 64, build: astralBase },
  { rel: "sprites/blocks/sr-astral-prism-heat.png", w: 64, h: 64, build: makeAstralPrismHeatCanvas },
  { rel: "sprites/blocks/sr-astral-prism-preview.png", w: 64, h: 64, build: makeTurretPreview(astralBase, makeAstralPrismCanvas, makeAstralPrismHeatCanvas) },

  // 4 Defense / Tactical Blocks
  { rel: "sprites/blocks/sr-bastion-wall.png", w: 64, h: 64, build: makeBastionWallCanvas },
  { rel: "sprites/blocks/sr-star-conduit.png", w: 64, h: 64, build: makeStarConduitCanvas },
  { rel: "sprites/blocks/sr-cryo-mender.png", w: 64, h: 64, build: makeCryoMenderCanvas },
  { rel: "sprites/blocks/sr-cryo-mender-top.png", w: 64, h: 64, build: makeCryoMenderTopCanvas },
  { rel: "sprites/blocks/sr-tectonic-pylon.png", w: 64, h: 64, build: makeTectonicPylonCanvas },
  { rel: "sprites/blocks/sr-tectonic-pylon-heat.png", w: 64, h: 64, build: makeTectonicPylonHeatCanvas },

  // 6 Status Effect Icons (32x32)
  { rel: "sprites/status/sr-wildfire-burn.png", w: 32, h: 32, build: makeStatusWildfireBurn },
  { rel: "sprites/status/sr-frost-marked.png", w: 32, h: 32, build: makeStatusFrostMarked },
  { rel: "sprites/status/sr-vine-rooted.png", w: 32, h: 32, build: makeStatusVineRooted },
  { rel: "sprites/status/sr-permafrost-shatter.png", w: 32, h: 32, build: makeStatusPermafrostShatter },
  { rel: "sprites/status/sr-electrified-mist.png", w: 32, h: 32, build: makeStatusElectrifiedMist },
  { rel: "sprites/status/sr-astral-vulnerable.png", w: 32, h: 32, build: makeStatusAstralVulnerable }
];

function runCli() {
  const checkMode = process.argv.indexOf("--check") !== -1;
  let failed = false;

  for (let i = 0; i < ASSET_BUILDERS.length; i++) {
    const item = ASSET_BUILDERS[i];
    const fullPath = path.join(ROOT, item.rel);
    const canvas = item.build();
    const expected = encodePng(item.w, item.h, canvas.buf);

    if (checkMode) {
      if (!fs.existsSync(fullPath)) {
        console.error("[FAIL] Missing asset:", item.rel);
        failed = true;
        continue;
      }
      const actual = fs.readFileSync(fullPath);
      if (!actual.equals(expected)) {
        console.error("[FAIL] Asset mismatch (non-deterministic or stale):", item.rel);
        failed = true;
        continue;
      }
      console.log("[OK] Verified asset:", item.rel, `(${item.w}x${item.h}, ${expected.length} bytes)`);
    } else {
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, expected);
      console.log("[GEN] Wrote asset:", item.rel, `(${item.w}x${item.h}, ${expected.length} bytes)`);
    }
  }

  if (failed) {
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runCli();
}
