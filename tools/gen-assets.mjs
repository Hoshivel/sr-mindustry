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

function crc32(buf) {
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

function encodePng(width, height, rgba) {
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

function hex(c) {
  const s = c.replace("#", "");
  const r = parseInt(s.slice(0, 2), 16);
  const g = parseInt(s.slice(2, 4), 16);
  const b = parseInt(s.slice(4, 6), 16);
  const a = s.length >= 8 ? parseInt(s.slice(6, 8), 16) : 255;
  return [r, g, b, a];
}

class Canvas {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.buf = Buffer.alloc(w * h * 4);
  }

  set(x, y, color) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return;
    const c = Array.isArray(color) ? color : hex(color);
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

  diamond(cx, cy, r, color) {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if (Math.abs(x - cx) + Math.abs(y - cy) <= r) {
          this.set(x, y, color);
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

  line(x0, y0, x1, y1, width, color) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const steps = Math.max(Math.abs(dx), Math.abs(dy)) * 2;
    if (steps === 0) {
      this.disc(x0, y0, width / 2, color);
      return;
    }
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = x0 + dx * t;
      const y = y0 + dy * t;
      this.disc(x, y, width / 2, color);
    }
  }

  // Pixel-grid upscale helper for crisp 32x32 or 16x16 art on 64x64 / 128x128 canvases
  px(x, y, scale, color) {
    this.rect(x * scale, y * scale, scale, scale, color);
  }
}

function drawOutlineFromAlpha(canvas, outlineHex) {
  const src = Buffer.from(canvas.buf);
  const w = canvas.w;
  const h = canvas.h;
  const c = hex(outlineHex);
  const isOpaque = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    return src[(y * w + x) * 4 + 3] > 20;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (isOpaque(x, y)) continue;
      if (isOpaque(x - 1, y) || isOpaque(x + 1, y) || isOpaque(x, y - 1) || isOpaque(x, y + 1)) {
        const i = (y * w + x) * 4;
        canvas.buf[i] = c[0];
        canvas.buf[i + 1] = c[1];
        canvas.buf[i + 2] = c[2];
        canvas.buf[i + 3] = c[3];
      }
    }
  }
}

// 128x128 Mod Icon: Shattered Realms Elemental Astrolabe emblem
function makeIcon() {
  const c = new Canvas(128, 128);
  const cx = 63.5;
  const cy = 63.5;

  // Background deep celestial gradient (stepped bands for crisp pixel feel)
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 28) c.set(x, y, "#24305a");
      else if (dist < 46) c.set(x, y, "#1b2444");
      else if (dist < 64) c.set(x, y, "#141a33");
      else c.set(x, y, "#0e1224");
    }
  }

  // Deterministic subtle starfield
  const stars = [
    [14, 16], [28, 10], [104, 18], [116, 30], [18, 96],
    [108, 106], [92, 114], [30, 112], [12, 54], [116, 70],
    [48, 16], [82, 14], [52, 114], [76, 116]
  ];
  for (let i = 0; i < stars.length; i++) {
    const [sx, sy] = stars[i];
    c.rect(sx, sy, 2, 2, i % 3 === 0 ? "#ffe39a" : "#9ec4ff");
  }

  // Outer brass bezel frame
  c.rectOutline(2, 2, 124, 124, 4, "#4a3c2f");
  c.rectOutline(6, 6, 116, 116, 2, "#c89f5d");

  // Astrolabe rings
  c.ring(cx, cy, 42, 47, "#8d6b38");
  c.ring(cx, cy, 44, 45.5, "#e6be78");
  c.ring(cx, cy, 29, 32, "#3c6e8f");
  c.ring(cx, cy, 29.8, 31.2, "#7bd4ff");

  // Crosshair axes
  c.rect(62, 16, 4, 96, "#3a4d78");
  c.rect(16, 62, 96, 4, "#3a4d78");

  // Four elemental shards around the core (Top: Flame, Right: Frost, Bottom: Vine, Left: Rift)
  // Flame (Top)
  c.diamond(63.5, 21, 10, "#ff5722");
  c.diamond(63.5, 21, 6, "#ffb74d");
  c.diamond(63.5, 21, 3, "#fff3c4");

  // Frost (Right)
  c.diamond(106, 63.5, 10, "#1994d6");
  c.diamond(106, 63.5, 6, "#66e0ff");
  c.diamond(106, 63.5, 3, "#e6fbff");

  // Vine (Bottom)
  c.diamond(63.5, 106, 10, "#2f8a48");
  c.diamond(63.5, 106, 6, "#6ee67c");
  c.diamond(63.5, 106, 3, "#d9ffcf");

  // Rift (Left)
  c.diamond(21, 63.5, 10, "#7536bd");
  c.diamond(21, 63.5, 6, "#b980ff");
  c.diamond(21, 63.5, 3, "#f4e6ff");

  // Central shattered star crystal
  c.diamond(cx, cy, 20, "#2c1e4a");
  c.diamond(cx, cy, 17, "#f0c167");
  c.diamond(cx, cy, 13, "#fff1c2");
  c.diamond(cx, cy, 7, "#6cd7ff");
  c.rect(61, 61, 6, 6, "#ffffff");

  // Diagonal hairline glint
  c.line(42, 42, 85, 85, 2, "#f0c16788");
  c.line(85, 42, 42, 85, 2, "#7bd4ff88");

  return encodePng(128, 128, c.buf);
}

