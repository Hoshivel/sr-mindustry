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
  assert.deepEqual(iconDims, { width: 128, height: 128 }, "icon.png must be 128x128");

  const expectedBlocks = [
    "sr-flame-pylon.png",
    "sr-frost-obelisk.png",
    "sr-vine-snare.png",
    "sr-rift-repulsor.png",
    "sr-bastion-wall.png",
    "sr-star-conduit.png"
  ];
  for (const f of expectedBlocks) {
    const dims = readPngDimensions(fs.readFileSync(path.join(ROOT, "sprites/blocks", f)));
    assert.deepEqual(dims, { width: 64, height: 64 }, `${f} must be 64x64`);
  }
  console.log("[PASS] 1. PNG determinism & dimension checks passed.");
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

    // Whitespace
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

    // Single-line comment
    if (ch === "/" && next === "/") {
      i += 2;
      col += 2;
      while (i < n && src[i] !== "\n") {
        i++;
        col++;
      }
      continue;
    }

    // Multi-line comment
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

    // Template literal (forbidden!)
    if (ch === "`") {
      throw new Error(`${filename}:${line}:${col}: Forbidden ES6 template literal backtick`);
    }

    // String literal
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

    // Regex literal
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

    // Number literal (reject ES2021 numeric separators like 1_000)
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

    // Identifier / keyword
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

    // Multi-char punctuators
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

    // 1. Validate parseability via vm.Script
    new vm.Script(src, { filename: rel });

    // 2. Token-level strict ES5 / Rhino checks
    const tokens = tokenizeJS(src, rel);
    const braceStack = [];

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const prev = tokens[i - 1];
      const next = tokens[i + 1];

      // Forbidden operators
      if (tok.type === "punct" && ["=>", "...", "**", "?.", "??"].includes(tok.value)) {
        throw new Error(`${rel}:${tok.line}:${tok.col}: Forbidden ES6+ operator '${tok.value}'`);
      }

      // Trailing comma before } or ]
      if (tok.type === "punct" && tok.value === "," && next && next.type === "punct" && (next.value === "}" || next.value === "]")) {
        throw new Error(`${rel}:${tok.line}:${tok.col}: Forbidden trailing comma before '${next.value}'`);
      }

      // Forbidden keywords/globals (when not property name after '.')
      if (tok.type === "ident" && forbiddenKeywords.has(tok.value)) {
        const isProp = prev && prev.type === "punct" && prev.value === ".";
        if (!isProp) {
          throw new Error(`${rel}:${tok.line}:${tok.col}: Forbidden ES6+ identifier '${tok.value}'`);
        }
      }

      // Forbidden Object/Array/Number/Math static methods
      if (tok.type === "ident" && next && next.type === "punct" && next.value === "." && tokens[i + 2]?.type === "ident") {
        const pair = `${tok.value}.${tokens[i + 2].value}`;
        if (forbiddenPairs.has(pair)) {
          throw new Error(`${rel}:${tok.line}:${tok.col}: Forbidden ES6+ method '${pair}'`);
        }
      }

      // Forbidden prototype methods: .includes(, .find(, etc.
      if (tok.type === "ident" && forbiddenMethods.has(tok.value)) {
        if (prev && prev.type === "punct" && prev.value === "." && next && next.type === "punct" && next.value === "(") {
          throw new Error(`${rel}:${tok.line}:${tok.col}: Forbidden ES6+ method '.${tok.value}('`);
        }
      }

      // Destructuring in var declarations: var { ... } or var [ ... ]
      if (tok.type === "ident" && tok.value === "var" && next && next.type === "punct" && (next.value === "{" || next.value === "[")) {
        throw new Error(`${rel}:${tok.line}:${tok.col}: Forbidden ES6 destructuring in var declaration`);
      }

      // Default params / destructuring in function params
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

      // for..of check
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

      // Optional catch binding: catch { ... }
      if (tok.type === "ident" && tok.value === "catch" && next && next.type === "punct" && next.value === "{") {
        throw new Error(`${rel}:${tok.line}:${tok.col}: Forbidden ES2019 optional catch binding`);
      }

      // Track object literal contexts to catch computed keys & shorthand properties/methods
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
        // Computed property key: { [expr]: ... }
        if (tok.type === "punct" && (tok.value === "{" || tok.value === ",") && next && next.type === "punct" && next.value === "[") {
          throw new Error(`${rel}:${next.line}:${next.col}: Forbidden ES6 computed property key`);
        }
        // Shorthand property or method: { foo, bar } or { foo() {} }
        if (tok.type === "punct" && (tok.value === "{" || tok.value === ",") && next && next.type === "ident") {
          const afterKey = tokens[i + 2];
          if (afterKey && afterKey.type === "punct" && (afterKey.value === "," || afterKey.value === "}" || afterKey.value === "(")) {
            throw new Error(`${rel}:${next.line}:${next.col}: Forbidden ES6 shorthand property/method '${next.value}'`);
          }
        }
      }

      // Disallow Math.random inside core-reactions.js engine
      if (rel === "core-reactions.js" && tok.type === "ident" && tok.value === "Math" && next?.value === "." && tokens[i + 2]?.value === "random") {
        throw new Error(`${rel}:${tok.line}:${tok.col}: Forbidden non-deterministic Math.random in core engine`);
      }
    }
  }

  console.log(`[PASS] 2. Strict Rhino ES5 lexer check passed on ${jsFiles.length} script(s).`);
}

