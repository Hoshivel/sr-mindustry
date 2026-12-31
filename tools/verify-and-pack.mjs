import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const VERSION = pkg.version;

// ---------- Helpers ----------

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

function listFilesRecursive(dir, relBase = "") {
  const full = path.join(dir, relBase);
  if (!fs.existsSync(full)) return [];
  const entries = fs.readdirSync(full, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  const out = [];
  for (const ent of entries) {
    const rel = relBase ? `${relBase}/${ent.name}` : ent.name;
    if (ent.isDirectory()) {
      out.push(...listFilesRecursive(dir, rel));
    } else if (ent.isFile()) {
      out.push(rel);
    }
  }
  return out;
}

function readPngDimensions(buf) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  assert.ok(buf.length >= 24, "PNG too short");
  assert.ok(buf.subarray(0, 8).equals(sig), "Invalid PNG signature");
  assert.equal(buf.subarray(12, 16).toString("ascii"), "IHDR", "First PNG chunk must be IHDR");
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20)
  };
}

// ---------- 1. Deterministic Asset Check ----------

function verifyAssets() {
  execFileSync(process.execPath, [path.join(ROOT, "tools/gen-assets.mjs"), "--check"], {
    stdio: "inherit"
  });
  const iconDims = readPngDimensions(fs.readFileSync(path.join(ROOT, "icon.png")));
  assert.deepEqual(iconDims, { width: 256, height: 256 }, "icon.png must be 256x256");

  const emblemDims = readPngDimensions(fs.readFileSync(path.join(ROOT, "sprites/ui/sr-emblem.png")));
  assert.deepEqual(emblemDims, { width: 64, height: 64 }, "sprites/ui/sr-emblem.png must be 64x64");

  const expectedTurrets = [
    "sr-flame-pylon",
    "sr-frost-obelisk",
    "sr-vine-snare",
    "sr-rift-repulsor",
    "sr-storm-capacitor",
    "sr-astral-prism"
  ];
  for (const tid of expectedTurrets) {
    for (const suffix of ["", "-base", "-heat", "-preview"]) {
      const f = `${tid}${suffix}.png`;
      const dims = readPngDimensions(fs.readFileSync(path.join(ROOT, "sprites/blocks", f)));
      assert.deepEqual(dims, { width: 64, height: 64 }, `${f} must be 64x64`);
    }
  }

  const expectedDefenseSprites = [
    "sr-bastion-wall.png",
    "sr-star-conduit.png",
    "sr-cryo-mender.png",
    "sr-cryo-mender-top.png",
    "sr-tectonic-pylon.png",
    "sr-tectonic-pylon-heat.png"
  ];
  for (const f of expectedDefenseSprites) {
    const dims = readPngDimensions(fs.readFileSync(path.join(ROOT, "sprites/blocks", f)));
    assert.deepEqual(dims, { width: 64, height: 64 }, `${f} must be 64x64`);
  }

  const expectedStatuses = [
    "sr-wildfire-burn.png",
    "sr-frost-marked.png",
    "sr-vine-rooted.png",
    "sr-permafrost-shatter.png",
    "sr-electrified-mist.png",
    "sr-astral-vulnerable.png"
  ];
  for (const sf of expectedStatuses) {
    const dims = readPngDimensions(fs.readFileSync(path.join(ROOT, "sprites/status", sf)));
    assert.deepEqual(dims, { width: 32, height: 32 }, `sprites/status/${sf} must be 32x32`);
  }

  console.log("[PASS] 1. PNG determinism & dimension checks passed (38 assets: 256px icon, 64px emblem, 6 turrets x4, 4 defense blocks + overlays, 6 status icons).");
}

// ---------- 2. Strict Rhino ES5 Lexer & Verifier ----------

function tokenizeJS(src, filename) {
  const tokens = [];
  let i = 0;
  let line = 1;
  let col = 1;
  const n = src.length;

  const isIdentStart = (ch) => (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_" || ch === "$";
  const isIdentPart = (ch) => isIdentStart(ch) || (ch >= "0" && ch <= "9");

  function prevSigToken() {
    return tokens.length > 0 ? tokens[tokens.length - 1] : null;
  }

  function regexCanFollow() {
    const prev = prevSigToken();
    if (!prev) return true;
    if (prev.type === "punct") {
      return !(["]", ")", "++", "--"].includes(prev.value));
    }
    if (prev.type === "ident") {
      return ["return", "throw", "case", "in", "typeof", "void", "delete", "new", "else", "do"].includes(prev.value);
    }
    return false;
  }

  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];

    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      if (ch === "\n") {
        line++;
        col = 1;
      } else {
        col++;
      }
      i++;
      continue;
    }

    if (ch === "/" && next === "/") {
      i += 2;
      col += 2;
      while (i < n && src[i] !== "\n") {
        i++;
        col++;
      }
      continue;
    }

    if (ch === "/" && next === "*") {
      i += 2;
      col += 2;
      while (i < n && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] === "\n") {
          line++;
          col = 1;
        } else {
          col++;
        }
        i++;
      }
      if (i >= n) throw new Error(`${filename}:${line}:${col}: Unterminated block comment`);
      i += 2;
      col += 2;
      continue;
    }

    if (ch === "`") {
      throw new Error(`${filename}:${line}:${col}: Forbidden ES6 template literal backtick`);
    }

    if (ch === '"' || ch === "'") {
      const quote = ch;
      const startLine = line;
      const startCol = col;
      i++;
      col++;
      let val = "";
      while (i < n && src[i] !== quote) {
        if (src[i] === "\\") {
          val += src[i] + (src[i + 1] || "");
          if (src[i + 1] === "\n") {
            line++;
            col = 1;
          } else {
            col += 2;
          }
          i += 2;
          continue;
        }
        if (src[i] === "\n") {
          throw new Error(`${filename}:${line}:${col}: Unterminated string literal`);
        }
        val += src[i];
        i++;
        col++;
      }
      if (i >= n) throw new Error(`${filename}:${startLine}:${startCol}: Unterminated string literal`);
      i++;
      col++;
      tokens.push({ type: "string", value: val, line: startLine, col: startCol });
      continue;
    }

    if (ch === "/" && regexCanFollow()) {
      const startLine = line;
      const startCol = col;
      let inClass = false;
      i++;
      col++;
      while (i < n) {
        const rc = src[i];
        if (rc === "\\") {
          i += 2;
          col += 2;
          continue;
        }
        if (rc === "[") inClass = true;
        else if (rc === "]") inClass = false;
        else if (rc === "/" && !inClass) {
          i++;
          col++;
          let flags = "";
          while (i < n && isIdentStart(src[i])) {
            flags += src[i];
            i++;
            col++;
          }
          if (/[uys]/.test(flags)) {
            throw new Error(`${filename}:${startLine}:${startCol}: Forbidden ES6+ regex flag in '/${flags}'`);
          }
          break;
        }
        if (rc === "\n") throw new Error(`${filename}:${line}:${col}: Unterminated regex literal`);
        i++;
        col++;
      }
      tokens.push({ type: "regex", value: "/.../", line: startLine, col: startCol });
      continue;
    }

    if ((ch >= "0" && ch <= "9") || (ch === "." && next >= "0" && next <= "9")) {
      const startCol = col;
      let val = "";
      while (i < n && (isIdentPart(src[i]) || src[i] === ".")) {
        if (src[i] === "_") {
          throw new Error(`${filename}:${line}:${col}: Forbidden ES2021 numeric separator '_'`);
        }
        val += src[i];
        i++;
        col++;
      }
      tokens.push({ type: "number", value: val, line, col: startCol });
      continue;
    }

    if (isIdentStart(ch)) {
      const startCol = col;
      let val = "";
      while (i < n && isIdentPart(src[i])) {
        val += src[i];
        i++;
        col++;
      }
      tokens.push({ type: "ident", value: val, line, col: startCol });
      continue;
    }

    const three = src.slice(i, i + 3);
    const two = src.slice(i, i + 2);
    if (three === "..." || three === "===" || three === "!==" || three === ">>>") {
      tokens.push({ type: "punct", value: three, line, col });
      i += 3;
      col += 3;
      continue;
    }
    if (["=>", "==", "!=", "<=", ">=", "&&", "||", "++", "--", "+=", "-=", "*=", "/=", "%=", "<<", ">>", "&=", "|=", "^=", "**", "?.", "??"].includes(two)) {
      tokens.push({ type: "punct", value: two, line, col });
      i += 2;
      col += 2;
      continue;
    }

    tokens.push({ type: "punct", value: ch, line, col });
    i++;
    col++;
  }

  return tokens;
}