// 64x64 Turret: Flame Pylon (facing UP -Y)
function makeFlamePylon() {
  const c = new Canvas(64, 64);
  const cx = 31.5;
  const cy = 33.5;

  // Heavy bronze-iron octagonal turret chassis
  c.octagon(cx, cy, 21, 8, "#3e2b24");
  c.octagon(cx, cy, 19, 7, "#614232");
  c.octagon(cx, cy, 16, 6, "#855b40");

  // Shoulder armor vents
  c.rect(11, 25, 8, 16, "#4d352a");
  c.rect(45, 25, 8, 16, "#4d352a");
  c.rect(13, 27, 4, 12, "#ff6d2d");
  c.rect(47, 27, 4, 12, "#ff6d2d");
  c.rect(14, 29, 2, 8, "#ffd54f");
  c.rect(48, 29, 2, 8, "#ffd54f");

  // Twin flame barrel pointing UP
  c.rect(20, 6, 9, 26, "#4f372d");
  c.rect(35, 6, 9, 26, "#4f372d");
  c.rect(22, 7, 5, 22, "#78533f");
  c.rect(37, 7, 5, 22, "#78533f");
  // Muzzle brass caps
  c.rect(19, 4, 11, 5, "#b58547");
  c.rect(34, 4, 11, 5, "#b58547");
  c.rect(21, 4, 7, 3, "#ff9100");
  c.rect(36, 4, 7, 3, "#ff9100");

  // Glowing ember reactor core
  c.disc(cx, cy, 11, "#2a1914");
  c.disc(cx, cy, 9, "#e64a19");
  c.disc(cx, cy, 6.5, "#ff9800");
  c.diamond(cx, cy, 4.5, "#fff176");
  c.rect(30, 32, 4, 4, "#ffffff");

  // Rear cooling plate
  c.rect(22, 47, 20, 7, "#4d352a");
  c.rect(24, 49, 16, 3, "#a87c4b");

  drawOutlineFromAlpha(c, "#1a110e");
  return encodePng(64, 64, c.buf);
}

// 64x64 Turret: Frost Obelisk (facing UP -Y)
function makeFrostObelisk() {
  const c = new Canvas(64, 64);
  const cx = 31.5;
  const cy = 34.5;

  // Slate-steel hexagonal/octagonal base
  c.octagon(cx, cy, 20, 9, "#2d3b4c");
  c.octagon(cx, cy, 18, 8, "#455a73");
  c.octagon(cx, cy, 15, 7, "#64809e");

  // Lateral stabilizer fins
  c.rect(10, 27, 9, 14, "#354a61");
  c.rect(45, 27, 9, 14, "#354a61");
  c.rect(12, 29, 5, 10, "#4fc3f7");
  c.rect(47, 29, 5, 10, "#4fc3f7");

  // Faceted obelisk prism barrel pointing UP
  for (let y = 5; y <= 34; y++) {
    const halfW = y < 14 ? Math.max(2, Math.floor((y - 3) * 0.85)) : 9;
    c.rect(32 - halfW, y, halfW * 2, 1, "#2a7cb5");
    c.rect(32 - halfW + 1, y, Math.max(1, halfW - 1), 1, "#7ae2ff");
    c.rect(32, y, Math.max(1, halfW - 1), 1, "#3ba8e0");
  }
  // Sharp specular crystal edge
  c.rect(31, 6, 2, 26, "#e8fbff");

  // Core frost rune ring
  c.ring(cx, cy, 8, 12, "#243547");
  c.disc(cx, cy, 8.5, "#1976a8");
  c.diamond(cx, cy, 7, "#7be6ff");
  c.diamond(cx, cy, 3.5, "#f0fdff");

  // Rear crystal counterweight
  c.rect(25, 48, 14, 6, "#2c4157");
  c.rect(27, 49, 10, 3, "#9be8ff");

  drawOutlineFromAlpha(c, "#111b26");
  return encodePng(64, 64, c.buf);
}

