import fs from "node:fs";
import path from "node:path";
import { ASSET_BUILDERS, Canvas, encodePng } from "./gen-assets.mjs";

// Compact 5x7 pixel bitmap font for clean crisp labels (no external deps)
const FONT_5X7 = {
  " ": [0, 0, 0, 0, 0, 0, 0],
  "-": [0, 0, 0, 31, 0, 0, 0],
  ".": [0, 0, 0, 0, 0, 12, 12],
  ":": [0, 12, 12, 0, 12, 12, 0],
  "/": [1, 2, 2, 4, 8, 8, 16],
  "+": [0, 4, 4, 31, 4, 4, 0],
  "(": [2, 4, 8, 8, 8, 4, 2],
  ")": [8, 4, 2, 2, 2, 4, 8],
  "&": [12, 18, 20, 8, 21, 18, 13],
  ">": [16, 8, 4, 2, 4, 8, 16],
  "0": [14, 17, 19, 21, 25, 17, 14],
  "1": [4, 12, 4, 4, 4, 4, 14],
  "2": [14, 17, 1, 2, 4, 8, 31],
  "3": [31, 2, 4, 2, 1, 17, 14],
  "4": [2, 6, 10, 18, 31, 2, 2],
  "5": [31, 16, 30, 1, 1, 17, 14],
  "6": [6, 8, 16, 30, 17, 17, 14],
  "7": [31, 1, 2, 4, 8, 8, 8],
  "8": [14, 17, 17, 14, 17, 17, 14],
  "9": [14, 17, 17, 15, 1, 2, 12],
  "A": [14, 17, 17, 31, 17, 17, 17],
  "B": [30, 17, 17, 30, 17, 17, 30],
  "C": [14, 17, 16, 16, 16, 17, 14],
  "D": [28, 18, 17, 17, 17, 18, 28],
  "E": [31, 16, 16, 30, 16, 16, 31],
  "F": [31, 16, 16, 30, 16, 16, 16],
  "G": [14, 17, 16, 23, 17, 17, 15],
  "H": [17, 17, 17, 31, 17, 17, 17],
  "I": [14, 4, 4, 4, 4, 4, 14],
  "J": [7, 2, 2, 2, 2, 18, 12],
  "K": [17, 18, 20, 24, 20, 18, 17],
  "L": [16, 16, 16, 16, 16, 16, 31],
  "M": [17, 27, 21, 21, 17, 17, 17],
  "N": [17, 17, 25, 21, 19, 17, 17],
  "O": [14, 17, 17, 17, 17, 17, 14],
  "P": [30, 17, 17, 30, 16, 16, 16],
  "Q": [14, 17, 17, 17, 21, 18, 13],
  "R": [30, 17, 17, 30, 20, 18, 17],
  "S": [15, 16, 16, 14, 1, 1, 30],
  "T": [31, 4, 4, 4, 4, 4, 4],
  "U": [17, 17, 17, 17, 17, 17, 14],
  "V": [17, 17, 17, 17, 17, 10, 4],
  "W": [17, 17, 17, 21, 21, 27, 17],
  "X": [17, 17, 10, 4, 10, 17, 17],
  "Y": [17, 17, 10, 4, 4, 4, 4],
  "Z": [31, 1, 2, 4, 8, 16, 31]
};

function drawText(canvas, text, x, y, scale, color) {
  const s = String(text).toUpperCase();
  let cx = x;
  for (let i = 0; i < s.length; i++) {
    const glyph = FONT_5X7[s[i]] || FONT_5X7[" "];
    for (let row = 0; row < 7; row++) {
      const bits = glyph[row];
      for (let col = 0; col < 5; col++) {
        if ((bits & (1 << (4 - col))) !== 0) {
          canvas.rect(cx + col * scale, y + row * scale, scale, scale, color);
        }
      }
    }
    cx += 6 * scale;
  }
}

function getBuilder(rel) {
  const item = ASSET_BUILDERS.find((a) => a.rel === rel);
  if (!item) throw new Error(`Missing builder: ${rel}`);
  return item.build();
}

function compositeTurret(id) {
  const out = new Canvas(64, 64);
  out.composite(getBuilder(`sprites/blocks/${id}-base.png`), 0, 0, false);
  out.composite(getBuilder(`sprites/blocks/${id}.png`), 0, 0, false);
  const heat = getBuilder(`sprites/blocks/${id}-heat.png`);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const p = heat.get(x, y);
      if (p[3] > 0) {
        out.addGlow(x, y, [p[0], p[1], p[2], Math.round(p[3] * 0.42)]);
      }
    }
  }
  return out;
}