function verifyRhinoES5() {
  const jsFiles = listFilesRecursive(path.join(ROOT, "scripts")).filter((f) => f.endsWith(".js"));
  assert.ok(jsFiles.length >= 2, "Expected scripts/core-reactions.js and scripts/main.js");

  const forbiddenKeywords = new Set([
    "const", "let", "class", "extends", "import", "export",
    "async", "await", "yield", "super",
    "Promise", "Map", "Set", "Symbol"
  ]);
  const forbiddenMethods = new Set([
    "includes", "find", "findIndex", "startsWith", "endsWith",
    "repeat", "padStart", "padEnd"
  ]);
  const forbiddenPairs = new Set([
    "Array.from", "Object.assign", "Object.entries", "Object.values",
    "Number.isFinite", "Number.isNaN", "Math.trunc"
  ]);

  for (const rel of jsFiles) {
    const full = path.join(ROOT, "scripts", rel);
    const src = fs.readFileSync(full, "utf8");

    new vm.Script(src, { filename: rel });

    const tokens = tokenizeJS(src, rel);
    const braceStack = [];

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const prev = tokens[i - 1];
      const next = tokens[i + 1];

      if (tok.type === "punct" && ["=>", "...", "**", "?.", "??"].includes(tok.value)) {
        throw new Error(`${rel}:${tok.line}:${tok.col}: Forbidden ES6+ operator '${tok.value}'`);
      }

      if (tok.type === "punct" && tok.value === "," && next && next.type === "punct" && (next.value === "}" || next.value === "]")) {
        throw new Error(`${rel}:${tok.line}:${tok.col}: Forbidden trailing comma before '${next.value}'`);
      }

      if (tok.type === "ident" && forbiddenKeywords.has(tok.value)) {
        const isProp = prev && prev.type === "punct" && prev.value === ".";
        if (!isProp) {
          throw new Error(`${rel}:${tok.line}:${tok.col}: Forbidden ES6+ identifier '${tok.value}'`);
        }
      }

      if (tok.type === "ident" && next && next.type === "punct" && next.value === "." && tokens[i + 2]?.type === "ident") {
        const pair = `${tok.value}.${tokens[i + 2].value}`;
        if (forbiddenPairs.has(pair)) {
          throw new Error(`${rel}:${tok.line}:${tok.col}: Forbidden ES6+ method '${pair}'`);
        }
      }

      if (tok.type === "ident" && forbiddenMethods.has(tok.value)) {
        if (prev && prev.type === "punct" && prev.value === "." && next && next.type === "punct" && next.value === "(") {
          throw new Error(`${rel}:${tok.line}:${tok.col}: Forbidden ES6+ method '.${tok.value}('`);
        }
      }

      if (tok.type === "ident" && tok.value === "var" && next && next.type === "punct" && (next.value === "{" || next.value === "[")) {
        throw new Error(`${rel}:${tok.line}:${tok.col}: Forbidden ES6 destructuring in var declaration`);
      }

      if (tok.type === "ident" && tok.value === "function") {
        let p = i + 1;
        if (tokens[p]?.type === "ident") p++;
        if (tokens[p]?.type === "punct" && tokens[p].value === "(") {
          let depth = 1;
          p++;
          while (p < tokens.length && depth > 0) {
            const pt = tokens[p];
            if (pt.type === "punct" && pt.value === "(") depth++;
            else if (pt.type === "punct" && pt.value === ")") depth--;
            else if (depth === 1 && pt.type === "punct" && (pt.value === "=" || pt.value === "{" || pt.value === "[")) {
              throw new Error(`${rel}:${pt.line}:${pt.col}: Forbidden ES6 default/destructured parameter '${pt.value}'`);
            }
            p++;
          }
        }
      }

      if (tok.type === "ident" && tok.value === "for" && next && next.type === "punct" && next.value === "(") {
        let p = i + 2;
        let depth = 1;
        while (p < tokens.length && depth > 0) {
          const ft = tokens[p];
          if (ft.type === "punct" && ft.value === "(") depth++;
          else if (ft.type === "punct" && ft.value === ")") depth--;
          else if (depth === 1 && ft.type === "ident" && ft.value === "of") {
            throw new Error(`${rel}:${ft.line}:${ft.col}: Forbidden ES6 'for..of' loop`);
          }
          p++;
        }
      }

      if (tok.type === "ident" && tok.value === "catch" && next && next.type === "punct" && next.value === "{") {
        throw new Error(`${rel}:${tok.line}:${tok.col}: Forbidden ES2019 optional catch binding`);
      }

      if (tok.type === "punct" && tok.value === "{") {
        const isObjLiteral = !prev || (
          (prev.type === "punct" && ["=", "(", "[", ",", ":", "?", "return", "&&", "||"].includes(prev.value)) ||
          (prev.type === "ident" && ["return", "throw", "case"].includes(prev.value))
        );
        braceStack.push(isObjLiteral ? "obj" : "block");
      } else if (tok.type === "punct" && tok.value === "}") {
        braceStack.pop();
      }

      if (braceStack[braceStack.length - 1] === "obj") {
        if (tok.type === "punct" && (tok.value === "{" || tok.value === ",") && next && next.type === "punct" && next.value === "[") {
          throw new Error(`${rel}:${next.line}:${next.col}: Forbidden ES6 computed property key`);
        }
        if (tok.type === "punct" && (tok.value === "{" || tok.value === ",") && next && next.type === "ident") {
          const afterKey = tokens[i + 2];
          if (afterKey && afterKey.type === "punct" && (afterKey.value === "," || afterKey.value === "}" || afterKey.value === "(")) {
            throw new Error(`${rel}:${next.line}:${next.col}: Forbidden ES6 shorthand property/method '${next.value}'`);
          }
        }
      }

      if (rel === "core-reactions.js" && tok.type === "ident" && tok.value === "Math" && next?.value === "." && tokens[i + 2]?.value === "random") {
        throw new Error(`${rel}:${tok.line}:${tok.col}: Forbidden non-deterministic Math.random in core engine`);
      }
    }
  }

  console.log(`[PASS] 2. Strict Rhino ES5 lexer check passed on ${jsFiles.length} script(s).`);
}

// ---------- 3. Recursive-Descent HJSON Parser & Cross-Version Validator ----------

function parseHjson(src, filename) {
  let i = 0;
  const n = src.length;

  function skipWs() {
    while (i < n) {
      const ch = src[i];
      if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
        i++;
      } else if (ch === "#") {
        while (i < n && src[i] !== "\n") i++;
      } else if (ch === "/" && src[i + 1] === "/") {
        i += 2;
        while (i < n && src[i] !== "\n") i++;
      } else if (ch === "/" && src[i + 1] === "*") {
        i += 2;
        while (i < n && !(src[i] === "*" && src[i + 1] === "/")) i++;
        if (i >= n) throw new Error(`${filename}: Unterminated block comment`);
        i += 2;
      } else {
        break;
      }
    }
  }

  function skipHorizontalWs() {
    while (i < n && (src[i] === " " || src[i] === "\t")) i++;
  }

  function parseMultilineString() {
    i += 3;
    if (src[i] === "\r") i++;
    if (src[i] === "\n") i++;
    let out = "";
    while (i < n) {
      if (src.slice(i, i + 3) === "'''") {
        i += 3;
        return out.replace(/\r?\n$/, "");
      }
      out += src[i++];
    }
    throw new Error(`${filename}: Unterminated multiline string`);
  }

  function parseQuotedString(quote) {
    i++;
    let out = "";
    while (i < n && src[i] !== quote) {
      if (src[i] === "\\") {
        i++;
        const esc = src[i++];
        if (esc === "n") out += "\n";
        else if (esc === "r") out += "\r";
        else if (esc === "t") out += "\t";
        else out += esc;
      } else {
        out += src[i++];
      }
    }
    if (i >= n) throw new Error(`${filename}: Unterminated quoted string`);
    i++;
    return out;
  }

  function parseScalarToken(stopAtComma) {
    let raw = "";
    while (i < n) {
      const ch = src[i];
      if (ch === "\n" || ch === "\r") break;
      if (ch === "}" || ch === "]") break;
      if (stopAtComma && ch === ",") break;
      if (ch === "/" && (src[i + 1] === "/" || src[i + 1] === "*")) break;
      if (ch === "#") break;
      raw += ch;
      i++;
    }
    const trimmed = raw.trim();
    if (trimmed === "true") return true;
    if (trimmed === "false") return false;
    if (trimmed === "null") return null;
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
    return trimmed;
  }

  function parseKey() {
    skipWs();
    if (src[i] === '"' || src[i] === "'") {
      return parseQuotedString(src[i]);
    }
    let key = "";
    while (i < n) {
      const ch = src[i];
      if (ch === ":" || ch === " " || ch === "\t" || ch === "\r" || ch === "\n" || ch === "," || ch === "{" || ch === "}" || ch === "[" || ch === "]") {
        break;
      }
      key += ch;
      i++;
    }
    if (!key) throw new Error(`${filename}: Expected object key at offset ${i}`);
    return key;
  }

  function parseValue(stopAtComma) {
    skipWs();
    const ch = src[i];
    if (ch === "{") return parseObject(true);
    if (ch === "[") return parseArray();
    if (src.slice(i, i + 3) === "'''") return parseMultilineString();
    if (ch === '"' || ch === "'") return parseQuotedString(ch);
    return parseScalarToken(stopAtComma);
  }

  function parseArray() {
    i++;
    const arr = [];
    while (true) {
      skipWs();
      if (i >= n) throw new Error(`${filename}: Unterminated array`);
      if (src[i] === "]") {
        i++;
        break;
      }
      arr.push(parseValue(true));
      skipHorizontalWs();
      if (src[i] === ",") i++;
    }
    return arr;
  }

  function parseObject(braced) {
    if (braced) i++;
    const obj = {};
    while (true) {
      skipWs();
      if (i >= n) {
        if (braced) throw new Error(`${filename}: Unterminated object`);
        break;
      }
      if (braced && src[i] === "}") {
        i++;
        break;
      }
      const key = parseKey();
      skipWs();
      if (src[i] !== ":") throw new Error(`${filename}: Expected ':' after key '${key}' at offset ${i}`);
      i++;
      const val = parseValue(false);
      obj[key] = val;
      skipHorizontalWs();
      if (src[i] === ",") i++;
    }
    return obj;
  }

  skipWs();
  if (src[i] === "{") return parseObject(true);
  return parseObject(false);
}