// ---------- 3. Recursive-Descent HJSON Parser & Validator ----------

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
    i += 3; // skip '''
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
    i++; // [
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
    if (braced) i++; // {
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
  assert.ok(String(modHjson.description).includes("https://sr.hoshivel.com/?utm_source=sr_mindustry&utm_medium=mod_about"));
  assert.ok(String(modHjson.description).includes("https://demo.sr.hoshivel.com/?utm_source=sr_mindustry&utm_medium=mod_about"));

  const statusFiles = listFilesRecursive(path.join(ROOT, "content/status")).filter((f) => f.endsWith(".hjson"));
  const validStatuses = new Set();
  const validFx = new Set(["burning", "freezing", "sporeSlowed", "hitFlameSmall", "hitBulletColor"]);
  const validSounds = new Set(["flame", "laser", "sap", "pulseBlast"]);
  const validItems = new Set(["copper", "lead", "silicon", "graphite", "titanium", "metaglass"]);
  const validBulletTypes = new Set(["BasicBulletType", "LaserBoltBulletType"]);
  const validCategories = new Set(["turret", "defense", "effect"]);
  const validResearch = new Set(["duo", "copper-wall-large", "core-shard"]);

  for (const rel of statusFiles) {
    const id = path.basename(rel, ".hjson");
    const parsed = parseHjson(fs.readFileSync(path.join(ROOT, "content/status", rel), "utf8"), rel);
    assert.ok(parsed.name, `${rel}: missing name`);
    assert.ok(parsed.color, `${rel}: missing color`);
    assert.ok(validFx.has(parsed.effect), `${rel}: invalid effect '${parsed.effect}'`);
    validStatuses.add(id);
  }

  const blockFiles = listFilesRecursive(path.join(ROOT, "content/blocks")).filter((f) => f.endsWith(".hjson"));
  const blockIds = [];
  for (const rel of blockFiles) {
    const id = path.basename(rel, ".hjson");
    blockIds.push(id);
    const parsed = parseHjson(fs.readFileSync(path.join(ROOT, "content/blocks", rel), "utf8"), rel);
    assert.ok(["PowerTurret", "Wall"].includes(parsed.type), `${rel}: invalid block type '${parsed.type}'`);
    assert.equal(parsed.size, 2, `${rel}: block size must be 2 for 64x64 sprite`);
    assert.ok(typeof parsed.health === "number" && parsed.health > 0, `${rel}: invalid health`);
    assert.ok(validCategories.has(parsed.category), `${rel}: invalid category '${parsed.category}'`);
    assert.ok(validResearch.has(parsed.research), `${rel}: invalid research '${parsed.research}'`);
    assert.ok(Array.isArray(parsed.requirements) && parsed.requirements.length > 0, `${rel}: requirements missing`);
    for (const req of parsed.requirements) {
      const [item, count] = String(req).split("/");
      assert.ok(validItems.has(item), `${rel}: non-standard item '${item}'`);
      assert.ok(Number(count) > 0, `${rel}: invalid item count in '${req}'`);
    }

    const spritePath = path.join(ROOT, "sprites/blocks", `${id}.png`);
    assert.ok(fs.existsSync(spritePath), `${rel}: missing matching sprite sprites/blocks/${id}.png`);

    if (parsed.type === "PowerTurret") {
      assert.ok(validSounds.has(parsed.shootSound), `${rel}: invalid shootSound '${parsed.shootSound}'`);
      assert.ok(parsed.consumes && parsed.consumes.power > 0, `${rel}: missing consumes.power`);
      assert.ok(parsed.shootType && validBulletTypes.has(parsed.shootType.type), `${rel}: invalid shootType.type`);
      if (parsed.shootType.status) {
        assert.ok(validStatuses.has(parsed.shootType.status), `${rel}: unknown status '${parsed.shootType.status}'`);
      }
      if (parsed.shootType.hitEffect) {
        assert.ok(validFx.has(parsed.shootType.hitEffect), `${rel}: invalid hitEffect`);
      }
      if (parsed.shootType.despawnEffect) {
        assert.ok(validFx.has(parsed.shootType.despawnEffect), `${rel}: invalid despawnEffect`);
      }
    }
  }

  console.log(`[PASS] 3. HJSON validation passed (${statusFiles.length} statuses, ${blockFiles.length} blocks).`);
  return { statusIds: Array.from(validStatuses), blockIds };
}