function compositeCryoMender() {
  const out = new Canvas(64, 64);
  out.composite(getBuilder("sprites/blocks/sr-cryo-mender.png"), 0, 0, false);
  // Subtle tinted top glow preview
  const top = getBuilder("sprites/blocks/sr-cryo-mender-top.png");
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const c = top.get(x, y);
      if (c[3] > 0) {
        out.addGlow(x, y, [Math.round(c[0] * 0.3), Math.round(c[1] * 0.7), Math.round(c[2] * 0.85), Math.round(c[3] * 0.45)]);
      }
    }
  }
  return out;
}

function compositeTectonicPylon() {
  const out = new Canvas(64, 64);
  out.composite(getBuilder("sprites/blocks/sr-tectonic-pylon.png"), 0, 0, false);
  out.composite(getBuilder("sprites/blocks/sr-tectonic-pylon-heat.png"), 0, 0, true);
  return out;
}

function renderShowcaseSheet() {
  const W = 1280;
  const H = 720;
  const sheet = new Canvas(W, H);

  // Celestial-Atlas dark blueprint background with subtle grid
  sheet.rect(0, 0, W, H, "#0e1324");
  for (let x = 0; x < W; x += 32) {
    sheet.rect(x, 0, 1, H, "#161f3b");
  }
  for (let y = 0; y < H; y += 32) {
    sheet.rect(0, y, W, 1, "#161f3b");
  }
  // Ornate Celestial-Atlas gold frame
  sheet.rectOutline(10, 10, W - 20, H - 20, 3, "#8f6c34");
  sheet.rectOutline(14, 14, W - 28, H - 28, 1, "#f0cd7d");

  // Header bar
  sheet.rect(20, 20, W - 40, 68, "#141c36");
  sheet.rectOutline(20, 20, W - 40, 68, 2, "#b38a46");
  const emblem = getBuilder("sprites/ui/sr-emblem.png");
  sheet.blitScaled(emblem, 32, 22, 1, false);
  drawText(sheet, "SHATTERED REALMS: ELEMENTAL MAZE TD V1.0.0", 112, 34, 3, "#f5d07a");
  drawText(sheet, "MINDUSTRY V7/V8 SPRITE SHOWCASE - 6 TURRETS + 4 DEFENSE BLOCKS + 256PX ICON", 112, 62, 2, "#8ce0ff");

  // Left Feature Panel: 256x256 Icon + 64x64 UI Emblem
  sheet.rect(24, 104, 304, 590, "#131b33");
  sheet.rectOutline(24, 104, 304, 590, 2, "#4c5f94");
  drawText(sheet, "MOD ICON (256X256)", 68, 120, 2, "#f5d07a");
  const icon = getBuilder("icon.png");
  sheet.rectOutline(46, 146, 260, 260, 2, "#d4a855");
  sheet.composite(icon, 48, 148, false);

  drawText(sheet, "EMBLEM", 50, 424, 2, "#8ce0ff");
  sheet.rect(38, 448, 100, 100, "#0d1324");
  sheet.rectOutline(38, 448, 100, 100, 2, "#5c74ad");
  sheet.blitScaled(emblem, 56, 466, 1, false);

  drawText(sheet, "6 STATUSES", 170, 424, 2, "#f5d07a");
  const statuses = [
    "sr-wildfire-burn",
    "sr-frost-marked",
    "sr-vine-rooted",
    "sr-permafrost-shatter",
    "sr-electrified-mist",
    "sr-astral-vulnerable"
  ];
  for (let si = 0; si < statuses.length; si++) {
    const sc = si % 3;
    const sr = Math.floor(si / 3);
    const sx = 154 + sc * 52;
    const sy = 450 + sr * 52;
    sheet.rect(sx, sy, 46, 46, "#0d1324");
    sheet.rectOutline(sx, sy, 46, 46, 1, "#4c5f94");
    const stSpr = getBuilder(`sprites/status/${statuses[si]}.png`);
    sheet.composite(stSpr, sx + 7, sy + 7, false);
  }
  drawText(sheet, "6 TURRETS + 4 BLOCKS", 46, 578, 2, "#d8e4ff");
  drawText(sheet, "6 ELEMENTAL CHAINS", 54, 606, 2, "#f5d07a");
  drawText(sheet, "5 HEROES / 8 TRIALS", 50, 634, 2, "#8ce0ff");
  drawText(sheet, "STRICT ES5 / V7+V8", 54, 662, 2, "#6ee67c");

  // Right Main Showcase: Row 1 (6 Elemental Turrets) & Row 2 (4 Defense/Tactical Blocks)
  drawText(sheet, "6 ELEMENTAL POWER TURRETS (2X2 / 64X64 COMPOSITED AT 2X)", 352, 112, 2, "#f5d07a");

  const turrets = [
    { id: "sr-flame-pylon", label: "FLAME PYLON", sub: "WILDFIRE BURN", col: "#ff8c42" },
    { id: "sr-frost-obelisk", label: "FROST OBELISK", sub: "CRYO SHATTER", col: "#66dcff" },
    { id: "sr-vine-snare", label: "VINE SNARE", sub: "BRIAR ROOT", col: "#6ee67c" },
    { id: "sr-rift-repulsor", label: "RIFT REPULSOR", sub: "CLIFF / WALL", col: "#c58cff" },
    { id: "sr-storm-capacitor", label: "STORM CAPACITOR", sub: "CHAIN MIST", col: "#5ce6ff" },
    { id: "sr-astral-prism", label: "ASTRAL PRISM", sub: "CATALYST BEAM", col: "#f5d07a" }
  ];

  // 3 cols x 2 rows for turrets? No, let's do 3 cols x 2 rows? Wait: 904px wide -> 6 cards at 144px = 864px!
  // Actually 144px card with 2x (128x128) sprite fits 6 across cleanly! 6 * 148 = 888px!
  for (let i = 0; i < turrets.length; i++) {
    const t = turrets[i];
    const x0 = 348 + i * 150;
    const y0 = 140;
    sheet.rect(x0, y0, 142, 224, "#151e38");
    sheet.rectOutline(x0, y0, 142, 224, 2, t.col);
    // Dark arena floor tile preview
    sheet.rect(x0 + 7, y0 + 10, 128, 128, "#1b2233");
    sheet.rectOutline(x0 + 7, y0 + 10, 128, 128, 1, "#2f3b5c");
    const spr = compositeTurret(t.id);
    sheet.blitScaled(spr, x0 + 7, y0 + 10, 2, false);
    drawText(sheet, t.label.split(" ")[0], x0 + 10, y0 + 150, 2, "#ffffff");
    drawText(sheet, t.label.split(" ")[1] || "", x0 + 10, y0 + 170, 2, t.col);
    drawText(sheet, t.sub, x0 + 10, y0 + 196, 1, "#b8c7e6");
  }

  // Row 2: 4 Defense & Tactical Blocks (rendered huge at 2.5x? Integer 2x + extra detail card!)
  drawText(sheet, "4 DEFENSE & TACTICAL BLOCKS (2X2 / 64X64 AT 2X + COMPONENT BREAKDOWN)", 352, 388, 2, "#8ce0ff");

  const blocks = [
    { label: "BASTION WALL", sub: "LASER ABSORB / SLAM+", col: "#9aa8c7", spr: getBuilder("sprites/blocks/sr-bastion-wall.png") },
    { label: "STAR CONDUIT", sub: "TAP -> SIMULATOR UI", col: "#f5d07a", spr: getBuilder("sprites/blocks/sr-star-conduit.png") },
    { label: "CRYO MENDER", sub: "FROST REPAIR AURA", col: "#66dcff", spr: compositeCryoMender() },
    { label: "TECTONIC PYLON", sub: "SHOCKWAVE + SLAM++", col: "#ffaa4c", spr: compositeTectonicPylon() }
  ];

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const x0 = 348 + i * 226;
    const y0 = 416;
    sheet.rect(x0, y0, 214, 276, "#151e38");
    sheet.rectOutline(x0, y0, 214, 276, 2, b.col);
    sheet.rect(x0 + 43, y0 + 18, 128, 128, "#1b2233");
    sheet.rectOutline(x0 + 43, y0 + 18, 128, 128, 1, "#334269");
    sheet.blitScaled(b.spr, x0 + 43, y0 + 18, 2, false);
    drawText(sheet, b.label, x0 + 14, y0 + 166, 2, "#ffffff");
    drawText(sheet, b.sub, x0 + 14, y0 + 194, 1, b.col);
    // Show 1:1 native 64x64 preview badge in bottom right
    sheet.rect(x0 + 136, y0 + 206, 64, 64, "#101628");
    sheet.composite(b.spr, x0 + 136, y0 + 206, false);
    drawText(sheet, "1:1 64PX", x0 + 14, y0 + 234, 2, "#8c9ec4");
  }

  return encodePng(W, H, sheet.buf);
}

const outIdx = process.argv.indexOf("--out");
if (outIdx === -1 || !process.argv[outIdx + 1]) {
  console.error("Usage: node tools/render-preview.mjs --out <path/to/showcase.png>");
  process.exit(1);
}
const outPath = path.resolve(process.argv[outIdx + 1]);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
const png = renderShowcaseSheet();
fs.writeFileSync(outPath, png);
console.log(`[PREVIEW] Wrote 1280x720 sprite showcase: ${outPath} (${png.length} bytes)`);