function verifyHjsonAndContent() {
  const modHjson = parseHjson(fs.readFileSync(path.join(ROOT, "mod.hjson"), "utf8"), "mod.hjson");
  assert.equal(modHjson.name, "sr-mindustry");
  assert.equal(modHjson.author, "Hoshivel");
  assert.equal(modHjson.version, VERSION);
  assert.equal(String(modHjson.minGameVersion), "146");
  assert.equal(modHjson.repo, "Hoshivel/sr-mindustry");
  assert.equal(modHjson.main, undefined, "mod.hjson must OMIT 'main' for Android compatibility");
  assert.equal(modHjson.java, undefined, "mod.hjson must OMIT 'java' for Android compatibility");
  assert.ok(String(modHjson.description).includes("https://demo.sr.hoshivel.com/?utm_source=sr_mindustry&utm_medium=mod_about"));
  assert.ok(String(modHjson.description).includes("https://sr.hoshivel.com/?utm_source=sr_mindustry&utm_medium=mod_about"));
  assert.ok(String(modHjson.description).includes("https://hoshivel.com/?utm_source=sr_mindustry&utm_medium=mod_about"));

  const statusFiles = listFilesRecursive(path.join(ROOT, "content/status")).filter((f) => f.endsWith(".hjson"));
  assert.equal(statusFiles.length, 6, "Expected exactly 6 status effect HJSON files");
  const validStatuses = new Set();
  const validFx = new Set([
    "none", "burning", "freezing", "sporeSlowed", "electrified",
    "hitFlameSmall", "hitBulletColor", "hitLancer", "hitLaserColor"
  ]);
  const crossVersionSafeSounds = new Set(["shoot", "explosion", "none"]);
  const forbiddenV8OnlyFields = new Set(["autotile", "intervalDamage", "intervalDamageTime", "mendSound", "activationTime"]);
  const validItems = new Set(["copper", "lead", "silicon", "graphite", "titanium", "metaglass"]);
  const validBulletTypes = new Set(["BulletType", "BasicBulletType", "LaserBoltBulletType", "LightningBulletType", "LaserBulletType"]);
  const validBlockTypes = new Set(["PowerTurret", "Wall", "MendProjector", "ShockwaveTower"]);
  const validCategories = new Set(["turret", "defense", "effect"]);
  const validResearch = new Set(["duo", "arc", "lancer", "copper-wall-large", "mend-projector", "core-shard"]);

  for (const rel of statusFiles) {
    const id = path.basename(rel, ".hjson");
    const parsed = parseHjson(fs.readFileSync(path.join(ROOT, "content/status", rel), "utf8"), rel);
    assert.ok(parsed.name, `${rel}: missing name`);
    assert.ok(parsed.color, `${rel}: missing color`);
    assert.ok(validFx.has(parsed.effect), `${rel}: invalid effect '${parsed.effect}'`);
    for (const k of Object.keys(parsed)) {
      assert.ok(!forbiddenV8OnlyFields.has(k), `${rel}: forbidden v8-only field '${k}'`);
    }
    assert.ok(fs.existsSync(path.join(ROOT, "sprites/status", `${id}.png`)), `${rel}: missing sprites/status/${id}.png`);
    validStatuses.add(id);
  }

  const blockFiles = listFilesRecursive(path.join(ROOT, "content/blocks")).filter((f) => f.endsWith(".hjson"));
  assert.equal(blockFiles.length, 10, "Expected exactly 10 block HJSON files (6 turrets + 4 defense/tactical blocks)");
  const blockIds = [];
  for (const rel of blockFiles) {
    const id = path.basename(rel, ".hjson");
    blockIds.push(id);
    const parsed = parseHjson(fs.readFileSync(path.join(ROOT, "content/blocks", rel), "utf8"), rel);
    assert.ok(validBlockTypes.has(parsed.type), `${rel}: invalid block type '${parsed.type}'`);
    assert.equal(parsed.size, 2, `${rel}: block size must be 2 for 64x64 sprite`);
    assert.ok(typeof parsed.health === "number" && parsed.health > 0, `${rel}: invalid health`);
    assert.ok(validCategories.has(parsed.category), `${rel}: invalid category '${parsed.category}'`);
    assert.ok(validResearch.has(parsed.research), `${rel}: invalid research '${parsed.research}'`);
    assert.ok(Array.isArray(parsed.requirements) && parsed.requirements.length > 0, `${rel}: requirements missing`);
    for (const k of Object.keys(parsed)) {
      assert.ok(!forbiddenV8OnlyFields.has(k), `${rel}: forbidden v8-only field '${k}'`);
    }
    for (const req of parsed.requirements) {
      const [item, count] = String(req).split("/");
      assert.ok(validItems.has(item), `${rel}: non-standard item '${item}'`);
      assert.ok(Number(count) > 0, `${rel}: invalid item count in '${req}'`);
    }

    assert.ok(fs.existsSync(path.join(ROOT, "sprites/blocks", `${id}.png`)), `${rel}: missing sprites/blocks/${id}.png`);

    if (parsed.type === "PowerTurret") {
      assert.ok(crossVersionSafeSounds.has(parsed.shootSound), `${rel}: shootSound '${parsed.shootSound}' must be cross-version safe (shoot/explosion/none)`);
      assert.ok(parsed.consumes && parsed.consumes.power > 0, `${rel}: missing consumes.power`);
      assert.ok(parsed.shootType && validBulletTypes.has(parsed.shootType.type), `${rel}: invalid shootType.type`);
      if (parsed.shootType.status) {
        assert.ok(validStatuses.has(parsed.shootType.status), `${rel}: unknown status '${parsed.shootType.status}'`);
      }
      if (parsed.shootType.hitEffect) {
        assert.ok(validFx.has(parsed.shootType.hitEffect), `${rel}: invalid hitEffect '${parsed.shootType.hitEffect}'`);
      }
      if (parsed.shootType.despawnEffect) {
        assert.ok(validFx.has(parsed.shootType.despawnEffect), `${rel}: invalid despawnEffect '${parsed.shootType.despawnEffect}'`);
      }
      if (parsed.shootType.lightningType) {
        assert.ok(validBulletTypes.has(parsed.shootType.lightningType.type), `${rel}: invalid lightningType.type`);
        if (parsed.shootType.lightningType.status) {
          assert.ok(validStatuses.has(parsed.shootType.lightningType.status), `${rel}: unknown lightningType status`);
        }
      }
    } else if (parsed.type === "ShockwaveTower") {
      assert.ok(crossVersionSafeSounds.has(parsed.shootSound), `${rel}: ShockwaveTower shootSound must be cross-version safe`);
      assert.ok(parsed.consumes && parsed.consumes.power > 0, `${rel}: ShockwaveTower missing consumes.power`);
    } else if (parsed.type === "MendProjector") {
      assert.ok(parsed.consumes && parsed.consumes.power > 0, `${rel}: MendProjector missing consumes.power`);
    }
  }

  console.log(`[PASS] 3. Cross-version HJSON validation passed (${statusFiles.length} statuses, ${blockFiles.length} blocks).`);
  return { statusIds: Array.from(validStatuses), blockIds };
}

// ---------- 4. 4-Locale Bundle Parity Check ----------

function parseProperties(buf, filename) {
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    throw new Error(`${filename}: UTF-8 BOM is not allowed`);
  }
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const text = decoder.decode(buf);
  const map = new Map();
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith("#") || line.startsWith("!")) continue;
    const eq = line.indexOf("=");
    assert.ok(eq > 0, `${filename}:${i + 1}: Invalid property line`);
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();
    assert.ok(!map.has(key), `${filename}:${i + 1}: Duplicate key '${key}'`);
    assert.ok(val.length > 0, `${filename}:${i + 1}: Empty value for key '${key}'`);
    map.set(key, val);
  }
  return map;
}

function verifyBundles(statusIds, blockIds) {
  const files = [
    "bundle.properties",
    "bundle_zh_TW.properties",
    "bundle_zh_CN.properties",
    "bundle_ja.properties"
  ];
  const parsed = {};
  for (const f of files) {
    parsed[f] = parseProperties(fs.readFileSync(path.join(ROOT, "bundles", f)), f);
  }

  const baseKeys = Array.from(parsed["bundle.properties"].keys()).sort();
  for (const f of files.slice(1)) {
    const keys = Array.from(parsed[f].keys()).sort();
    assert.deepEqual(keys, baseKeys, `Bundle key parity mismatch in ${f}`);
  }

  for (const bid of blockIds) {
    assert.ok(parsed["bundle.properties"].has(`block.sr-mindustry-${bid}.name`), `Missing block name key for ${bid}`);
    assert.ok(parsed["bundle.properties"].has(`block.sr-mindustry-${bid}.description`), `Missing block description key for ${bid}`);
  }
  for (const sid of statusIds) {
    assert.ok(parsed["bundle.properties"].has(`status.sr-mindustry-${sid}.name`), `Missing status name key for ${sid}`);
  }

  console.log(`[PASS] 4. Bundle parity passed (${baseKeys.length} keys x ${files.length} locales).`);
  return parsed["bundle.properties"];
}

// ---------- 5. Deep Unit Tests & Mock Mindustry Runtime Tests ----------