// ---------- 4. 4-Locale Bundle Parity Check ----------

function parseProperties(buf, filename) {
  // Reject UTF-8 BOM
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

// ---------- 5. Unit Tests & Mock Mindustry Runtime Tests ----------

function verifyUnitTests(enBundle) {
  // 5A. Load core-reactions.js in sandbox where Math.random throws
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
    Object,
    Array,
    String,
    Number,
    Boolean,
    isFinite,
    isNaN,
    console
  });
  vm.runInContext(coreSrc, coreCtx, { filename: "core-reactions.js" });
  const core = coreMod.exports;

  // Test all 5 elemental reactions + cooldown + null guard
  assert.equal(core.evaluateTurretReaction(null, null).totalBonusDamage, 0);

  let st = core.createUnitMarkState();
  core.evaluateTurretReaction(st, { element: "vine", nowMs: 100 });
  let r = core.evaluateTurretReaction(st, { element: "flame", nowMs: 200 });
  assert.ok(r.reactions.some((x) => x.id === "vine_burn"), "vine_burn must trigger");
  // Cooldown guard
  core.evaluateTurretReaction(st, { element: "vine", nowMs: 250 });
  r = core.evaluateTurretReaction(st, { element: "flame", nowMs: 300 });
  assert.ok(!r.reactions.some((x) => x.id === "vine_burn"), "vine_burn must respect cooldown");

  st = core.createUnitMarkState();
  core.evaluateTurretReaction(st, { element: "frost", nowMs: 100 });
  core.evaluateTurretReaction(st, { element: "frost", nowMs: 200 });
  r = core.evaluateTurretReaction(st, { element: "frost", nowMs: 300 });
  assert.ok(r.reactions.some((x) => x.id === "frost_shatter") && r.consumeFrost, "frost_shatter must trigger on 3rd stack");

  st = core.createUnitMarkState();
  core.evaluateTurretReaction(st, { element: "flame", nowMs: 100 });
  r = core.evaluateTurretReaction(st, { element: "frost", nowMs: 200 });
  assert.ok(r.reactions.some((x) => x.id === "steam_blind") && r.applyBlind, "steam_blind must trigger");

  st = core.createUnitMarkState();
  r = core.evaluateTurretReaction(st, { element: "rift", nowMs: 100, nearWall: true });
  assert.ok(r.reactions.some((x) => x.id === "wall_slam"), "wall_slam must trigger near wall");

  st = core.createUnitMarkState();
  core.evaluateTurretReaction(st, { element: "vine", nowMs: 100 });
  r = core.evaluateTurretReaction(st, { element: "rift", nowMs: 200, nearVine: true });
  assert.ok(r.reactions.some((x) => x.id === "scatter_trap") && r.spreadVine, "scatter_trap must trigger with vine");

  // Test all 6 puzzles solvable within par!
  assert.equal(core.PUZZLES.length, 6, "Must have exactly 6 puzzles");
  for (let pIdx = 0; pIdx < core.PUZZLES.length; pIdx++) {
    const pDef = core.PUZZLES[pIdx];
    const g = core.createPuzzleGame(pIdx);
    for (const mv of pDef.solutionMoves) {
      const res = core.placeRune(g, mv.r, mv.c, mv.rune);
      assert.equal(res.ok, true, `Puzzle ${pDef.id} move (${mv.r},${mv.c},${mv.rune}) failed: ${res.reason}`);
    }
    assert.equal(g.phase, "won", `Puzzle ${pDef.id} did not reach won phase (enemies left: ${core.countLivingEnemies(g)})`);
    assert.equal(core.countLivingEnemies(g), 0, `Puzzle ${pDef.id} still has living enemies`);
    assert.ok(g.moves <= pDef.par, `Puzzle ${pDef.id} took ${g.moves} moves > par ${pDef.par}`);
  }

  // Test edge cases, loss state, and reset
  const gEdge = core.createPuzzleGame(0);
  assert.equal(core.placeRune(gEdge, -1, 0, "flame").ok, false);
  assert.equal(core.placeRune(gEdge, 0, 2, "flame").ok, false); // occupied by enemy
  assert.equal(core.placeRune(gEdge, 0, 0, "bogus").ok, false);
  assert.equal(core.placeRune(gEdge, 0, 0, "wall").ok, false); // budget 0
  core.placeRune(gEdge, 5, 5, "flame");
  core.placeRune(gEdge, 5, 4, "flame");
  core.placeRune(gEdge, 5, 3, "frost");
  assert.equal(gEdge.phase, "lost", "Wasting all 3 moves should enter lost state");
  const gReset = core.resetGame(gEdge);
  assert.equal(gReset.phase, "playing");
  assert.equal(gReset.moves, 0);

  // Test seeded PRNG determinism
  const r1 = core.createRng(98765);
  const r2 = core.createRng(98765);
  const seq1 = [r1.nextUint32(), r1.nextUint32(), r1.nextUint32()];
  const seq2 = [r2.nextUint32(), r2.nextUint32(), r2.nextUint32()];
  assert.deepEqual(seq1, seq2, "Seeded PRNG must be deterministic");

  // Test Endless mode + relic draft (check determinism & 3 distinct relics)
  const eg1 = core.createEndlessGame(20260711);
  const eg2 = core.createEndlessGame(20260711);
  assert.deepEqual(eg1.enemies, eg2.enemies, "Endless wave 1 must be deterministic");
  assert.ok(core.RELICS.length >= 6, "Must have at least 6 relics");

  // Test M6: prioritize unowned relics & real duplicate mastery bonus
  const eg4 = core.createEndlessGame(777);
  eg4.relics = ["ember_core", "glacier_lens", "thorn_sigil", "bastion_echo"];
  eg4.enemies.splice(1);
  eg4.enemies[0].hp = 2;
  const r4 = eg4.enemies[0].r > 0 ? eg4.enemies[0].r - 1 : eg4.enemies[0].r + 1;
  const c4 = eg4.enemies[0].c;
  eg4.tiles[r4][c4] = ".";
  core.placeRune(eg4, r4, c4, "flame");
  assert.equal(eg4.phase, "relic_draft");
  assert.ok(eg4.draftOptions.includes("rift_capacitor"), "M6: unowned relic rift_capacitor must be prioritized");
  assert.ok(eg4.draftOptions.includes("astral_conduit"), "M6: unowned relic astral_conduit must be prioritized");
  const ownedOptIdx = eg4.draftOptions.findIndex((id) => eg4.relics.includes(id));
  assert.ok(ownedOptIdx >= 0, "M6: 3rd slot falls back to an owned relic when only 2 unowned remain");
  eg4.breaches = 1;
  const scoreBeforeDup = eg4.score;
  const dupRes = core.selectRelic(eg4, ownedOptIdx);
  assert.equal(dupRes.ok, true);
  assert.equal(dupRes.duplicateBonus, true, "M6: selecting an owned relic must grant duplicateBonus");
  assert.ok(eg4.score >= scoreBeforeDup + 150, "M6: duplicate relic must award +150 score bonus");
  assert.equal(eg4.breaches, 0, "M6: duplicate relic must repair 1 breach when breached");
  assert.ok(eg4.masteryStacks >= 1, "M6: duplicate relic must increment masteryStacks");

  // Test L4: resetGame preserves custom endless initialSeed
  const egCustom = core.createEndlessGame(424242);
  egCustom.moves = 2;
  const egCustomReset = core.resetGame(egCustom);
  assert.equal(egCustomReset.initialSeed, 424242, "L4: resetGame must keep initialSeed");
  assert.deepEqual(egCustomReset.enemies, core.createEndlessGame(424242).enemies, "L4: resetGame must regenerate same seeded wave");

  // Test M2 core bastion boost
  const stBastion = core.createUnitMarkState();
  const rWall = core.evaluateTurretReaction(stBastion, { element: "rift", nowMs: 100, nearWall: true, nearBastion: false });
  assert.equal(rWall.totalBonusDamage, 46, "Wall slam on normal wall = 46");
  const stBastion2 = core.createUnitMarkState();
  const rBast = core.evaluateTurretReaction(stBastion2, { element: "rift", nowMs: 100, nearWall: true, nearBastion: true });
  assert.equal(rBast.totalBonusDamage, 62, "M2: Wall slam on sr-bastion-wall = 62");

  // 5B. Mock Mindustry Runtime for scripts/main.js
  const listeners = new Map();
  const openedURIs = [];
  let hudButtons = [];
  let hudAnchors = [];
  let menuButtons = [];
  let lastDialog = null;
  let fakeTime = 1000;
  let mockUnits = [];
  let mockStatusObjs = {
    "sr-mindustry-sr-wildfire-burn": { name: "sr-mindustry-sr-wildfire-burn" },
    "sr-mindustry-sr-frost-marked": { name: "sr-mindustry-sr-frost-marked" },
    "sr-mindustry-sr-vine-rooted": { name: "sr-mindustry-sr-vine-rooted" }
  };

  function makeMockTable() {
    const table = {
      buttons: [],
      labels: [],
      children: [],
      paneCalls: 0,
      anchor: "",
      clear() {
        this.buttons = [];
        this.labels = [];
        this.children = [];
        this.paneCalls = 0;
      },
      clearChildren() {
        this.clear();
      },
      row() {
        return this;
      },
      top() { this.anchor += "top,"; return this; },
      bottom() { this.anchor += "bottom,"; return this; },
      left() { this.anchor += "left,"; return this; },
      right() { this.anchor += "right,"; return this; },
      marginTop() { return this; },
      marginRight() { return this; },
      marginBottom() { return this; },
      marginLeft() { return this; },
      table() {
        const sub = makeMockTable();
        this.children.push(sub);
        return { get: () => sub };
      },
      pane(fn) {
        this.paneCalls += 1;
        const body = makeMockTable();
        this.children.push(body);
        if (typeof fn === "function") fn(body);
        return {
          grow() { return this; },
          get: () => body
        };
      },
      add(text) {
        this.labels.push(String(text));
        return {
          wrap() { return this; },
          width() { return this; }
        };
      },
      button(label, onClick) {
        const btn = { label: String(label), onClick };
        this.buttons.push(btn);
        return {
          size() { return this; },
          height() { return this; }
        };
      }
    };
    return table;
  }

  function findButtonsRecursive(tbl) {
    let out = [...tbl.buttons];
    for (const sub of tbl.children) {
      out.push(...findButtonsRecursive(sub));
    }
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
      lastDialog = this;
    }
    addCloseButton() { this.hasClose = true; }
    show() { this.shown = true; }
  }

  const ClientLoadEvent = function ClientLoadEvent() {};
  const TapEvent = function TapEvent() {};
  const UnitDamageEvent = function UnitDamageEvent() {};

  const mainMod = { exports: {} };
  const mainCtx = vm.createContext({
    module: mainMod,
    exports: mainMod.exports,
    require: (id) => {
      if (id === "core-reactions" || id === "./core-reactions" || id === "sr-mindustry/core-reactions") {
        return core;
      }
      throw new Error(`Unexpected require: ${id}`);
    },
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
    ClientLoadEvent,
    TapEvent,
    UnitDamageEvent,
    BaseDialog: MockBaseDialog,
    Table: makeMockTable,
    Time: { millis: () => fakeTime },
    Date,
    StatusEffects: { slow: { name: "slow" } },
    Log: { info() {}, err(m) { throw new Error(`Mod Log.err: ${m}`); } },
    Sounds: { pulseBlast: { play() {} }, sap: { play() {} } },
    Core: {
      bundle: {
        has: (k) => enBundle.has(k),
        get: (k) => enBundle.get(k) || k
      },
      app: {
        openURI: (u) => openedURIs.push(u)
      }
    },
    Vars: {
      tilesize: 8,
      ui: {
        hudGroup: {
          fill(fn) {
            const t = makeMockTable();
            fn(t);
            hudButtons.push(...t.buttons);
            hudAnchors.push(t.anchor);
          }
        },
        menufrag: {
          addButton(label, fn) {
            menuButtons.push({ label, onClick: fn });
          }
        }
      },
      world: {
        tileWorld() { return null; }
      },
      content: {
        statusEffect(id) { return mockStatusObjs[id] || null; }
      }
    },
    Groups: {
      unit: {
        each(fn) {
          for (const u of mockUnits) fn(u);
        }
      }
    },
    Math,
    Object,
    Array,
    String,
    Number,
    Boolean,
    isFinite,
    isNaN,
    console
  });

  const mainSrc = fs.readFileSync(path.join(ROOT, "scripts/main.js"), "utf8");
  vm.runInContext(mainSrc, mainCtx, { filename: "main.js" });
  const mainApi = mainMod.exports;

  // Trigger ClientLoadEvent & verify M4 bottom-left anchor
  mainCtx.Events.fire(ClientLoadEvent, {});
  assert.ok(hudButtons.length >= 1, "HUD button must be installed on ClientLoadEvent");
  assert.ok(hudAnchors[0].includes("bottom,left,"), `M4: HUD button must sit bottom-left, got '${hudAnchors[0]}'`);
  assert.ok(menuButtons.length >= 1, "Menu button must be installed on ClientLoadEvent");

  // Trigger TapEvent on sr-star-conduit
  mainCtx.Events.fire(TapEvent, {
    tile: {
      block: () => ({ name: "sr-mindustry-sr-star-conduit" })
    }
  });
  assert.ok(lastDialog && lastDialog.shown, "TapEvent on sr-star-conduit must open Astrolabe dialog");
  assert.ok(lastDialog.cont.paneCalls >= 1, "M5: Dialog body must be wrapped in ScrollPane via cont.pane()");

  // Verify switching tabs & playing Puzzle 1 move on UI grid
  let allBtns = findButtonsRecursive(lastDialog.cont);
  const gridBtns = allBtns.filter((b) => b.label === "." || b.label.startsWith("E") || b.label.includes("V"));
  assert.ok(gridBtns.length >= 36, "Astrolabe must render 6x6 grid (36 tiles)");
  const gridTable = findGridTableRecursive(lastDialog.cont);
  assert.ok(gridTable && gridTable.buttons.length === 36, "Grid table must have exactly 36 cell buttons");
  gridTable.buttons[2 * 6 + 2].onClick();
  assert.equal(mainApi.uiState.board.moves, 1, "Clicking grid cell must place selected rune");
  assert.ok(mainApi.uiState.board.reactionsCount >= 1, "Puzzle 1 move at (2,2) with Flame must trigger vine_burn");

  // Switch to Reactions tab
  allBtns = findButtonsRecursive(lastDialog.cont);
  const codexBtn = allBtns.find((b) => b.label === "Reactions");
  assert.ok(codexBtn, "Reactions tab button must exist");
  codexBtn.onClick();
  assert.equal(mainApi.uiState.activeTab, "codex");

  // Switch to About tab and click all 4 links
  allBtns = findButtonsRecursive(lastDialog.cont);
  const aboutBtn = allBtns.find((b) => b.label === "About");
  assert.ok(aboutBtn, "About tab button must exist");
  aboutBtn.onClick();
  assert.equal(mainApi.uiState.activeTab, "about");

  const aboutBtns = findButtonsRecursive(lastDialog.cont).filter(
    (b) => !["Astrolabe", "Reactions", "About"].includes(b.label)
  );
  assert.equal(aboutBtns.length, 4, "About tab must render 4 ecosystem link buttons");
  for (const lb of aboutBtns) lb.onClick();
  assert.equal(openedURIs.length, 4);
  for (const u of openedURIs) {
    assert.ok(u.includes("utm_source=sr_mindustry&utm_medium=mod_about"), `Missing exact UTM on URL: ${u}`);
  }

  // Trigger UnitDamageEvent combos WITH recursive re-entry simulation
  let reentered = 0;
  const mockUnit = {
    id: 42,
    x: 100,
    y: 100,
    health: 500,
    dead: false,
    team: "crux",
    nearWall: true,
    nearBastion: true,
    damageCalls: 0,
    unapplied: [],
    applied: [],
    unapply(s) { this.unapplied.push(s.name || s); },
    apply(s) { this.applied.push(s.name || s); },
    damagePierce(amt) {
      this.damageCalls += 1;
      assert.ok(amt > 0);
      if (reentered < 2) {
        reentered += 1;
        mainCtx.Events.fire(UnitDamageEvent, {
          unit: mockUnit,
          element: "flame"
        });
      }
    }
  };

  const beforeRx = mainApi.getReactionTriggerCount();
  mainCtx.Events.fire(UnitDamageEvent, { unit: mockUnit, element: "vine" });
  fakeTime += 500;
  mainCtx.Events.fire(UnitDamageEvent, { unit: mockUnit, element: "flame" });
  assert.ok(mainApi.getReactionTriggerCount() > beforeRx, "Live UnitDamageEvent must fire vine_burn");
  assert.equal(mainApi.isApplyingReactionDamage(), false, "Recursion guard must reset after damage");
  assert.equal(mockUnit.damageCalls, 1, "Recursion guard must block re-entrant bonus damage calls");

  // H1 & M2 regression: fresh unit vine -> rift near enemy ally + friendly player unit
  const vineUnit = {
    id: 44, x: 100, y: 100, health: 500, dead: false, team: "crux",
    nearWall: true, nearBastion: true, damageCalls: 0,
    unapplied: [], applied: [],
    unapply(s) { this.unapplied.push(s.name || s); },
    apply(s) { this.applied.push(s.name || s); },
    damagePierce(amt) { this.damageCalls += amt; }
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
  mockUnits = [vineUnit, enemyAlly, playerUnit];

  fakeTime += 500;
  mainCtx.Events.fire(UnitDamageEvent, { unit: vineUnit, element: "vine" });
  fakeTime += 500;
  mainCtx.Events.fire(UnitDamageEvent, { unit: vineUnit, element: "rift" });
  assert.equal(vineUnit.damageCalls, 82, "M2: rift on vined unit near Bastion Wall = 62 (wall_slam) + 20 (scatter_trap)");
  assert.ok(enemyAlly.applied.includes("sr-mindustry-sr-vine-rooted"), "H1: scatter_trap must apply vine status to nearby enemy ally");
  assert.equal(enemyAlly.damageTaken, 82, "M2: AoE reaction must damage nearby enemy ally (62 + 20)");
  assert.equal(playerUnit.applied.length, 0, "H1: scatter_trap must NOT mark friendly player unit");
  assert.equal(playerUnit.damageTaken, 0, "M2: AoE reaction must NOT damage friendly player unit");

  // H2 regression: 1 frost hit + 2 vanilla Duo copper bullets must trigger ZERO shatter
  const duoVictim = {
    id: 77, x: 200, y: 200, health: 200, dead: false, team: "crux",
    damageCalls: 0,
    hasEffect() { return true; },
    damagePierce() { this.damageCalls += 1; }
  };
  mockUnits = [duoVictim];
  fakeTime += 500;
  mainCtx.Events.fire(UnitDamageEvent, {
    unit: duoVictim,
    bullet: { team: "sharded", type: { status: mockStatusObjs["sr-mindustry-sr-frost-marked"], knockback: 0 } }
  });
  fakeTime += 500;
  mainCtx.Events.fire(UnitDamageEvent, {
    unit: duoVictim,
    bullet: { team: "sharded", owner: { block: { name: "duo" } }, type: { status: { name: "none" }, knockback: 0.1 } }
  });
  fakeTime += 500;
  mainCtx.Events.fire(UnitDamageEvent, {
    unit: duoVictim,
    bullet: { team: "sharded", owner: { block: { name: "duo" } }, type: { status: { name: "none" }, knockback: 0.1 } }
  });
  assert.equal(duoVictim.damageCalls, 0, "H2: Vanilla Duo bullets must NEVER trigger frost_shatter");

  // M2 regression: 3 frost hits trigger consumeFrost -> unapply(sFrost)
  const frostVictim = {
    id: 78, x: 300, y: 300, health: 200, dead: false, team: "crux",
    damageCalls: 0, unapplied: [],
    unapply(s) { this.unapplied.push(s.name || s); },
    damagePierce() { this.damageCalls += 1; }
  };
  mockUnits = [frostVictim];
  for (let fh = 0; fh < 3; fh++) {
    fakeTime += 500;
    mainCtx.Events.fire(UnitDamageEvent, {
      unit: frostVictim,
      bullet: { team: "sharded", type: { status: mockStatusObjs["sr-mindustry-sr-frost-marked"], knockback: 0 } }
    });
  }
  assert.equal(frostVictim.damageCalls, 1, "M2: 3 frost hits must trigger frost_shatter");
  assert.ok(frostVictim.unapplied.includes("sr-mindustry-sr-frost-marked"), "M2: frost_shatter must call unapply(sFrost)");

  // M1 regression: dead unit, NaN coordinates, friendly fire trigger ZERO damage
  const deadUnit = { id: 81, x: 10, y: 10, health: 0, dead: true, team: "crux", damageCalls: 0, damagePierce() { this.damageCalls += 1; } };
  const nanUnit = { id: 82, x: NaN, y: 10, health: 100, dead: false, team: "crux", damageCalls: 0, damagePierce() { this.damageCalls += 1; } };
  const ffUnit = { id: 83, x: 10, y: 10, health: 100, dead: false, team: "sharded", damageCalls: 0, damagePierce() { this.damageCalls += 1; } };
  fakeTime += 500;
  mainCtx.Events.fire(UnitDamageEvent, { unit: deadUnit, element: "rift", nearWall: true });
  mainCtx.Events.fire(UnitDamageEvent, { unit: nanUnit, element: "rift", nearWall: true });
  mainCtx.Events.fire(UnitDamageEvent, {
    unit: ffUnit,
    bullet: { team: "sharded", type: { status: mockStatusObjs["sr-mindustry-sr-wildfire-burn"], knockback: 18 } }
  });
  assert.equal(deadUnit.damageCalls, 0, "M1: dead unit must not trigger reactions");
  assert.equal(nanUnit.damageCalls, 0, "M1: NaN coordinate unit must not trigger reactions");
  assert.equal(ffUnit.damageCalls, 0, "M1: friendly fire must not trigger reactions");

  // L3 regression: strict MAX_TRACKED_UNITS (256) bound at every insertion
  mockUnits = [];
  for (let uid = 1000; uid < 1260; uid++) {
    fakeTime += 100;
    mainCtx.Events.fire(UnitDamageEvent, { unit: { id: uid, x: 0, y: 0, health: 100, dead: false, team: "crux" }, element: "frost" });
    assert.ok(mainApi.getTrackedUnitCount() <= 256, `L3: Tracked unit count exceeded 256 at uid=${uid}: ${mainApi.getTrackedUnitCount()}`);
  }

  console.log("[PASS] 5. Core reaction tests, 6/6 puzzle par proofs, endless draft & mock runtime regression tests passed.");
}