// 64x64 Turret: Vine Snare (facing UP -Y)
function makeVineSnare() {
  const c = new Canvas(64, 64);
  const cx = 31.5;
  const cy = 34.5;

  // Dark mossy bronze base
  c.octagon(cx, cy, 20, 8, "#293324");
  c.octagon(cx, cy, 18, 7, "#405236");
  c.octagon(cx, cy, 15, 6, "#576f45");

  // Tangled vine arms curling around the chassis
  c.line(16, 46, 12, 28, 5, "#2b6e37");
  c.line(48, 46, 52, 28, 5, "#2b6e37");
  c.line(12, 28, 22, 18, 4, "#4eb85f");
  c.line(52, 28, 42, 18, 4, "#4eb85f");
  c.rect(10, 26, 4, 4, "#8be878");
  c.rect(50, 26, 4, 4, "#8be878");

  // Central spore emitter barrel pointing UP
  c.rect(24, 10, 16, 22, "#394d30");
  c.rect(26, 11, 12, 19, "#4e7844");
  // Flared petal nozzle
  c.rect(19, 5, 26, 8, "#2f6b3a");
  c.rect(21, 6, 22, 6, "#5ec96d");
  c.rect(26, 5, 12, 5, "#c2ff9e");
  c.rect(29, 6, 6, 3, "#f2ffe0");

  // Thorny spore pod core
  c.disc(cx, cy, 10, "#1d3821");
  c.disc(cx, cy, 8, "#3e9c50");
  c.disc(cx, cy, 5, "#87eb78");
  c.rect(30, 32, 4, 4, "#eaffd1");

  // Leaf accents at base corners
  c.diamond(19, 45, 4, "#6fd669");
  c.diamond(45, 45, 4, "#6fd669");

  drawOutlineFromAlpha(c, "#101c12");
  return encodePng(64, 64, c.buf);
}

// 64x64 Turret: Rift Repulsor (facing UP -Y)
function makeRiftRepulsor() {
  const c = new Canvas(64, 64);
  const cx = 31.5;
  const cy = 35.5;

  // Heavy titanium-obsidian base
  c.octagon(cx, cy, 21, 8, "#262036");
  c.octagon(cx, cy, 19, 7, "#3d3354");
  c.octagon(cx, cy, 15, 6, "#574878");

  // Twin side coil pylons
  c.rect(10, 18, 9, 26, "#312847");
  c.rect(45, 18, 9, 26, "#312847");
  c.rect(12, 20, 5, 22, "#7e46c4");
  c.rect(47, 20, 5, 22, "#7e46c4");
  c.rect(13, 22, 3, 4, "#e2baff");
  c.rect(13, 30, 3, 4, "#e2baff");
  c.rect(48, 22, 3, 4, "#e2baff");
  c.rect(48, 30, 3, 4, "#e2baff");

  // Wide astral repulsor emitter dish facing UP
  c.rect(16, 8, 32, 10, "#443663");
  c.rect(18, 6, 28, 8, "#8c52db");
  c.rect(20, 6, 24, 4, "#d39bff");
  c.rect(24, 6, 16, 2, "#fff0ff");

  // Energy prongs
  c.rect(23, 14, 4, 16, "#2c2440");
  c.rect(37, 14, 4, 16, "#2c2440");
  c.rect(29, 12, 6, 16, "#b47aff");

  // Gravity core
  c.disc(cx, cy, 10.5, "#1a112b");
  c.ring(cx, cy, 7.5, 10, "#9c5ee8");
  c.disc(cx, cy, 6.5, "#c78aff");
  c.diamond(cx, cy, 4, "#ffffff");

  // Base brace
  c.rect(21, 49, 22, 6, "#2e2642");
  c.rect(24, 50, 16, 3, "#a876f0");

  drawOutlineFromAlpha(c, "#110b1c");
  return encodePng(64, 64, c.buf);
}