function verifyUnitTests(enBundle) {
  const coreSrc = fs.readFileSync(path.join(ROOT, "scripts/core-reactions.js"), "utf8");
  const coreMod = { exports: {} };
  const strictMath = Object.create(Math);
  strictMath.random = () => {
    throw new Error("Math.random is forbidden in core-reactions.js");
  };
  const coreCtx = vm.createContext({
    module: coreMod,
    exports: coreMod.exports,
    Math: strictMath,
    Object, Array, String, Number, Boolean, isFinite, isNaN, console
  });
  vm.runInContext(coreSrc, coreCtx, { filename: "core-reactions.js" });
  const core = coreMod.exports;

  assert.equal(core.MOD_VERSION, VERSION, "core MOD_VERSION must match package.json");
  assert.equal(core.TURRET_CODEX.length, 6);
  assert.equal(core.BLOCK_CODEX.length, 4);
  assert.equal(core.REACTION_LIST.length, 6);
  assert.equal(core.HEROES.length, 5);
  assert.equal(core.TACTICAL_CARDS.length, 16);
  assert.equal(core.RELICS.length, 8);
  assert.equal(core.CAMPAIGN_NODES.length, 8);
  assert.equal(core.TRIALS.length, 8);

  // Verify every bundle key referenced by core metadata exists
  for (const h of core.HEROES) {
    assert.ok(enBundle.has(h.nameKey) && enBundle.has(h.titleKey) && enBundle.has(h.ultNameKey), `Missing hero bundle key for ${h.id}`);
  }
  for (const c of core.TACTICAL_CARDS) {
    assert.ok(enBundle.has(c.nameKey), `Missing card bundle key for ${c.id}`);
  }
  for (const rl of core.RELICS) {
    assert.ok(enBundle.has(rl.nameKey) && enBundle.has(rl.descKey), `Missing relic bundle key for ${rl.id}`);
  }
  for (const rx of core.REACTION_LIST) {
    assert.ok(enBundle.has(rx.nameKey) && enBundle.has(rx.comboKey) && enBundle.has(rx.descKey), `Missing reaction bundle key for ${rx.id}`);
  }
  for (const nd of core.CAMPAIGN_NODES) {
    assert.ok(enBundle.has(nd.nameKey), `Missing stage bundle key for ${nd.id}`);
  }
  for (const t of core.TRIALS) {
    assert.ok(enBundle.has(t.nameKey) && enBundle.has(t.descKey), `Missing trial bundle key for ${t.id}`);
  }

  // 5A. Test all 6 live combat reactions + Astral Catalyst + Cryo Mender + Tectonic Pylon + Cooldown
  assert.equal(core.evaluateTurretReaction(null, null).totalBonusDamage, 0);

  let st = core.createUnitMarkState();
  core.evaluateTurretReaction(st, { element: "vine", nowMs: 100 });
  let r = core.evaluateTurretReaction(st, { element: "flame", nowMs: 200 });
  assert.ok(r.reactions.some((x) => x.id === "wildfire"), "wildfire must trigger");
  // Cooldown guard
  core.evaluateTurretReaction(st, { element: "vine", nowMs: 250 });
  r = core.evaluateTurretReaction(st, { element: "flame", nowMs: 300 });
  assert.ok(!r.reactions.some((x) => x.id === "wildfire"), "wildfire must respect cooldown");

  st = core.createUnitMarkState();
  core.evaluateTurretReaction(st, { element: "flame", nowMs: 100 });
  r = core.evaluateTurretReaction(st, { element: "frost", nowMs: 200 });
  assert.ok(r.reactions.some((x) => x.id === "steam_meltdown") && r.applyBlind, "steam_meltdown must trigger");

  st = core.createUnitMarkState();
  core.evaluateTurretReaction(st, { element: "frost", nowMs: 100 });
  core.evaluateTurretReaction(st, { element: "frost", nowMs: 200 });
  r = core.evaluateTurretReaction(st, { element: "frost", nowMs: 300 });
  assert.ok(r.reactions.some((x) => x.id === "permafrost_shatter") && r.consumeFrost && r.applyPermafrost, "permafrost_shatter must trigger at 3 stacks");

  // Cryo Mender synergy: Permafrost Shatter triggers at 2 stacks for +74
  st = core.createUnitMarkState();
  core.evaluateTurretReaction(st, { element: "frost", nowMs: 100, nearCryoMender: true });
  r = core.evaluateTurretReaction(st, { element: "frost", nowMs: 200, nearCryoMender: true });
  assert.equal(r.totalBonusDamage, 74, "Cryo Mender must trigger 2-stack Permafrost Shatter (+74)");

  st = core.createUnitMarkState();
  core.evaluateTurretReaction(st, { element: "vine", nowMs: 100 });
  r = core.evaluateTurretReaction(st, { element: "rift", nowMs: 200, nearVine: true });
  assert.ok(r.reactions.some((x) => x.id === "briar_bind") && r.spreadVine, "briar_bind must trigger");

  st = core.createUnitMarkState();
  core.evaluateTurretReaction(st, { element: "frost", nowMs: 100 });
  r = core.evaluateTurretReaction(st, { element: "storm", nowMs: 200 });
  assert.ok(r.reactions.some((x) => x.id === "electrified_mist") && r.spreadStorm, "electrified_mist must trigger on Storm + Frost");

  // Rift Wall / Bastion / Tectonic amplification
  assert.equal(core.evaluateTurretReaction(core.createUnitMarkState(), { element: "rift", nowMs: 100, nearWall: true }).totalBonusDamage, 48);
  assert.equal(core.evaluateTurretReaction(core.createUnitMarkState(), { element: "rift", nowMs: 100, nearWall: true, nearBastion: true }).totalBonusDamage, 68);
  assert.equal(core.evaluateTurretReaction(core.createUnitMarkState(), { element: "rift", nowMs: 100, nearWall: true, nearTectonic: true }).totalBonusDamage, 78);

  // Astral Catalyst (+25% amplification & mark catalysis)
  st = core.createUnitMarkState();
  core.evaluateTurretReaction(st, { element: "storm", nowMs: 100 });
  r = core.evaluateTurretReaction(st, { element: "astral", nowMs: 200 });
  assert.ok(r.applyAstral && r.reactions.some((x) => x.id === "electrified_mist"), "Astral must apply vulnerable & catalyze Storm");
  assert.equal(r.totalBonusDamage, 50, "Astral Vulnerable (+25%) must amplify catalyzed reaction (40 * 1.25 = 50)");

  // 5B. Tab 2: Deterministic 8/8 Alchemy Trials = 24/24 Stars + All 6 Reactions + Exhaustive Anti-Cheese DFS + Undo/Reset
  assert.equal(core.TRIALS[3].budget.vine, 0, "Trial 4 must have budget.vine === 0 to enforce rift+flame solution");
  const seenTrialReactions = new Set();
  const bestStars = {};
  for (let i = 0; i < core.TRIALS.length; i++) {
    const tDef = core.TRIALS[i];
    const g = core.createTrialGame(i);
    for (const mv of tDef.solutionMoves) {
      const res = core.placeTrialRune(g, mv.r, mv.c, mv.rune);
      assert.equal(res.ok, true, `Trial ${tDef.id} move (${mv.r},${mv.c},${mv.rune}) failed: ${res.reason}`);
      for (const rx of res.reactions) seenTrialReactions.add(rx.id);
    }
    assert.equal(g.phase, "won", `Trial ${tDef.id} must reach won phase`);
    assert.equal(core.countLivingEnemies(g), 0, `Trial ${tDef.id} must clear all enemies`);
    assert.equal(g.stars, 3, `Trial ${tDef.id} solution must achieve 3 stars (moves=${g.moves}, par=${tDef.par})`);
    bestStars[tDef.id] = g.stars;

    // Exhaustive memoized DFS verifying ZERO < par cheese solutions exist
    if (tDef.par > 1) {
      const seenDepth = new Map();
      const serializeBoard = (b) => {
        let s = "";
        for (let r = 0; r < core.BOARD_SIZE; r++) {
          for (let c = 0; c < core.BOARD_SIZE; c++) {
            s += b.tiles[r][c].terrain[0];
          }
        }
        s += "|";
        for (const e of b.enemies) {
          if (e.hp > 0) {
            s += `${e.id}:${e.r},${e.c},${e.hp},${e.burn},${e.frost},${e.vine},${e.storm};`;
          }
        }
        s += "|";
        for (const rk of core.RUNES) s += (b.budget[rk] || 0) + ",";
        return s;
      };
      const cloneBoard = (b) => ({
        trialIndex: b.trialIndex,
        trialId: b.trialId,
        nameKey: b.nameKey,
        descKey: b.descKey,
        par: b.par,
        maxMoves: b.maxMoves,
        moves: b.moves,
        phase: b.phase,
        stars: b.stars,
        reactionsCount: b.reactionsCount,
        budget: { ...b.budget },
        tiles: b.tiles.map((row) => row.map((t) => ({ terrain: t.terrain, elev: t.elev }))),
        enemies: b.enemies.map((e) => ({ ...e })),
        history: [],
        lastReactions: [],
        log: []
      });
      const findSubParWin = (b, remDepth, pathMoves) => {
        const key = serializeBoard(b);
        const prevRem = seenDepth.get(key);
        if (prevRem !== undefined && prevRem >= remDepth) return null;
        seenDepth.set(key, remDepth);
        for (const rk of core.RUNES) {
          if ((b.budget[rk] || 0) <= 0) continue;
          for (let r = 0; r < core.BOARD_SIZE; r++) {
            for (let c = 0; c < core.BOARD_SIZE; c++) {
              const t = b.tiles[r][c];
              if (t.terrain === "wall" || t.terrain === "cliff") continue;
              if (core.findEnemyAt(b, r, c)) continue;
              const next = cloneBoard(b);
              const res = core.placeTrialRune(next, r, c, rk);
              if (!res.ok) continue;
              const step = `${rk}(${r},${c})`;
              if (next.phase === "won") return [...pathMoves, step];
              if (remDepth > 1 && next.phase === "playing") {
                const sub = findSubParWin(next, remDepth - 1, [...pathMoves, step]);
                if (sub) return sub;
              }
            }
          }
        }
        return null;
      };
      const cheese = findSubParWin(core.createTrialGame(i), tDef.par - 1, []);
      assert.equal(cheese, null, `Trial ${tDef.id} has < par (${tDef.par}) cheese shortcut: ${JSON.stringify(cheese)}`);
    }
  }
  assert.equal(core.computeTotalTrialStars(bestStars), 24, "All 8 trials must sum to 24 stars");
  for (const expectedRx of ["wildfire", "steam_meltdown", "permafrost_shatter", "briar_bind", "electrified_mist", "rift_cliff_drop"]) {
    assert.ok(seenTrialReactions.has(expectedRx), `Trial suite must verify reaction '${expectedRx}'`);
  }

  // Test Undo & Reset in Trials
  const gUndo = core.createTrialGame(0);
  core.placeTrialRune(gUndo, 1, 1, "flame");
  assert.equal(gUndo.moves, 1);
  assert.equal(core.undoTrialMove(gUndo).ok, true);
  assert.equal(gUndo.moves, 0);
  assert.equal(core.countLivingEnemies(gUndo), 3, "Undo must restore enemy HP and board state");
  core.placeTrialRune(gUndo, 5, 5, "flame");
  const gReset = core.resetTrial(gUndo);
  assert.equal(gReset.moves, 0);

  // 5C. Tab 1: 5-Hero Tactical Campaign + State-Machine / Hero-Swap / Relic Radius Regression Tests
  const camp = core.createCampaign(20261231, ["hakuto", "sekien", "aoiro"]);
  assert.equal(camp.phase, "battle");
  assert.equal(camp.stageNum, 1);
  assert.equal(camp.hand.length, 4);
  assert.equal(core.canResumeCampaignBattle(camp), true, "Active stage 1 battle must be resumable");

  // Audit #2: Mid-battle swap must NOT heal wounded hero or revive downed hero (even while peeking at map!)
  camp.squad[2].hp = 6;
  const woundedSwap = core.swapCampaignHero(camp, 2, "shadow");
  assert.equal(woundedSwap.ok, true);
  assert.equal(camp.squad[2].id, "shadow");
  assert.equal(camp.squad[2].hp, 6, "Mid-battle hero swap must preserve/clamp HP, never full-heal");
  // Same-hero swap is a safe no-op
  const sameSwap = core.swapCampaignHero(camp, 2, "shadow");
  assert.equal(sameSwap.ok, true);
  assert.equal(sameSwap.noop, true);
  assert.equal(camp.squad[2].hp, 6);
  // Peeking at Constellation map mid-battle must STILL clamp HP and block downed swap
  camp.phase = "map";
  const peekSwap = core.swapCampaignHero(camp, 2, "aoiro");
  assert.equal(peekSwap.ok, true);
  assert.equal(camp.squad[2].hp, 6, "Swapping while peeking at constellation map mid-battle must NOT heal");
  camp.squad[2].hp = 0;
  const downedPeekSwap = core.swapCampaignHero(camp, 2, "shadow");
  assert.equal(downedPeekSwap.ok, false);
  assert.equal(downedPeekSwap.reason, "hero_down", "Downed hero must not be swappable mid-battle");
  camp.phase = "battle";
  const downedBattleSwap = core.swapCampaignHero(camp, 2, "shadow");
  assert.equal(downedBattleSwap.ok, false);
  assert.equal(downedBattleSwap.reason, "hero_down", "Downed hero must not be swappable during battle");
  camp.squad[2].hp = 20;
  assert.equal(core.swapCampaignHero(camp, 2, "shadow").ok, true);
  assert.equal(core.swapCampaignHero(camp, 1, "kaijin").ok, true);
  assert.equal(camp.squad[1].id, "kaijin");

  // Test active hero switching & movement onto high ground (^ at 4,1)
  assert.equal(core.switchCampaignHero(camp, 0).ok, true);
  const mvRes = core.moveCampaignHero(camp, 4, 1);
  assert.equal(mvRes.ok, true, "Hakuto must move to high-ground tile (4,1)");
  assert.equal(mvRes.elev, 2, "Tile (4,1) must be elevation 2 high ground");
  // Test playing a high-ground attack card & verifying +25% highGround flag
  camp.hand[0] = "cryo_lance";
  camp.enemies[0].r = 2;
  camp.enemies[0].c = 2;
  const playRes = core.playCampaignCard(camp, 0, 2, 2);
  assert.equal(playRes.ok, true);
  assert.equal(playRes.highGround, true, "Attack from elevation 2 to elevation 1 must trigger +25% high-ground bonus");

  // Audit #7: thorn_sigil must expand Briar Bind Chebyshev radius from 1 to 2
  const thornNo = core.createCampaign(777, ["hakuto", "sekien", "aoiro"]);
  thornNo.enemies = [
    { id: 1, kind: "M", maxHp: 30, hp: 30, shield: 0, atk: 3, r: 2, c: 2, burn: 0, frost: 0, vine: 1, storm: 0, astral: 0, boss: false },
    { id: 2, kind: "M", maxHp: 30, hp: 30, shield: 0, atk: 3, r: 2, c: 4, burn: 0, frost: 0, vine: 0, storm: 0, astral: 0, boss: false }
  ];
  thornNo.hand[0] = "rift_shove";
  thornNo.squad[0].r = 4;
  thornNo.squad[0].c = 2;
  const bb1 = core.playCampaignCard(thornNo, 0, 2, 2);
  assert.equal(bb1.ok, true);
  assert.ok(bb1.reactions.some((x) => x.id === "briar_bind"), "Rift on vined enemy must trigger briar_bind");
  assert.equal(Boolean(thornNo.enemies[1].vine), false, "Without thorn_sigil, enemy at Chebyshev distance 2 must NOT be rooted");

  const thornYes = core.createCampaign(777, ["hakuto", "sekien", "aoiro"]);
  thornYes.relics.push("thorn_sigil");
  thornYes.enemies = [
    { id: 1, kind: "M", maxHp: 30, hp: 30, shield: 0, atk: 3, r: 2, c: 2, burn: false, frost: 0, vine: true, storm: false, astral: false, boss: false },
    { id: 2, kind: "M", maxHp: 30, hp: 30, shield: 0, atk: 3, r: 2, c: 4, burn: false, frost: 0, vine: false, storm: false, astral: false, boss: false }
  ];
  thornYes.hand[0] = "rift_shove";
  thornYes.squad[0].r = 4;
  thornYes.squad[0].c = 2;
  const bb2 = core.playCampaignCard(thornYes, 0, 2, 2);
  assert.equal(bb2.ok, true);
  assert.ok(bb2.reactions.some((x) => x.id === "briar_bind"));
  assert.equal(Boolean(thornYes.enemies[1].vine), true, "With thorn_sigil, Briar Bind must root enemies within Chebyshev radius 2");

  // Test all 5 Hero Ultimates (0..100%)
  for (const hDef of core.HEROES) {
    const cUlt = core.createCampaign(12345, [hDef.id, "hakuto", "sekien"]);
    cUlt.squad[0].ult = 100;
    const uRes = core.castHeroUltimate(cUlt, cUlt.enemies[0].r, cUlt.enemies[0].c);
    assert.equal(uRes.ok, true, `Hero ultimate failed for ${hDef.id}`);
    assert.equal(cUlt.squad[0].ult, 0, `Ultimate must reset to 0 after cast for ${hDef.id}`);
  }
  // Test End Turn & Branching Constellation -> Relic Draft -> Star Colossus Boss Victory
  const endRes = core.endCampaignTurn(camp);
  assert.equal(endRes.ok, true);
  assert.equal(camp.turn, 2);

  // Clear stage 1 -> verify Audit #1 state-machine guards -> draft relic -> branch to stage_6 Star Colossus Boss
  const fullCamp = core.createCampaign(999, ["hakuto", "sekien", "kaijin"]);
  const route = ["stage_1", "stage_2b", "stage_3", "stage_4a", "stage_5", "stage_6"];
  for (let si = 0; si < route.length; si++) {
    const nodeId = route[si];
    if (si > 0) {
      assert.equal(core.enterCampaignNode(fullCamp, nodeId).ok, true, `Must unlock and enter ${nodeId}`);
    }
    if (nodeId === "stage_6") {
      assert.ok(fullCamp.enemies.some((e) => e.boss), "Stage 6 must spawn Star Colossus Boss");
      core.endCampaignTurn(fullCamp);
    }
    for (const en of fullCamp.enemies) {
      en.hp = 1;
      en.shield = 0;
    }
    fullCamp.squad[0].ult = 100;
    fullCamp.squad[0].hp = fullCamp.squad[0].maxHp;
    core.switchCampaignHero(fullCamp, 0);
    core.castHeroUltimate(fullCamp, fullCamp.enemies[0].r, fullCamp.enemies[0].c);
    for (const en of fullCamp.enemies) {
      if (en.hp > 0) {
        fullCamp.squad[2].ult = 100;
        core.switchCampaignHero(fullCamp, 2);
        core.castHeroUltimate(fullCamp, en.r, en.c);
      }
    }
    if (si < route.length - 1) {
      assert.equal(fullCamp.phase, "relic_draft", `Clearing ${nodeId} must enter relic_draft`);
      // Audit #1: Cannot enter another node while in relic_draft
      const draftBypass = core.enterCampaignNode(fullCamp, route[si + 1]);
      assert.equal(draftBypass.ok, false);
      assert.equal(draftBypass.reason, "invalid_phase", "enterCampaignNode must reject relic_draft phase");
      assert.equal(fullCamp.draftOptions.length, 3, "Relic draft must present 3 choices");
      assert.equal(core.chooseCampaignRelic(fullCamp, 0).ok, true);
      assert.equal(fullCamp.phase, "map");
      assert.equal(core.canResumeCampaignBattle(fullCamp), false, "Cleared stage must NOT be resumable");
      // Audit #1: Cannot re-enter already-cleared node to farm score/relics
      const replayCleared = core.enterCampaignNode(fullCamp, nodeId);
      assert.equal(replayCleared.ok, false);
      assert.equal(replayCleared.reason, "already_cleared", "enterCampaignNode must reject already-cleared node");
      // Between stages on map (no active battle), swapping hero restores full HP cleanly
      if (si === 0) {
        fullCamp.squad[1].hp = 5;
        const mapSwap = core.swapCampaignHero(fullCamp, 1, "aoiro");
        assert.equal(mapSwap.ok, true);
        assert.equal(fullCamp.squad[1].hp, fullCamp.squad[1].maxHp, "Map swap between stages sets full HP");
      }
    } else {
      assert.equal(fullCamp.phase, "campaign_won", "Defeating Star Colossus Boss must win campaign");
      // Audit #1 & #2: Cannot enter nodes or swap heroes after campaign_won
      assert.equal(core.enterCampaignNode(fullCamp, "stage_2a").reason, "invalid_phase");
      assert.equal(core.swapCampaignHero(fullCamp, 0, "shadow").reason, "campaign_ended");
    }
  }
  assert.equal(fullCamp.relics.length, 5, "Clearing 5 pre-boss stages must acquire 5 distinct relics");

  // Audit #1 & #2 on campaign_lost
  const lostCamp = core.createCampaign(555, ["hakuto", "sekien", "kaijin"]);
  lostCamp.phase = "campaign_lost";
  assert.equal(core.enterCampaignNode(lostCamp, "stage_1").reason, "invalid_phase");
  assert.equal(core.swapCampaignHero(lostCamp, 0, "shadow").reason, "campaign_ended");

  // 5D. Tab 3: Live Sandbox tests + Audit #8 (reject wall/cliff paint under living enemy)
  const sb = core.createSandbox("wildfire");
  const sbFire = core.applySandboxTool(sb, 1, 3, "fire_flame");
  assert.equal(sbFire.ok, true);
  assert.ok(sbFire.reactions.some((x) => x.id === "wildfire"), "Sandbox flame on Vine tile must fire wildfire");
  assert.equal(core.applySandboxTool(sb, 4, 4, "terrain_cliff").ok, true);
  assert.equal(sb.tiles[4][4].terrain, "cliff");
  assert.equal(core.applySandboxTool(sb, 4, 3, "spawn_H").ok, true);
  // Audit #8: Painting wall or cliff onto occupied enemy tile must fail cleanly without mutating terrain
  const wallOnEnemy = core.applySandboxTool(sb, 4, 3, "terrain_wall");
  assert.equal(wallOnEnemy.ok, false);
  assert.equal(wallOnEnemy.reason, "occupied", "Sandbox must reject wall paint under living enemy");
  assert.notEqual(sb.tiles[4][3].terrain, "wall");
  const cliffOnEnemy = core.applySandboxTool(sb, 4, 3, "terrain_cliff");
  assert.equal(cliffOnEnemy.ok, false);
  assert.equal(cliffOnEnemy.reason, "occupied", "Sandbox must reject cliff paint under living enemy");
  assert.notEqual(sb.tiles[4][3].terrain, "cliff");
  const sbRift = core.applySandboxTool(sb, 4, 2, "fire_rift");
  assert.ok(sbRift.reactions.some((x) => x.id === "rift_cliff_drop"), "Sandbox rift push into painted cliff must trigger rift_cliff_drop");

  // Audit #9: Verify all 12 localized sandbox tool keys exist in bundle
  for (const tid of [
    "fire_flame", "fire_frost", "fire_vine", "fire_rift", "fire_storm", "fire_astral",
    "terrain_high", "terrain_vine", "terrain_mist", "terrain_wall", "terrain_cliff", "spawn_H"
  ]) {
    assert.ok(enBundle.has(`sr.sandbox.tool.${tid}`), `Missing sandbox tool i18n key sr.sandbox.tool.${tid}`);
  }

  // 5E. Mock Mindustry Runtime for scripts/main.js (Rhino wrappers, Android/Headless/Multiplayer/v7+v8 sound guards, UI layouts, sprite cells)
  const listeners = new Map();
  const openedURIs = [];
  const playedSounds = [];
  let hudButtons = [];
  let hudAnchors = [];
  let hudTouchables = [];
  let menuButtons = [];
  let lastDialog = null;
  let fakeTime = 1000;
  let mockUnits = [];
  let mockNetClient = false;
  let mockHeadless = false;
  let mockMobile = false;
  let mockScreenWidth = 1280;
  let mockStatePlaying = true;
  let mockStateThrows = false;
  let mockAtlasEnabled = false;
  const mockLocalPlayer = { id: 1 };
  const mockOtherPlayer = { id: 2 };
  const mockBlocks = {
    "sr-mindustry-sr-flame-pylon": { name: "sr-mindustry-sr-flame-pylon", shootSound: "shoot" },
    "sr-mindustry-sr-frost-obelisk": { name: "sr-mindustry-sr-frost-obelisk", shootSound: "shoot" },
    "sr-mindustry-sr-vine-snare": { name: "sr-mindustry-sr-vine-snare", shootSound: "shoot" },
    "sr-mindustry-sr-rift-repulsor": { name: "sr-mindustry-sr-rift-repulsor", shootSound: "shoot" },
    "sr-mindustry-sr-storm-capacitor": { name: "sr-mindustry-sr-storm-capacitor", shootSound: "shoot" },
    "sr-mindustry-sr-astral-prism": { name: "sr-mindustry-sr-astral-prism", shootSound: "shoot" },
    "sr-mindustry-sr-tectonic-pylon": { name: "sr-mindustry-sr-tectonic-pylon", shootSound: "explosion" }
  };
  const mockStatusObjs = {
    "sr-mindustry-sr-wildfire-burn": { name: "sr-mindustry-sr-wildfire-burn" },
    "sr-mindustry-sr-frost-marked": { name: "sr-mindustry-sr-frost-marked" },
    "sr-mindustry-sr-vine-rooted": { name: "sr-mindustry-sr-vine-rooted" },
    "sr-mindustry-sr-permafrost-shatter": { name: "sr-mindustry-sr-permafrost-shatter" },
    "sr-mindustry-sr-electrified-mist": { name: "sr-mindustry-sr-electrified-mist" },
    "sr-mindustry-sr-astral-vulnerable": { name: "sr-mindustry-sr-astral-vulnerable" }
  };

  function makeMockTable() {
    return {
      buttons: [],
      labels: [],
      images: [],
      children: [],
      paneCalls: 0,
      rowCount: 0,
      anchor: "",
      touchable: null,
      visibleFn: null,
      clear() {
        this.buttons = [];
        this.labels = [];
        this.images = [];
        this.children = [];
        this.paneCalls = 0;
        this.rowCount = 0;
      },
      clearChildren() { this.clear(); },
      row() { this.rowCount += 1; return this; },
      background() { return this; },
      top() { this.anchor += "top,"; return this; },
      bottom() { this.anchor += "bottom,"; return this; },
      left() { this.anchor += "left,"; return this; },
      right() { this.anchor += "right,"; return this; },
      marginTop() { return this; },
      marginRight() { return this; },
      marginBottom() { return this; },
      marginLeft() { return this; },
      visible(fn) { this.visibleFn = fn; return this; },
      table() {
        const sub = makeMockTable();
        this.children.push(sub);
        return {
          top() { return this; },
          pad() { return this; },
          get: () => sub
        };
      },
      image(reg) {
        this.images.push(reg);
        return { size() { return this; } };
      },
      pane(fn) {
        this.paneCalls += 1;
        const body = makeMockTable();
        this.children.push(body);
        if (typeof fn === "function") fn(body);
        return { grow() { return this; }, get: () => body };
      },
      add(text) {
        this.labels.push(String(text));
        return {
          wrap() { return this; },
          width() { return this; },
          pad() { return this; },
          fontScale() { return this; }
        };
      },
      button(labelOrCons, styleOrClick, maybeClick) {
        const onClick = typeof maybeClick === "function" ? maybeClick : styleOrClick;
        const style = typeof maybeClick === "function" ? styleOrClick : null;
        let label = "";
        let isSprite = false;
        let spriteRegions = [];
        if (typeof labelOrCons === "function") {
          const inner = makeMockTable();
          labelOrCons(inner);
          label = inner.labels.join(" ");
          spriteRegions = inner.images;
          isSprite = spriteRegions.length > 0;
        } else {
          label = String(labelOrCons);
        }
        const btn = { label, onClick, style, isSprite, spriteRegions, w: 0, h: 0 };
        this.buttons.push(btn);
        return {
          size(w, h) { btn.w = w; btn.h = h; return this; },
          height(h) { btn.h = h; return this; },
          pad() { return this; }
        };
      }
    };
  }

  function findButtonsRecursive(tbl) {
    let out = [...tbl.buttons];
    for (const sub of tbl.children) out.push(...findButtonsRecursive(sub));
    return out;
  }

  function findGridTableRecursive(tbl) {
    if (tbl.buttons.length === 36) return tbl;
    for (const sub of tbl.children) {
      const found = findGridTableRecursive(sub);
      if (found) return found;
    }
    return null;
  }

  class MockBaseDialog {
    constructor(title) {
      this.title = title;
      this.cont = makeMockTable();
      this.shown = false;
      this.hasClose = false;
      this.hasCloseListener = false;
      lastDialog = this;
    }
    setTitleColor() {}
    addCloseButton() { this.hasClose = true; }
    addCloseListener() { this.hasCloseListener = true; }
    show() { this.shown = true; }
  }

  function MockTextButtonStyle(base) {
    this.base = base;
    this.up = null;
    this.over = null;
    this.down = null;
  }
  function MockButtonStyle(base) {
    this.base = base;
    this.up = null;
    this.over = null;
    this.down = null;
  }

  const ContentInitEvent = function ContentInitEvent() {};
  const ClientLoadEvent = function ClientLoadEvent() {};
  const WorldLoadEvent = function WorldLoadEvent() {};
  const ResetEvent = function ResetEvent() {};
  const TapEvent = function TapEvent() {};
  const UnitDamageEvent = function UnitDamageEvent() {};

  const makeMockSound = (name) => ({ name, play() { playedSounds.push(name); } });
  const mockSounds = {
    none: { name: "none" },
    shoot: makeMockSound("shoot"),
    // Simulate Audit #6 async sound-load race: shootFlame is absent during ContentInitEvent, loaded before ClientLoadEvent!
    shootFlame: undefined,
    shootLaser: makeMockSound("shootLaser"),
    shootSap: makeMockSound("shootSap"),
    shootArc: makeMockSound("shootArc"),
    shootLancer: makeMockSound("shootLancer"),
    shockwaveTower: makeMockSound("shockwaveTower"),
    healWave: makeMockSound("healWave"),
    uiButton: makeMockSound("uiButton"),
    uiUnlock: makeMockSound("uiUnlock")
  };

  const mainMod = { exports: {} };
  const mainCtx = vm.createContext({
    module: mainMod,
    exports: mainMod.exports,
    require: (id) => {
      if (id === "core-reactions" || id === "./core-reactions" || id === "sr-mindustry/core-reactions") return core;
      throw new Error(`Unexpected require: ${id}`);
    },
    run: (fn) => fn,
    cons: (fn) => fn,
    boolp: (fn) => fn,
    Events: {
      on(ev, fn) {
        if (!listeners.has(ev)) listeners.set(ev, []);
        listeners.get(ev).push(fn);
      },
      fire(ev, payload) {
        const list = listeners.get(ev) || [];
        for (const fn of list) fn(payload);
      }
    },
    ContentInitEvent, ClientLoadEvent, WorldLoadEvent, ResetEvent, TapEvent, UnitDamageEvent,
    BaseDialog: MockBaseDialog,
    Table: makeMockTable,
    TextButton: { TextButtonStyle: MockTextButtonStyle },
    Button: { ButtonStyle: MockButtonStyle },
    Styles: { defaultt: { id: "defaultt" }, defaultb: { id: "defaultb" } },
    Color: { valueOf: (hex) => ({ hex }) },
    Tex: { whiteui: { tint: (col) => ({ tinted: col.hex }) } },
    Touchable: { childrenOnly: "childrenOnly" },
    Icon: { star: { id: "icon-star" } },
    Time: { millis: () => fakeTime },
    Date,
    StatusEffects: { slow: { name: "slow" } },
    Log: { info() {}, err(m) { throw new Error(`Mod Log.err: ${m}`); } },
    Sounds: mockSounds,
    Core: {
      bundle: {
        has: (k) => enBundle.has(k),
        get: (k) => enBundle.get(k) || k
      },
      atlas: {
        find: (name) => (mockAtlasEnabled ? { name, found: () => true } : { name, found: () => false })
      },
      app: { openURI: (u) => openedURIs.push(u) },
      graphics: { getWidth: () => mockScreenWidth }
    },
    Vars: {
      tilesize: 8,
      get headless() { return mockHeadless; },
      get mobile() { return mockMobile; },
      player: mockLocalPlayer,
      net: { client: () => mockNetClient },
      state: {
        isPlaying: () => {
          if (mockStateThrows) throw new Error("Simulated state read failure");
          return mockStatePlaying;
        },
        isGame: () => true
      },
      ui: {
        hudfrag: { shown: true },
        hudGroup: {
          fill(fn) {
            const t = makeMockTable();
            fn(t);
            hudButtons.push(...t.buttons);
            hudAnchors.push(t.anchor);
            hudTouchables.push(t.touchable);
          }
        },
        menufrag: {
          addButton(label, iconOrFn, maybeFn) {
            menuButtons.push({
              label,
              icon: typeof maybeFn === "function" ? iconOrFn : null,
              onClick: typeof maybeFn === "function" ? maybeFn : iconOrFn
            });
          }
        }
      },
      world: { tileWorld() { return null; } },
      content: {
        statusEffect(id) { return mockStatusObjs[id] || null; },
        block(id) { return mockBlocks[id] || null; }
      }
    },
    Groups: {
      unit: {
        each(fn) { for (const u of mockUnits) fn(u); }
      }
    },
    Math, Object, Array, String, Number, Boolean, isFinite, isNaN, console
  });

  const mainSrc = fs.readFileSync(path.join(ROOT, "scripts/main.js"), "utf8");
  vm.runInContext(mainSrc, mainCtx, { filename: "main.js" });
  const mainApi = mainMod.exports;

  // Audit #6: ContentInitEvent fires while shootFlame is still unloaded -> falls back to Sounds.shoot; ClientLoadEvent re-patches idempotently!
  mainCtx.Events.fire(ContentInitEvent, {});
  assert.equal(mockBlocks["sr-mindustry-sr-flame-pylon"].shootSound.name, "shoot", "Before shootFlame loads, flame pylon falls back to Sounds.shoot");
  assert.equal(mockBlocks["sr-mindustry-sr-rift-repulsor"].shootSound.name, "shockwaveTower", "Loaded sound upgrades on ContentInitEvent");

  mockSounds.shootFlame = makeMockSound("shootFlame");
  mainCtx.Events.fire(ClientLoadEvent, {});
  assert.equal(mockBlocks["sr-mindustry-sr-flame-pylon"].shootSound.name, "shootFlame", "ClientLoadEvent must re-run patchCrossVersionBlockSounds idempotently");
  assert.ok(hudButtons.length >= 1, "HUD button must install on ClientLoadEvent");
  assert.ok(hudAnchors[0].includes("left,") && !hudAnchors[0].includes("bottom,"), `HUD button must anchor left-center away from Android bottom-left joystick, got '${hudAnchors[0]}'`);
  assert.equal(hudTouchables[0], "childrenOnly", "HUD fill table must set Touchable.childrenOnly");
  assert.ok(menuButtons.length >= 1 && menuButtons[0].icon, "Menu button must use 3-arg overload with Icon.star for Android MobileButton");

  // Audit #3: Strict HTTPS allowlist tests (positive & negative)
  for (const badUrl of [
    null,
    undefined,
    12345,
    {},
    "",
    "http://sr.hoshivel.com/",
    "http://demo.sr.hoshivel.com/?utm_source=sr_mindustry",
    "javascript:alert(1)",
    "file:///etc/passwd",
    "https://evil.example/",
    "https://sr.hoshivel.com.evil.com/",
    "https://github.com/Hoshivel/sr-mindustry-evil",
    "https://sr.hoshivel.com/ foo",
    "https://sr.hoshivel.com/\nbar",
    "https://sr.hoshivel.com/\\evil"
  ]) {
    assert.equal(mainApi.isAllowedOfficialURI(badUrl), false, `Must reject unsafe URI: ${String(badUrl)}`);
    assert.equal(mainApi.safeOpenURI(badUrl), false, `safeOpenURI must reject: ${String(badUrl)}`);
  }
  assert.equal(openedURIs.length, 0, "Rejected URIs must NEVER invoke Core.app.openURI");
  assert.equal(mainApi.isAllowedOfficialURI("https://github.com/Hoshivel/sr-mindustry"), true);
  assert.equal(mainApi.isAllowedOfficialURI("https://github.com/Hoshivel/sr-mindustry/releases"), true);

  // Multiplayer TapEvent isolation: another player tapping Star Conduit must NOT open dialog
  mainCtx.Events.fire(TapEvent, {
    player: mockOtherPlayer,
    tile: { block: () => ({ name: "sr-mindustry-sr-star-conduit" }) }
  });
  assert.equal(lastDialog, null, "Another player tapping Star Conduit must NOT hijack local player UI");

  // Local player tapping Star Conduit opens BaseDialog (with sprite-enhanced cells enabled!)
  mockAtlasEnabled = true;
  mainCtx.Events.fire(TapEvent, {
    player: mockLocalPlayer,
    tile: { block: () => ({ name: "sr-mindustry-sr-star-conduit" }) }
  });
  assert.ok(lastDialog && lastDialog.shown && lastDialog.hasClose && lastDialog.hasCloseListener, "TapEvent must open BaseDialog with close button & close listener");
  assert.ok(lastDialog.cont.paneCalls >= 1, "Dialog body must be wrapped in ScrollPane");

  // Audit #12: Verify sprite-enhanced cells render with atlas icons inside 6x6 board
  let campGrid = findGridTableRecursive(lastDialog.cont);
  assert.ok(campGrid && campGrid.buttons.length === 36, "Campaign tab must render 6x6 grid (36 tiles)");
  assert.ok(campGrid.buttons.some((b) => b.isSprite && b.spriteRegions.length > 0), "Sprite-enhanced cells must render Core.atlas regions when available");

  // Audit #10: Highlight valid blink tiles when tectonic_step is selected, and gate healWave sound on res.ok
  mainApi.uiState.campaign.hand[0] = "tectonic_step";
  mainApi.uiState.campaign.selectedCardIndex = 0;
  mainApi.uiState.campaign.actionMode = "card";
  mainApi.rebuildDialog();
  campGrid = findGridTableRecursive(lastDialog.cont);
  assert.ok(campGrid.buttons.some((b) => b.style && b.style.up && b.style.up.tinted === "1f473a"), "tectonic_step must highlight valid blink tiles (hl='move' -> 1f473a)");

  // Gate healWave sound on res.ok when self-card clicked with 0 AP
  playedSounds.length = 0;
  mainApi.uiState.campaign.hand[0] = "cryo_mend";
  mainApi.uiState.campaign.ap = 0;
  mainApi.rebuildDialog();
  let allBtns = findButtonsRecursive(lastDialog.cont);
  const mendBtnFail = allBtns.find((b) => b.label.includes("Cryo Mend"));
  assert.ok(mendBtnFail, "Cryo Mend card button must render");
  mendBtnFail.onClick();
  assert.ok(!playedSounds.includes("healWave"), "healWave must NOT play when self-card fails (0 AP)");
  mainApi.uiState.campaign.ap = 3;
  mainApi.rebuildDialog();
  allBtns = findButtonsRecursive(lastDialog.cont);
  const mendBtnOk = allBtns.find((b) => b.label.includes("Cryo Mend"));
  mendBtnOk.onClick();
  assert.ok(playedSounds.includes("healWave"), "healWave must play when self-card succeeds");

  // Audit #1 & #2 UI checks: Constellation button cannot bypass relic_draft or campaign_won, and 5-Hero Squad is hidden on campaign_won
  mainApi.uiState.campaign.phase = "relic_draft";
  mainApi.uiState.campaign.draftOptions = ["ember_core", "glacier_lens", "thorn_sigil"];
  mainApi.rebuildDialog();
  allBtns = findButtonsRecursive(lastDialog.cont);
  const constBtnDraft = allBtns.find((b) => b.label.includes("Constellation"));
  assert.ok(constBtnDraft);
  constBtnDraft.onClick();
  assert.equal(mainApi.uiState.campaign.phase, "relic_draft", "Constellation button must NOT bypass relic_draft");

  mainApi.uiState.campaign.phase = "campaign_won";
  mainApi.uiState.showSquadPicker = true;
  mainApi.rebuildDialog();
  allBtns = findButtonsRecursive(lastDialog.cont);
  assert.ok(!allBtns.some((b) => b.label.includes("5-Hero Squad")), "5-Hero Squad button must be hidden on campaign_won");
  assert.equal(mainApi.uiState.showSquadPicker, false, "Squad picker must auto-close on campaign_won");
  mainApi.uiState.campaign = core.createCampaign(20261231, ["hakuto", "sekien", "aoiro"]);

  // Audit #4: Narrow Android portrait viewport (360px -> 320px floor, wrapped toolbars, no overflow)
  mockScreenWidth = 360;
  mockMobile = true;
  assert.equal(mainApi.getResponsiveWidth(), 320, "getResponsiveWidth must clamp to 320 on narrow phones");
  mainApi.uiState.showSquadPicker = true;
  mainApi.uiState.activeTab = "campaign";
  mainApi.rebuildDialog();
  const narrowCampGrid = findGridTableRecursive(lastDialog.cont);
  assert.ok(narrowCampGrid && narrowCampGrid.buttons.every((b) => b.w >= 48 && b.w * 6 <= 320), "Narrow 6x6 cells must fit cleanly within 320px");
  mainApi.uiState.activeTab = "trials";
  mainApi.rebuildDialog();
  const narrowTrialBtns = findButtonsRecursive(lastDialog.cont);
  assert.ok(narrowTrialBtns.every((b) => b.w <= 320), "No button in narrow Trials tab may exceed 320px viewport");
  mainApi.uiState.activeTab = "sandbox";
  mainApi.uiState.sandboxSubView = "sandbox";
  mainApi.rebuildDialog();
  const narrowSbBtns = findButtonsRecursive(lastDialog.cont);
  assert.ok(narrowSbBtns.every((b) => b.w <= 320), "No button in narrow Sandbox tab may exceed 320px viewport");
  // Restore desktop 1280px
  mockScreenWidth = 1280;
  mockMobile = false;
  mainApi.uiState.showSquadPicker = false;
  mainApi.uiState.activeTab = "campaign";
  mainApi.rebuildDialog();

  // Navigate to Tab 2 (Alchemy Trials) and solve Trial 1 move on UI grid
  allBtns = findButtonsRecursive(lastDialog.cont);
  const trialsTabBtn = allBtns.find((b) => b.label.includes("Alchemy Trials"));
  assert.ok(trialsTabBtn, "Alchemy Trials tab button must exist");
  trialsTabBtn.onClick();
  assert.equal(mainApi.uiState.activeTab, "trials");
  const trialGrid = findGridTableRecursive(lastDialog.cont);
  assert.ok(trialGrid && trialGrid.buttons.length === 36, "Trials tab must render 6x6 grid (36 tiles)");
  trialGrid.buttons[1 * 6 + 1].onClick();
  assert.equal(mainApi.uiState.trial.moves, 1);
  assert.ok(mainApi.uiState.trial.reactionsCount >= 1, "Trial 1 move at (1,1) with Flame must trigger wildfire");

  // Navigate to Tab 3 (Sandbox & Codex -> Codex & Links) and click all 4 official allowlisted links
  allBtns = findButtonsRecursive(lastDialog.cont);
  const sbTabBtn = allBtns.find((b) => b.label.includes("Sandbox"));
  assert.ok(sbTabBtn, "Sandbox & Codex tab button must exist");
  sbTabBtn.onClick();
  assert.equal(mainApi.uiState.activeTab, "sandbox");
  allBtns = findButtonsRecursive(lastDialog.cont);
  const codexSubBtn = allBtns.find((b) => b.label.includes("Codex & Links"));
  assert.ok(codexSubBtn, "Codex & Links sub-view button must exist");
  codexSubBtn.onClick();
  allBtns = findButtonsRecursive(lastDialog.cont);
  const linkBtns = allBtns.filter((b) =>
    b.label.includes("demo.sr.hoshivel.com") ||
    b.label.includes("sr.hoshivel.com") ||
    b.label.includes("hoshivel.com") ||
    b.label.includes("Hoshivel/sr-mindustry")
  );
  assert.equal(linkBtns.length, 4, "Codex & Links view must render all 4 allowlisted official link buttons");
  for (const lb of linkBtns) lb.onClick();
  assert.equal(openedURIs.length, 4);
  for (const u of openedURIs) {
    assert.ok(u.includes("utm_source=sr_mindustry&utm_medium=mod_about"), `Missing UTM on link: ${u}`);
  }

  // Test Headless guard: openAstrolabeDialog returns null when headless
  mockHeadless = true;
  assert.equal(mainApi.openAstrolabeDialog("campaign"), null, "Headless server must skip UI opening");
  mockHeadless = false;

  // Audit #10: Fail closed when Vars.state.isPlaying() throws
  const throwTarget = {
    id: 502, x: 100, y: 100, health: 300, dead: false, team: "crux",
    nearWall: true, damageCalls: 0,
    damagePierce(amt) { this.damageCalls += amt; }
  };
  mockStateThrows = true;
  mainCtx.Events.fire(UnitDamageEvent, { unit: throwTarget, element: "rift" });
  assert.equal(throwTarget.damageCalls, 0, "isStatePlaying() must fail closed on exception");
  mockStateThrows = false;

  // Test Net-Client guard: client must NOT apply authoritative reaction damage
  const clientTarget = {
    id: 501, x: 100, y: 100, health: 300, dead: false, team: "crux",
    nearWall: true, nearTectonic: true, damageCalls: 0,
    damagePierce(amt) { this.damageCalls += amt; }
  };
  mockNetClient = true;
  mainCtx.Events.fire(UnitDamageEvent, { unit: clientTarget, element: "rift" });
  assert.equal(clientTarget.damageCalls, 0, "Multiplayer net client must NOT mutate authoritative reaction damage");
  mockNetClient = false;

  // Test Live UnitDamageEvent: Tectonic Pylon +78 slam + Briar Bind + Storm Electrified Mist + Recursion guard + Team isolation
  let reentered = 0;
  const mockUnit = {
    id: 42, x: 100, y: 100, health: 500, dead: false, team: "crux",
    nearWall: true, nearTectonic: true, damageCalls: 0,
    unapplied: [], applied: [],
    unapply(s) { this.unapplied.push(s.name || s); },
    apply(s) { this.applied.push(s.name || s); },
    damagePierce(amt) {
      this.damageCalls += amt;
      if (reentered < 2) {
        reentered += 1;
        mainCtx.Events.fire(UnitDamageEvent, { unit: mockUnit, element: "flame" });
      }
    }
  };
  const enemyAlly = {
    id: 43, x: 112, y: 100, health: 200, dead: false, team: "crux",
    damageTaken: 0, applied: [],
    apply(s) { this.applied.push(s.name || s); },
    damagePierce(amt) { this.damageTaken += amt; }
  };
  const playerUnit = {
    id: 99, x: 108, y: 100, health: 200, dead: false, team: "sharded",
    damageTaken: 0, applied: [],
    apply(s) { this.applied.push(s.name || s); },
    damagePierce(amt) { this.damageTaken += amt; }
  };
  mockUnits = [mockUnit, enemyAlly, playerUnit];

  fakeTime += 500;
  mainCtx.Events.fire(UnitDamageEvent, { unit: mockUnit, element: "vine" });
  fakeTime += 500;
  mainCtx.Events.fire(UnitDamageEvent, { unit: mockUnit, element: "rift" });
  assert.equal(mockUnit.damageCalls, 102, "Rift on vined unit near Tectonic Pylon = 78 (slam) + 24 (briar_bind)");
  assert.equal(mainApi.isApplyingReactionDamage(), false, "Recursion guard must reset");
  assert.ok(enemyAlly.applied.includes("sr-mindustry-sr-vine-rooted"), "briar_bind must spread vine to nearby enemy ally");
  assert.equal(playerUnit.damageTaken, 0, "AoE reaction must NEVER damage friendly player unit");

  // WorldLoadEvent / ResetEvent clears unitMarks cache
  assert.ok(mainApi.getTrackedUnitCount() > 0);
  mainCtx.Events.fire(WorldLoadEvent, {});
  assert.equal(mainApi.getTrackedUnitCount(), 0, "WorldLoadEvent must clear unitMarks cache");

  // Vanilla Duo must NEVER trigger Permafrost Shatter
  const duoVictim = {
    id: 77, x: 200, y: 200, health: 200, dead: false, team: "crux",
    damageCalls: 0, damagePierce() { this.damageCalls += 1; }
  };
  mockUnits = [duoVictim];
  fakeTime += 500;
  mainCtx.Events.fire(UnitDamageEvent, {
    unit: duoVictim,
    bullet: { team: "sharded", type: { status: mockStatusObjs["sr-mindustry-sr-frost-marked"], knockback: 0 } }
  });
  for (let d = 0; d < 2; d++) {
    fakeTime += 500;
    mainCtx.Events.fire(UnitDamageEvent, {
      unit: duoVictim,
      bullet: { team: "sharded", owner: { block: { name: "duo" } }, type: { status: { name: "none" }, knockback: 0.1 } }
    });
  }
  assert.equal(duoVictim.damageCalls, 0, "Vanilla Duo bullets must NEVER trigger permafrost_shatter");

  // Strict MAX_TRACKED_UNITS (256) bound
  mockUnits = [];
  for (let uid = 1000; uid < 1265; uid++) {
    fakeTime += 100;
    mainCtx.Events.fire(UnitDamageEvent, { unit: { id: uid, x: 0, y: 0, health: 100, dead: false, team: "crux" }, element: "frost" });
    assert.ok(mainApi.getTrackedUnitCount() <= 256, `Tracked unit count exceeded 256 at uid=${uid}`);
  }

  console.log("[PASS] 5. Core 6-reaction tests, 5-Hero Campaign + Boss, exhaustive DFS 8/8 3-star Trials (24*), Sandbox & Audit #1-#12 Runtime tests passed.");
}