// ---------- 6. Public-Repo Boundary Scan ----------

function verifyBoundaryScan() {
  const skipExt = new Set([".png", ".zip", ".jpg", ".webp", ".woff2"]);
  const forbiddenPatterns = [
    // BOUNDARY_PATTERNS_START
    { name: "GitHub token", re: /\b(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/ },
    { name: "AWS key", re: /\bAKIA[0-9A-Z]{16}\b/ },
    { name: "Private key block", re: /BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/ },
    { name: "Private host path", re: /\/home\/[a-zA-Z0-9_-]+\// },
    { name: "Internal workspace ref", re: /\.\.\/workspace\b/ },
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
      // Only exempt the regex definitions block itself, not the whole file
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
  // DOS fixed epoch: 1980-01-01 00:00:00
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
    local.writeUInt32LE(0x04034b50, 0); // local header sig
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 flag
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28); // extra len

    localParts.push(local, nameBuf, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); // central dir sig
    central.writeUInt16LE(20, 4); // version made by
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(0x0800, 8); // UTF-8 flag
    central.writeUInt16LE(8, 10); // deflate
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30); // extra len
    central.writeUInt16LE(0, 32); // comment len
    central.writeUInt16LE(0, 34); // disk number
    central.writeUInt16LE(0, 36); // internal attrs
    central.writeUInt32LE(0, 38); // external attrs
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

  const zipName = `sr-mindustry-${VERSION}.zip`;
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