// 64x64 Block: Bastion Wall (2x2 high-HP laser-absorbing maze wall)
function makeBastionWall() {
  const c = new Canvas(64, 64);

  // Outer dark bevel
  c.rect(2, 2, 60, 60, "#232836");
  // Main titanium-slate plate
  c.rect(4, 4, 56, 56, "#49546e");
  // Top-left bevel highlight
  c.rect(4, 4, 56, 4, "#7485a8");
  c.rect(4, 4, 4, 56, "#667696");
  // Bottom-right bevel shadow
  c.rect(4, 56, 56, 4, "#2f364a");
  c.rect(56, 4, 4, 56, "#343d52");

  // Recessed quadrant armor panels
  c.rectOutline(10, 10, 44, 44, 2, "#2f374a");
  c.rect(12, 12, 40, 40, "#3b455c");

  // Cross reinforcing ribs
  c.rect(28, 8, 8, 48, "#566380");
  c.rect(8, 28, 48, 8, "#566380");
  c.rect(30, 8, 4, 48, "#7787ab");
  c.rect(8, 30, 48, 4, "#7787ab");

  // Corner armor rivets
  const rivets = [[15, 15], [46, 15], [15, 46], [46, 46]];
  for (let i = 0; i < rivets.length; i++) {
    const [rx, ry] = rivets[i];
    c.rect(rx, ry, 4, 4, "#252b3b");
    c.rect(rx + 1, ry + 1, 2, 2, "#c8a363");
  }

  // Central astral resonance diamond socket (Rift+Wall anchor)
  c.diamond(31.5, 31.5, 11, "#252a3d");
  c.diamond(31.5, 31.5, 8.5, "#b38748");
  c.diamond(31.5, 31.5, 5.5, "#6b4ca3");
  c.diamond(31.5, 31.5, 2.5, "#d8b8ff");

  drawOutlineFromAlpha(c, "#11141c");
  return encodePng(64, 64, c.buf);
}

// 64x64 Block: Star Conduit (2x2 Astrolabe beacon relay)
function makeStarConduit() {
  const c = new Canvas(64, 64);
  const cx = 31.5;
  const cy = 31.5;

  // Square obsidian pedestal
  c.rect(3, 3, 58, 58, "#1b2136");
  c.rect(6, 6, 52, 52, "#283252");
  c.rectOutline(6, 6, 52, 52, 3, "#a88246");
  c.rectOutline(9, 9, 46, 46, 1, "#ebd08a");

  // Corner elemental rune gems
  c.rect(11, 11, 6, 6, "#ff7838"); // flame
  c.rect(47, 11, 6, 6, "#54d8ff"); // frost
  c.rect(11, 47, 6, 6, "#66e074"); // vine
  c.rect(47, 47, 6, 6, "#b97aff"); // rift

  // Astrolabe concentric rings
  c.ring(cx, cy, 17, 21, "#856632");
  c.ring(cx, cy, 18.2, 19.8, "#f0cd7d");
  c.ring(cx, cy, 11, 14, "#2c6d91");
  c.ring(cx, cy, 11.8, 13.2, "#87e7ff");

  // Axes
  c.rect(30, 11, 4, 42, "#51618a");
  c.rect(11, 30, 42, 4, "#51618a");

  // Radiant central star beacon
  c.diamond(cx, cy, 9, "#f5cf76");
  c.diamond(cx, cy, 6, "#7ce2ff");
  c.rect(29, 29, 6, 6, "#ffffff");

  drawOutlineFromAlpha(c, "#0c101d");
  return encodePng(64, 64, c.buf);
}

const ASSETS = [
  { rel: "icon.png", gen: makeIcon },
  { rel: "sprites/blocks/sr-flame-pylon.png", gen: makeFlamePylon },
  { rel: "sprites/blocks/sr-frost-obelisk.png", gen: makeFrostObelisk },
  { rel: "sprites/blocks/sr-vine-snare.png", gen: makeVineSnare },
  { rel: "sprites/blocks/sr-rift-repulsor.png", gen: makeRiftRepulsor },
  { rel: "sprites/blocks/sr-bastion-wall.png", gen: makeBastionWall },
  { rel: "sprites/blocks/sr-star-conduit.png", gen: makeStarConduit }
];

const checkMode = process.argv.indexOf("--check") !== -1;

let failed = false;
for (let i = 0; i < ASSETS.length; i++) {
  const item = ASSETS[i];
  const fullPath = path.join(ROOT, item.rel);
  const expected = item.gen();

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
    console.log("[OK] Verified asset:", item.rel, `(${expected.length} bytes)`);
  } else {
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, expected);
    console.log("[GEN] Wrote asset:", item.rel, `(${expected.length} bytes)`);
  }
}

if (failed) {
  process.exit(1);
}