// ---------- 6. Public-Repo Boundary Scan ----------

function verifyBoundaryScan() {
  const skipExt = new Set([".png", ".zip", ".jpg", ".webp", ".woff2"]);
  const forbiddenPatterns = [
    // BOUNDARY_PATTERNS_START
    { name: "GitHub token", re: /\b(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/ },
    { name: "AWS key", re: /\bAKIA[0-9A-Z]{16}\b/ },
    { name: "Private key block", re: /BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/ },
    { name: "Private host path", re: /\/home\// },
    { name: "Agent scratch path", re: /\.gemini/ },
    { name: "Session artifact ref", re: /\bsession_/ },
    { name: "Internal workspace ref", re: /\.\.\/workspace\b/ },
    { name: "Internal private repo ref", re: /\b(sr-demo|sr-video|workspace-previews|aipipe)\b/ },
    { name: "RFC1918 IP", re: /\b(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})\b/ },
    { name: "Internal service name", re: /\b(hoshi-data|hoshi-deploy|hoshi-identity|hoshi-mail|hoshi-admin|hoshi-svc)\b/ }
    // BOUNDARY_PATTERNS_END
  ];

  const allFiles = [];
  function walk(relDir) {
    const full = path.join(ROOT, relDir);
    const ents = fs.readdirSync(full, { withFileTypes: true });
    for (const e of ents) {
      if (e.name === ".git" || e.name === "dist" || e.name === "node_modules") continue;
      const rel = relDir ? `${relDir}/${e.name}` : e.name;
      if (e.isDirectory()) walk(rel);
      else allFiles.push(rel);
    }
  }
  walk("");

  for (const rel of allFiles) {
    if (skipExt.has(path.extname(rel))) continue;
    let content = fs.readFileSync(path.join(ROOT, rel), "utf8");
    if (rel === "tools/verify-and-pack.mjs") {
      content = content.replace(/\/\/ BOUNDARY_PATTERNS_START[\s\S]*?\/\/ BOUNDARY_PATTERNS_END/, "");
    }
    for (const pat of forbiddenPatterns) {
      if (pat.re.test(content)) {
        throw new Error(`Boundary scan violation (${pat.name}) in ${rel}`);
      }
    }
  }

  console.log(`[PASS] 6. Public-repo boundary scan passed (${allFiles.length} files scanned).`);
}

// ---------- 7. Deterministic Pure-Node ZIP Packager & Self-Verifier ----------

function buildZip(entries) {
  const DOS_TIME = 0x0000;
  const DOS_DATE = 0x0021;

  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const ent of entries) {
    const nameBuf = Buffer.from(ent.name, "utf8");
    const raw = ent.data;
    const compressed = zlib.deflateRawSync(raw, { level: 9 });
    const crc = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);

    localParts.push(local, nameBuf, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);

    centralParts.push(central, nameBuf);
    offset += local.length + nameBuf.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function selfVerifyZip(zipBuf, expectedCount) {
  const eocdOffset = zipBuf.length - 22;
  assert.equal(zipBuf.readUInt32LE(eocdOffset), 0x06054b50, "Invalid EOCD signature");
  const entryCount = zipBuf.readUInt16LE(eocdOffset + 10);
  assert.equal(entryCount, expectedCount, "ZIP entry count mismatch");
  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);

  let pos = cdOffset;
  for (let i = 0; i < entryCount; i++) {
    assert.equal(zipBuf.readUInt32LE(pos), 0x02014b50, "Invalid central header");
    const method = zipBuf.readUInt16LE(pos + 10);
    const expectedCrc = zipBuf.readUInt32LE(pos + 16);
    const compSize = zipBuf.readUInt32LE(pos + 20);
    const rawSize = zipBuf.readUInt32LE(pos + 24);
    const nameLen = zipBuf.readUInt16LE(pos + 28);
    const extraLen = zipBuf.readUInt16LE(pos + 30);
    const commentLen = zipBuf.readUInt16LE(pos + 32);
    const localOffset = zipBuf.readUInt32LE(pos + 42);
    const name = zipBuf.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");

    assert.equal(zipBuf.readUInt32LE(localOffset), 0x04034b50, `Invalid local header for ${name}`);
    const localCrc = zipBuf.readUInt32LE(localOffset + 14);
    const localCompSize = zipBuf.readUInt32LE(localOffset + 18);
    const localRawSize = zipBuf.readUInt32LE(localOffset + 22);
    assert.equal(localCrc, expectedCrc, `Local header CRC32 mismatch for ${name}`);
    assert.equal(localCompSize, compSize, `Local header compressed size mismatch for ${name}`);
    assert.equal(localRawSize, rawSize, `Local header uncompressed size mismatch for ${name}`);
    const lNameLen = zipBuf.readUInt16LE(localOffset + 26);
    const lExtraLen = zipBuf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const compData = zipBuf.subarray(dataStart, dataStart + compSize);
    const rawData = method === 8 ? zlib.inflateRawSync(compData) : compData;
    assert.equal(rawData.length, rawSize, `Uncompressed size mismatch for ${name}`);
    assert.equal(crc32(rawData), expectedCrc, `CRC32 mismatch for ${name}`);

    pos += 46 + nameLen + extraLen + commentLen;
  }
}

function packDist() {
  const distDir = path.join(ROOT, "dist");
  fs.mkdirSync(distDir, { recursive: true });

  const zipName = `sr-mindustry-${VERSION}.zip`;
  // Remove stale version zips in dist/ so release globs only pick current version
  for (const existing of fs.readdirSync(distDir)) {
    if (existing.startsWith("sr-mindustry-") && existing.endsWith(".zip") && existing !== zipName) {
      fs.unlinkSync(path.join(distDir, existing));
    }
  }

  const relFiles = ["mod.hjson", "icon.png", "LICENSE"];
  for (const dir of ["sprites", "content", "scripts", "bundles"]) {
    for (const f of listFilesRecursive(path.join(ROOT, dir))) {
      relFiles.push(`${dir}/${f}`);
    }
  }
  relFiles.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const entries = relFiles.map((name) => ({
    name,
    data: fs.readFileSync(path.join(ROOT, name))
  }));

  const zipBuf = buildZip(entries);
  selfVerifyZip(zipBuf, entries.length);

  const zipPath = path.join(distDir, zipName);
  fs.writeFileSync(zipPath, zipBuf);

  const sha256 = crypto.createHash("sha256").update(zipBuf).digest("hex");
  const sumsContent = `${sha256}  ${zipName}\n`;
  fs.writeFileSync(path.join(distDir, "SHA256SUMS.txt"), sumsContent, "utf8");

  console.log(`[PASS] 7. Packed & self-verified dist/${zipName} (${entries.length} entries, ${zipBuf.length} bytes, sha256=${sha256}).`);
}

// ---------- Run Pipeline ----------

verifyAssets();
verifyRhinoES5();
const { statusIds, blockIds } = verifyHjsonAndContent();
const enBundle = verifyBundles(statusIds, blockIds);
verifyUnitTests(enBundle);
verifyBoundaryScan();
packDist();
