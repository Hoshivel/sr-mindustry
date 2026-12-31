/*
 * Shattered Realms: Elemental Maze TD v1.0.0 - Mindustry Rhino Entrypoint
 * Strict ES5 / Rhino-compatible JavaScript (Mindustry v7 146+ & v8 160+, PC & Android).
 */

(function() {
  "use strict";

  function loadCore() {
    var candidates = ["core-reactions", "./core-reactions", "sr-mindustry/core-reactions"];
    var i;
    if (typeof require === "function") {
      for (i = 0; i < candidates.length; i++) {
        try {
          var mod = require(candidates[i]);
          if (mod && mod.evaluateTurretReaction) {
            return mod;
          }
        } catch (err) {
          // try next specifier
        }
      }
    }
    if (typeof SRCoreReactions !== "undefined" && SRCoreReactions) {
      return SRCoreReactions;
    }
    return null;
  }

  var core = loadCore();
  if (!core) {
    if (typeof Log !== "undefined" && Log && typeof Log.err === "function") {
      Log.err("[sr-mindustry] Failed to load core-reactions module.");
    }
    return;
  }

  var CONDUIT_SHORT = "sr-star-conduit";
  var CONDUIT_FULL = "sr-mindustry-sr-star-conduit";
  var BASTION_SHORT = "sr-bastion-wall";
  var BASTION_FULL = "sr-mindustry-sr-bastion-wall";
  var TECTONIC_SHORT = "sr-tectonic-pylon";
  var TECTONIC_FULL = "sr-mindustry-sr-tectonic-pylon";
  var CRYO_MENDER_SHORT = "sr-cryo-mender";
  var CRYO_MENDER_FULL = "sr-mindustry-sr-cryo-mender";

  var STATUS_BURN = "sr-wildfire-burn";
  var STATUS_FROST = "sr-frost-marked";
  var STATUS_VINE = "sr-vine-rooted";
  var STATUS_PERMAFROST = "sr-permafrost-shatter";
  var STATUS_STORM = "sr-electrified-mist";
  var STATUS_ASTRAL = "sr-astral-vulnerable";

  var ALLOWED_URI_PREFIXES = [
    "https://demo.sr.hoshivel.com/",
    "https://sr.hoshivel.com/",
    "https://hoshivel.com/"
  ];
  var ALLOWED_GITHUB_REPO = "https://github.com/Hoshivel/sr-mindustry";

  var MAX_TRACKED_UNITS = 256;
  var MARK_TTL_MS = 18000;

  var unitMarks = {};
  var trackedUnitCount = 0;
  var markOpCounter = 0;
  var applyingReactionDamage = false;
  var reactionTriggerCounter = 0;

  var dialogInstance = null;
  var tileStyleCache = {};
  var richStyleCache = {};
  var tintCache = {};

  var DEFAULT_SQUAD = ["hakuto", "sekien", "aoiro"];
  var uiState = {
    activeTab: "campaign",
    sandboxSubView: "sandbox",
    showSquadPicker: false,
    selectedRune: "flame",
    campaign: core.createCampaign(20261231, DEFAULT_SQUAD),
    trial: core.createTrialGame(0),
    bestTrialStars: {},
    sandbox: core.createSandbox("wildfire"),
    hudButtonAdded: false,
    menuButtonAdded: false
  };

  // -------------------------------------------------------------------------
  // Rhino Functional Wrappers & Environment Guards
  // -------------------------------------------------------------------------

  function asRunnable(fn) {
    if (typeof run === "function") {
      return run(fn);
    }
    return fn;
  }

  function asCons(fn) {
    if (typeof cons === "function") {
      return cons(fn);
    }
    return fn;
  }

  function asBoolp(fn) {
    if (typeof boolp === "function") {
      return boolp(fn);
    }
    return fn;
  }

  function isHeadless() {
    return typeof Vars !== "undefined" && Vars && Boolean(Vars.headless);
  }

  function isMobile() {
    return typeof Vars !== "undefined" && Vars && Boolean(Vars.mobile);
  }

  function isNetClient() {
    try {
      if (typeof Vars !== "undefined" && Vars && Vars.net && typeof Vars.net.client === "function") {
        return Boolean(Vars.net.client());
      }
    } catch (err) {
      return false;
    }
    return false;
  }

  function isStatePlaying() {
    try {
      if (typeof Vars !== "undefined" && Vars && Vars.state && typeof Vars.state.isPlaying === "function") {
        return Boolean(Vars.state.isPlaying());
      }
    } catch (err) {
      return false;
    }
    return true;
  }

  function tr(key, fallback) {
    try {
      if (typeof Core !== "undefined" && Core && Core.bundle) {
        if (typeof Core.bundle.has === "function" && Core.bundle.has(key)) {
          return String(Core.bundle.get(key));
        }
        if (typeof Core.bundle.get === "function") {
          var val = String(Core.bundle.get(key));
          if (val && val !== "???" + key + "???") {
            return val;
          }
        }
      }
    } catch (err) {
      // safe fallback
    }
    return fallback !== undefined ? fallback : key;
  }

  function nowMillis() {
    try {
      if (typeof Time !== "undefined" && Time && typeof Time.millis === "function") {
        return Number(Time.millis());
      }
    } catch (err) {
      // ignore
    }
    return Date.now();
  }

  function logInfo(msg) {
    try {
      if (typeof Log !== "undefined" && Log && typeof Log.info === "function") {
        Log.info("[sr-mindustry] " + msg);
      }
    } catch (err) {
      // ignore
    }
  }

  function logErr(msg) {
    try {
      if (typeof Log !== "undefined" && Log && typeof Log.err === "function") {
        Log.err("[sr-mindustry] " + msg);
      }
    } catch (err) {
      // ignore
    }
  }

  function isAllowedOfficialURI(url) {
    if (typeof url !== "string" || url.length === 0) return false;
    var i;
    for (i = 0; i < url.length; i++) {
      var code = url.charCodeAt(i);
      if (code <= 32 || code === 127 || code === 92) {
        return false;
      }
    }
    for (i = 0; i < ALLOWED_URI_PREFIXES.length; i++) {
      if (url.indexOf(ALLOWED_URI_PREFIXES[i]) === 0) {
        return true;
      }
    }
    if (url.indexOf(ALLOWED_GITHUB_REPO) === 0) {
      if (url.length === ALLOWED_GITHUB_REPO.length) return true;
      var nextCh = url.charAt(ALLOWED_GITHUB_REPO.length);
      if (nextCh === "/" || nextCh === "?" || nextCh === "#") {
        return true;
      }
    }
    return false;
  }

  function safeOpenURI(url) {
    if (isHeadless()) return false;
    if (!isAllowedOfficialURI(url)) return false;
    try {
      if (typeof Core !== "undefined" && Core && Core.app && typeof Core.app.openURI === "function") {
        Core.app.openURI(url);
        return true;
      }
    } catch (err) {
      logErr("Failed to open URI: " + String(err));
    }
    return false;
  }

  function resolveSound(candidates) {
    var i;
    if (typeof Sounds === "undefined" || !Sounds) return null;
    for (i = 0; i < candidates.length; i++) {
      var nm = candidates[i];
      if (Sounds[nm] && Sounds[nm] !== Sounds.none) {
        return Sounds[nm];
      }
    }
    return null;
  }

  function playSafeSound(candidates) {
    if (isHeadless()) return;
    try {
      var list = typeof candidates === "string" ? [candidates] : candidates;
      var snd = resolveSound(list);
      if (snd && typeof snd.play === "function") {
        snd.play(0.35);
      }
    } catch (err) {
      // ignore audio failures
    }
  }

  function patchCrossVersionBlockSounds() {
    if (typeof Vars === "undefined" || !Vars || !Vars.content || typeof Vars.content.block !== "function") {
      return;
    }
    var mappings = [
      { id: "sr-flame-pylon", sounds: ["shootFlame", "flame", "shoot"] },
      { id: "sr-frost-obelisk", sounds: ["shootLaser", "laser", "shoot"] },
      { id: "sr-vine-snare", sounds: ["shootSap", "sap", "shoot"] },
      { id: "sr-rift-repulsor", sounds: ["shockwaveTower", "pulseBlast", "explosion"] },
      { id: "sr-storm-capacitor", sounds: ["shootArc", "spark", "shoot"] },
      { id: "sr-astral-prism", sounds: ["shootLancer", "laser", "shoot"] },
      { id: "sr-tectonic-pylon", sounds: ["shockwaveTower", "pulseBlast", "explosion"] }
    ];
    var i;
    for (i = 0; i < mappings.length; i++) {
      try {
        var blk = Vars.content.block(core.MOD_ID + "-" + mappings[i].id) || Vars.content.block(mappings[i].id);
        var snd = resolveSound(mappings[i].sounds);
        if (blk && snd) {
          blk.shootSound = snd;
        }
      } catch (err) {
        // non-fatal across v7/v8 differences
      }
    }
  }

  function blockNameEquals(block, shortName, fullName) {
    if (!block || !block.name) return false;
    var name = String(block.name);
    return name === shortName || name === fullName;
  }

  function getUnitId(unit) {
    if (!unit) return null;
    if (typeof unit.id === "number" || typeof unit.id === "string") {
      return "u:" + String(unit.id);
    }
    return null;
  }

  function clearUnitMarks() {
    unitMarks = {};
    trackedUnitCount = 0;
    markOpCounter = 0;
  }

  function pruneUnitMarks(nowMs, forceDropToMakeRoom) {
    var keys = Object.keys(unitMarks);
    var i;
    var count = 0;
    for (i = 0; i < keys.length; i++) {
      var k = keys[i];
      var st = unitMarks[k];
      if (!st || (nowMs - (st.lastHitMs || 0)) > MARK_TTL_MS) {
        delete unitMarks[k];
      } else {
        count += 1;
      }
    }
    var targetMax = forceDropToMakeRoom ? (MAX_TRACKED_UNITS - 1) : MAX_TRACKED_UNITS;
    if (count > targetMax) {
      keys = Object.keys(unitMarks);
      keys.sort(function(a, b) {
        var ta = unitMarks[a] ? (unitMarks[a].lastHitMs || 0) : 0;
        var tb = unitMarks[b] ? (unitMarks[b].lastHitMs || 0) : 0;
        return ta - tb;
      });
      var dropCount = count - targetMax;
      for (i = 0; i < dropCount && i < keys.length; i++) {
        delete unitMarks[keys[i]];
      }
      count = Object.keys(unitMarks).length;
    }
    trackedUnitCount = count;
  }

  function getOrCreateMark(unitId, nowMs) {
    markOpCounter += 1;
    var isNew = !Object.prototype.hasOwnProperty.call(unitMarks, unitId);
    if (markOpCounter >= 120 || (isNew && trackedUnitCount >= MAX_TRACKED_UNITS)) {
      markOpCounter = 0;
      pruneUnitMarks(nowMs, isNew && trackedUnitCount >= MAX_TRACKED_UNITS);
    }
    if (isNew && !Object.prototype.hasOwnProperty.call(unitMarks, unitId)) {
      unitMarks[unitId] = core.createUnitMarkState();
      trackedUnitCount += 1;
    }
    return unitMarks[unitId];
  }

  function statusMatches(statusObj, shortName) {
    if (!statusObj) return false;
    var n = statusObj.name ? String(statusObj.name) : String(statusObj);
    return n === shortName || n === (core.MOD_ID + "-" + shortName);
  }

  function lookupStatus(shortName) {
    try {
      if (typeof Vars !== "undefined" && Vars && Vars.content && typeof Vars.content.statusEffect === "function") {
        return Vars.content.statusEffect(core.MOD_ID + "-" + shortName) || null;
      }
    } catch (err) {
      return null;
    }
    return null;
  }

  function isLivingUnit(unit) {
    if (!unit) return false;
    if (unit.dead) return false;
    if (typeof unit.isValid === "function" && !unit.isValid()) return false;
    if (typeof unit.health === "number" && unit.health <= 0) return false;
    if (typeof unit.x !== "number" || typeof unit.y !== "number") return false;
    if (!isFinite(unit.x) || !isFinite(unit.y)) return false;
    return true;
  }

  function detectElementFromOwner(bullet) {
    if (!bullet || !bullet.owner) return null;
    var blk = bullet.owner.block;
    if (!blk && bullet.owner.tile && typeof bullet.owner.tile.block === "function") {
      blk = bullet.owner.tile.block();
    } else if (!blk && bullet.owner.tile) {
      blk = bullet.owner.tile.block;
    }
    if (!blk || !blk.name) return null;
    if (blockNameEquals(blk, "sr-flame-pylon", "sr-mindustry-sr-flame-pylon")) return "flame";
    if (blockNameEquals(blk, "sr-frost-obelisk", "sr-mindustry-sr-frost-obelisk")) return "frost";
    if (blockNameEquals(blk, "sr-vine-snare", "sr-mindustry-sr-vine-snare")) return "vine";
    if (blockNameEquals(blk, "sr-rift-repulsor", "sr-mindustry-sr-rift-repulsor")) return "rift";
    if (blockNameEquals(blk, "sr-storm-capacitor", "sr-mindustry-sr-storm-capacitor")) return "storm";
    if (blockNameEquals(blk, "sr-astral-prism", "sr-mindustry-sr-astral-prism")) return "astral";
    return null;
  }

  function detectElementFromEvent(e) {
    if (!e) return null;
    if (e.element && typeof e.element === "string") {
      return e.element;
    }
    if (!e.bullet) return null;

    if (e.bullet.type && e.bullet.type.status) {
      if (statusMatches(e.bullet.type.status, STATUS_BURN)) return "flame";
      if (statusMatches(e.bullet.type.status, STATUS_FROST)) return "frost";
      if (statusMatches(e.bullet.type.status, STATUS_VINE)) return "vine";
      if (statusMatches(e.bullet.type.status, STATUS_STORM)) return "storm";
      if (statusMatches(e.bullet.type.status, STATUS_ASTRAL)) return "astral";
    }
    var fromOwner = detectElementFromOwner(e.bullet);
    if (fromOwner) return fromOwner;

    if (e.bullet.type && typeof e.bullet.type.knockback === "number" && e.bullet.type.knockback >= 12) {
      return "rift";
    }
    return null;
  }

  function getWorldContext(unit) {
    var ctx = {
      nearWall: false,
      nearBastion: false,
      nearTectonic: false,
      nearCryoMender: false
    };
    if (!unit) return ctx;
    if (typeof unit.nearTectonic === "boolean" && unit.nearTectonic) {
      ctx.nearTectonic = true;
      ctx.nearWall = true;
    }
    if (typeof unit.nearBastion === "boolean" && unit.nearBastion) {
      ctx.nearBastion = true;
      ctx.nearWall = true;
    }
    if (typeof unit.nearCryoMender === "boolean" && unit.nearCryoMender) {
      ctx.nearCryoMender = true;
    }
    if (typeof unit.nearWall === "boolean") {
      ctx.nearWall = unit.nearWall || ctx.nearBastion || ctx.nearTectonic;
      return ctx;
    }
    try {
      if (typeof Vars === "undefined" || !Vars || !Vars.world || typeof Vars.world.tileWorld !== "function") {
        return ctx;
      }
      var tileSize = Vars.tilesize || 8;
      var offsets = [
        [-tileSize * 1.6, 0],
        [tileSize * 1.6, 0],
        [0, -tileSize * 1.6],
        [0, tileSize * 1.6],
        [-tileSize * 3.5, 0],
        [tileSize * 3.5, 0],
        [0, -tileSize * 3.5],
        [0, tileSize * 3.5]
      ];
      var i;
      for (i = 0; i < offsets.length; i++) {
        var t = Vars.world.tileWorld(unit.x + offsets[i][0], unit.y + offsets[i][1]);
        if (t) {
          var blk = typeof t.block === "function" ? t.block() : t.block;
          if (blockNameEquals(blk, TECTONIC_SHORT, TECTONIC_FULL)) {
            ctx.nearWall = true;
            ctx.nearTectonic = true;
          } else if (blockNameEquals(blk, BASTION_SHORT, BASTION_FULL)) {
            ctx.nearWall = true;
            ctx.nearBastion = true;
          } else if (blockNameEquals(blk, CRYO_MENDER_SHORT, CRYO_MENDER_FULL)) {
            ctx.nearCryoMender = true;
          } else if (i < 4 && typeof t.solid === "function" && t.solid()) {
            ctx.nearWall = true;
          }
        }
      }
    } catch (err) {
      return ctx;
    }
    return ctx;
  }

  function applyUnitBonusDamage(unit, amount) {
    if (!unit || amount <= 0) return;
    if (typeof unit.damagePierce === "function") {
      unit.damagePierce(amount);
    } else if (typeof unit.damage === "function") {
      unit.damage(amount);
    }
  }

  function handleUnitDamage(e) {
    if (applyingReactionDamage) return;
    if (isNetClient()) return;
    if (!isStatePlaying()) return;
    if (!e || !isLivingUnit(e.unit)) return;
    if (e.bullet && e.bullet.team && e.unit.team && e.bullet.team === e.unit.team) {
      return;
    }
    var unitId = getUnitId(e.unit);
    if (!unitId) return;

    var element = detectElementFromEvent(e);
    if (!element) return;

    var nowMs = nowMillis();
    var state = getOrCreateMark(unitId, nowMs);
    var worldCtx = getWorldContext(e.unit);
    var res = core.evaluateTurretReaction(state, {
      element: element,
      nowMs: nowMs,
      cooldownMs: 350,
      nearWall: worldCtx.nearWall,
      nearBastion: worldCtx.nearBastion,
      nearTectonic: worldCtx.nearTectonic,
      nearCryoMender: worldCtx.nearCryoMender,
      nearVine: Boolean(e.nearVine || state.vine > 0)
    });

    if (!res.reactions || res.reactions.length === 0) return;

    var sFrost = lookupStatus(STATUS_FROST);
    var sVine = lookupStatus(STATUS_VINE);
    var sPermafrost = lookupStatus(STATUS_PERMAFROST);
    var sStorm = lookupStatus(STATUS_STORM);
    var sAstral = lookupStatus(STATUS_ASTRAL);
    var blindStatus = sFrost || (typeof StatusEffects !== "undefined" && StatusEffects ? StatusEffects.slow : null);

    applyingReactionDamage = true;
    try {
      reactionTriggerCounter += res.reactions.length;
      if (res.consumeFrost && sFrost && typeof e.unit.unapply === "function") {
        e.unit.unapply(sFrost);
      }
      if (res.applyPermafrost && sPermafrost && typeof e.unit.apply === "function") {
        e.unit.apply(sPermafrost, 180);
      }
      if (res.applyBlind && blindStatus && typeof e.unit.apply === "function") {
        e.unit.apply(blindStatus, 120);
      }
      if (res.applyAstral && sAstral && typeof e.unit.apply === "function") {
        e.unit.apply(sAstral, 300);
      }
      if (res.totalBonusDamage > 0) {
        applyUnitBonusDamage(e.unit, res.totalBonusDamage);
      }

      if (typeof Groups !== "undefined" && Groups && Groups.unit && typeof Groups.unit.each === "function") {
        var rIdx;
        for (rIdx = 0; rIdx < res.reactions.length; rIdx++) {
          var rx = res.reactions[rIdx];
          if (rx.radius > 0 && rx.bonusDamage > 0) {
            (function(radius, dmg) {
              var r2 = radius * radius;
              Groups.unit.each(asCons(function(other) {
                if (!isLivingUnit(other) || other === e.unit || other.team !== e.unit.team) return;
                var dx = other.x - e.unit.x;
                var dy = other.y - e.unit.y;
                if ((dx * dx + dy * dy) <= r2) {
                  applyUnitBonusDamage(other, dmg);
                }
              }));
            })(rx.radius, rx.bonusDamage);
          }
        }

        if (res.spreadVine) {
          Groups.unit.each(asCons(function(other) {
            if (!isLivingUnit(other) || other === e.unit || other.team !== e.unit.team) return;
            var dx = other.x - e.unit.x;
            var dy = other.y - e.unit.y;
            if ((dx * dx + dy * dy) <= (60 * 60)) {
              var oId = getUnitId(other);
              if (oId) {
                getOrCreateMark(oId, nowMs).vine = 1;
              }
              if (sVine && typeof other.apply === "function") {
                other.apply(sVine, 240);
              }
            }
          }));
        }

        if (res.spreadStorm) {
          Groups.unit.each(asCons(function(other) {
            if (!isLivingUnit(other) || other === e.unit || other.team !== e.unit.team) return;
            var dx = other.x - e.unit.x;
            var dy = other.y - e.unit.y;
            if ((dx * dx + dy * dy) <= (64 * 64)) {
              var oId2 = getUnitId(other);
              if (oId2) {
                getOrCreateMark(oId2, nowMs).storm = 1;
              }
              if (sStorm && typeof other.apply === "function") {
                other.apply(sStorm, 200);
              }
            }
          }));
        }
      }
      playSafeSound(["shockwaveTower", "pulseBlast", "explosion"]);
    } finally {
      applyingReactionDamage = false;
    }
  }

  function handleTap(e) {
    if (isHeadless()) return;
    if (!e || !e.tile) return;
    if (e.player && typeof Vars !== "undefined" && Vars && Vars.player && e.player !== Vars.player) {
      return;
    }
    var blk = typeof e.tile.block === "function" ? e.tile.block() : e.tile.block;
    if (blockNameEquals(blk, CONDUIT_SHORT, CONDUIT_FULL)) {
      openAstrolabeDialog("campaign");
    }
  }

  // -------------------------------------------------------------------------
  // Celestial-Atlas UI Helpers (Desktop 2-Col + Mobile Narrow + Sprite Cells)
  // -------------------------------------------------------------------------

  function getResponsiveWidth() {
    try {
      if (typeof Core !== "undefined" && Core && Core.graphics && typeof Core.graphics.getWidth === "function") {
        var scl = (typeof Scl !== "undefined" && Scl && typeof Scl.scl === "function") ? Number(Scl.scl(1)) : 1;
        if (!scl || !isFinite(scl) || scl <= 0) scl = 1;
        var logicalW = Core.graphics.getWidth() / scl;
        var target = Math.floor(logicalW - 40);
        if (target < 320) return 320;
        if (target > 1120) return 1120;
        return target;
      }
    } catch (err) {
      // fallback
    }
    return 980;
  }

  function getTouchHeight(desktopH) {
    var base = desktopH || 48;
    if (isMobile()) {
      return Math.max(52, base);
    }
    return Math.max(48, base);
  }

  function getTintedBg(hexStr) {
    if (Object.prototype.hasOwnProperty.call(tintCache, hexStr)) {
      return tintCache[hexStr];
    }
    try {
      if (typeof Tex !== "undefined" && Tex && Tex.whiteui && typeof Tex.whiteui.tint === "function" &&
          typeof Color !== "undefined" && Color && typeof Color.valueOf === "function") {
        var d = Tex.whiteui.tint(Color.valueOf(hexStr));
        tintCache[hexStr] = d;
        return d;
      }
    } catch (err) {
      // ignore in mock
    }
    tintCache[hexStr] = null;
    return null;
  }

  function getTileButtonStyle(bgHex, overHex, downHex) {
    var key = bgHex + "|" + overHex + "|" + downHex;
    if (Object.prototype.hasOwnProperty.call(tileStyleCache, key)) {
      return tileStyleCache[key];
    }
    try {
      if (typeof TextButton !== "undefined" && TextButton && TextButton.TextButtonStyle &&
          typeof Styles !== "undefined" && Styles && Styles.defaultt) {
        var st = new TextButton.TextButtonStyle(Styles.defaultt);
        var upD = getTintedBg(bgHex);
        var ovD = getTintedBg(overHex);
        var dnD = getTintedBg(downHex);
        if (upD) st.up = upD;
        if (ovD) st.over = ovD;
        if (dnD) st.down = dnD;
        tileStyleCache[key] = st;
        return st;
      }
    } catch (err) {
      // fallback to default button
    }
    tileStyleCache[key] = null;
    return null;
  }

  function getRichButtonStyle(bgHex, overHex, downHex) {
    var key = bgHex + "|" + overHex + "|" + downHex;
    if (Object.prototype.hasOwnProperty.call(richStyleCache, key)) {
      return richStyleCache[key];
    }
    try {
      if (typeof Button !== "undefined" && Button && Button.ButtonStyle &&
          typeof Styles !== "undefined" && Styles && Styles.defaultb) {
        var st = new Button.ButtonStyle(Styles.defaultb);
        var upD = getTintedBg(bgHex);
        var ovD = getTintedBg(overHex);
        var dnD = getTintedBg(downHex);
        if (upD) st.up = upD;
        if (ovD) st.over = ovD;
        if (dnD) st.down = dnD;
        richStyleCache[key] = st;
        return st;
      }
    } catch (err) {
      // fallback
    }
    richStyleCache[key] = null;
    return null;
  }

  function findAtlasRegion(name) {
    try {
      if (typeof Core !== "undefined" && Core && Core.atlas && typeof Core.atlas["find"] === "function") {
        var reg = Core.atlas["find"](name);
        if (reg && (typeof reg.found !== "function" || reg.found())) {
          return reg;
        }
      }
    } catch (err) {
      // ignore
    }
    return null;
  }

  function makeTable(parent, bgHex) {
    var tbl = null;
    var cell = null;
    if (parent && typeof parent.table === "function") {
      cell = parent.table();
      tbl = (cell && typeof cell.get === "function") ? cell.get() : cell;
    } else if (typeof Table === "function") {
      tbl = new Table();
    }
    if (tbl && bgHex && typeof tbl.background === "function") {
      var bg = getTintedBg(bgHex);
      if (bg) tbl.background(bg);
    }
    return tbl;
  }

  function makeColumnTable(parent, bgHex, padVal) {
    var tbl = null;
    if (parent && typeof parent.table === "function") {
      var cell = parent.table();
      if (cell && typeof cell.top === "function") cell.top();
      if (cell && padVal && typeof cell.pad === "function") cell.pad(padVal);
      tbl = (cell && typeof cell.get === "function") ? cell.get() : cell;
    } else if (typeof Table === "function") {
      tbl = new Table();
    }
    if (tbl && bgHex && typeof tbl.background === "function") {
      var bg = getTintedBg(bgHex);
      if (bg) tbl.background(bg);
    }
    if (tbl && typeof tbl.top === "function") tbl.top();
    return tbl;
  }

  function addLabel(tbl, text, wrapWidth) {
    if (!tbl || typeof tbl.add !== "function") return null;
    var cell = tbl.add(String(text));
    if (cell && wrapWidth && typeof cell.wrap === "function") {
      cell.wrap().width(wrapWidth);
    }
    if (cell && typeof cell.pad === "function") {
      cell.pad(2);
    }
    return cell;
  }

  function addButton(tbl, label, onClick, w, h, customStyle) {
    if (!tbl || typeof tbl.button !== "function") return null;
    var cell = customStyle
      ? tbl.button(String(label), customStyle, asRunnable(onClick))
      : tbl.button(String(label), asRunnable(onClick));
    if (cell && w && h && typeof cell.size === "function") {
      cell.size(w, h);
    } else if (cell && h && typeof cell.height === "function") {
      cell.height(h);
    }
    if (cell && typeof cell.pad === "function") {
      cell.pad(2);
    }
    return cell;
  }

  function addSpriteTileButton(gridTbl, iconRegion, caption, onClick, w, h, cols) {
    if (iconRegion && typeof Button !== "undefined" && Button && Button.ButtonStyle && gridTbl && typeof gridTbl.button === "function") {
      var richStyle = getRichButtonStyle(cols.bg, cols.over, cols.down);
      if (richStyle) {
        var iconSz = h >= 64 ? 26 : 20;
        var cell = gridTbl.button(asCons(function(btn) {
          if (typeof btn.image === "function") {
            var ic = btn.image(iconRegion);
            if (ic && typeof ic.size === "function") ic.size(iconSz, iconSz);
          }
          if (typeof btn.row === "function") btn.row();
          if (typeof btn.add === "function") {
            var lc = btn.add(String(caption));
            if (lc && typeof lc.fontScale === "function") {
              lc.fontScale(w < 58 ? 0.72 : 0.82);
            }
          }
        }), richStyle, asRunnable(onClick));
        if (cell && typeof cell.size === "function") cell.size(w, h);
        if (cell && typeof cell.pad === "function") cell.pad(1);
        return cell;
      }
    }
    var txtStyle = getTileButtonStyle(cols.bg, cols.over, cols.down);
    return addButton(gridTbl, caption, onClick, w, h, txtStyle);
  }

  function clearTable(tbl) {
    if (tbl && typeof tbl.clear === "function") {
      tbl.clear();
    } else if (tbl && typeof tbl.clearChildren === "function") {
      tbl.clearChildren();
    }
  }

  function formatStatusBadges(u) {
    var out = "";
    if (u.burn) out += "[#ff8547]F[]";
    if (u.frost > 0) out += "[#66dcff]I" + u.frost + "[]";
    if (u.vine) out += "[#6ee67c]V[]";
    if (u.storm) out += "[#5ce6ff]S[]";
    if (u.astral) out += "[#f5d07a]A[]";
    if (u.blind) out += "[#d9eeff]B[]";
    return out;
  }

  function pickHeroSprite(heroId) {
    var map = {
      hakuto: core.MOD_ID + "-sr-frost-marked",
      sekien: core.MOD_ID + "-sr-wildfire-burn",
      shadow: core.MOD_ID + "-sr-rift-repulsor-preview",
      aoiro: core.MOD_ID + "-sr-vine-rooted",
      kaijin: core.MOD_ID + "-sr-astral-vulnerable"
    };
    var nm = Object.prototype.hasOwnProperty.call(map, heroId) ? map[heroId] : (core.MOD_ID + "-sr-emblem");
    return findAtlasRegion(nm) || findAtlasRegion(core.MOD_ID + "-sr-emblem");
  }

  function pickEnemySprite(enemy) {
    if (!enemy) return null;
    if (enemy.boss) return findAtlasRegion(core.MOD_ID + "-sr-tectonic-pylon") || findAtlasRegion(core.MOD_ID + "-sr-emblem");
    if (enemy.astral) return findAtlasRegion(core.MOD_ID + "-sr-astral-vulnerable");
    if (enemy.storm) return findAtlasRegion(core.MOD_ID + "-sr-electrified-mist");
    if (enemy.frost > 0) return findAtlasRegion(core.MOD_ID + "-sr-frost-marked");
    if (enemy.vine) return findAtlasRegion(core.MOD_ID + "-sr-vine-rooted");
    if (enemy.burn) return findAtlasRegion(core.MOD_ID + "-sr-wildfire-burn");
    return null;
  }

  function pickTerrainSprite(tile) {
    if (!tile) return null;
    if (tile.terrain === "wall") return findAtlasRegion(core.MOD_ID + "-sr-bastion-wall");
    if (tile.terrain === "vine") return findAtlasRegion(core.MOD_ID + "-sr-vine-rooted");
    if (tile.terrain === "mist") return findAtlasRegion(core.MOD_ID + "-sr-electrified-mist");
    if (tile.rune === "flame") return findAtlasRegion(core.MOD_ID + "-sr-flame-pylon-preview");
    if (tile.rune === "frost") return findAtlasRegion(core.MOD_ID + "-sr-frost-obelisk-preview");
    if (tile.rune === "storm") return findAtlasRegion(core.MOD_ID + "-sr-storm-capacitor-preview");
    if (tile.rune === "rift") return findAtlasRegion(core.MOD_ID + "-sr-rift-repulsor-preview");
    return null;
  }

  function tileColorsForCell(tile, highlight) {
    if (highlight === "active") return { bg: "4a3d1e", over: "665429", down: "7d6833" };
    if (highlight === "move") return { bg: "1f473a", over: "2c6653", down: "367d66" };
    if (highlight === "target") return { bg: "4d2230", over: "6b2e42", down: "823850" };
    if (tile.terrain === "wall") return { bg: "3d4963", over: "4c5b7a", down: "596a8f" };
    if (tile.terrain === "cliff") return { bg: "0c0f1c", over: "161c33", down: "1f2745" };
    if (tile.terrain === "vine") return { bg: "1b3d26", over: "275736", down: "316e44" };
    if (tile.terrain === "mist") return { bg: "14384f", over: "1d5070", down: "25658c" };
    if (tile.elev >= 2) return { bg: "2c3b5c", over: "3a4e78", down: "486094" };
    return { bg: "182138", over: "223052", down: "2b3c66" };
  }

  function formatTerrainTag(tile) {
    if (tile.terrain === "wall") return tr("sr.tile.wall", "[#9aa8c7]WALL[]");
    if (tile.terrain === "vine") return tr("sr.tile.vine", "[#6ee67c]VINE[]");
    if (tile.terrain === "mist") return tr("sr.tile.mist", "[#5ce6ff]MIST[]");
    if (tile.terrain === "cliff") return tr("sr.tile.cliff", "[#a580ff]CLIFF[]");
    if (tile.rune) {
      var meta = core.RUNE_META[tile.rune];
      return meta ? "[" + meta.color + "]" + meta.symbol + "[]" : "*";
    }
    if (tile.elev >= 2) return "[#f5d07a]^25%[]";
    return "[#6b7a9e].[]";
  }

  function formatStarString(stars) {
    var out = "";
    var i;
    for (i = 0; i < 3; i++) {
      out += i < stars ? "[#f5d07a]*[]" : "[#495673].[]";
    }
    return out;
  }

  // -------------------------------------------------------------------------
  // Tab 1: 5-Hero Tactical Campaign + 6-Stage Branching Constellation
  // -------------------------------------------------------------------------

  function renderCampaignTab(content, panelW) {
    var camp = uiState.campaign;
    var btnH = getTouchHeight(48);
    var twoCol = !isMobile() && panelW >= 820;
    var isNarrow = panelW < 580;
    var node = core.getCampaignNodeById(camp.currentNodeId);
    var stageTitle = node ? tr(node.nameKey, node.id) : tr("sr.campaign.constellation", "Constellation Map");
    var campaignEnded = camp.phase === "campaign_won" || camp.phase === "campaign_lost";
    if (campaignEnded) {
      uiState.showSquadPicker = false;
    }

    var boardHost = content;
    var ctrlHost = content;
    var ctrlW = panelW;
    var cellW = Math.max(48, Math.min(82, Math.floor((panelW - 24) / 6)));
    var cellH = getTouchHeight(54);

    if (twoCol && (camp.phase === "battle" || campaignEnded)) {
      var split = makeTable(content);
      boardHost = makeColumnTable(split, "101628", 4);
      ctrlHost = makeColumnTable(split, null, 4);
      cellW = panelW < 960 ? 68 : 74;
      cellH = panelW < 960 ? 66 : 70;
      ctrlW = Math.max(412, panelW - (cellW * 6 + 34));
    }

    // Campaign Header Banner (in right col on desktop, top on mobile/map)
    var header = makeTable(ctrlHost, "141c33");
    addLabel(header, "[#f5d07a]" + tr("sr.campaign.title", "Starpath Break") + "[] — [#8ce0ff]" + stageTitle + "[]", ctrlW - 24);
    if (typeof header.row === "function") header.row();
    var statLine =
      tr("sr.ui.stage", "Stage") + ": " + camp.stageNum + "/6 | " +
      tr("sr.ui.turn", "Turn") + ": " + camp.turn + " | " +
      tr("sr.ui.ap", "AP") + ": [#f5d07a]" + camp.ap + "/" + camp.maxAp + "[] | " +
      tr("sr.ui.score", "Score") + ": " + camp.score + " | " +
      tr("sr.ui.relics", "Relics") + ": " + camp.relics.length + "/8";
    addLabel(header, statLine, ctrlW - 24);
    if (typeof ctrlHost.row === "function") ctrlHost.row();

    // Top controls: Constellation toggle (strict state-machine guard), 5-Hero Squad, Reset
    var ctrlRow = makeTable(ctrlHost);
    var canToggleMap = camp.phase === "battle" || (camp.phase === "map" && core.canResumeCampaignBattle(camp));
    var ctrlBtnW = isNarrow ? Math.floor((ctrlW - 20) / 2) : Math.floor((ctrlW - 24) * 0.39);
    var squadBtnW = isNarrow ? ctrlBtnW : Math.floor((ctrlW - 24) * 0.37);
    var resetBtnW = isNarrow ? ctrlBtnW : Math.max(88, (ctrlW - 24) - ctrlBtnW - squadBtnW);
    addButton(ctrlRow, (canToggleMap ? "" : "[#687694]") + tr("sr.campaign.btn_map", "Constellation") + (canToggleMap ? "" : "[]"), function() {
      if (camp.phase === "battle") {
        camp.phase = "map";
        rebuildDialog();
      } else if (camp.phase === "map" && core.canResumeCampaignBattle(camp)) {
        camp.phase = "battle";
        rebuildDialog();
      }
    }, ctrlBtnW, btnH);
    if (!campaignEnded) {
      addButton(ctrlRow, tr("sr.campaign.btn_roster", "5-Hero Squad"), function() {
        uiState.showSquadPicker = !uiState.showSquadPicker;
        rebuildDialog();
      }, squadBtnW, btnH);
    }
    if (isNarrow && typeof ctrlRow.row === "function") ctrlRow.row();
    addButton(ctrlRow, tr("sr.ui.reset", "Reset"), function() {
      var ids = [camp.squad[0].id, camp.squad[1].id, camp.squad[2].id];
      uiState.campaign = core.createCampaign(camp.initialSeed, ids);
      uiState.showSquadPicker = false;
      rebuildDialog();
    }, resetBtnW, btnH);
    if (typeof ctrlHost.row === "function") ctrlHost.row();

    // Optional 5-Hero Squad Picker panel (hidden when campaign ended)
    if (uiState.showSquadPicker && !campaignEnded) {
      var pickerBox = makeTable(ctrlHost, "192340");
      addLabel(pickerBox, "[#f5d07a]" + tr("sr.campaign.roster_hint", "Assign 3 of 5 Shattered Realms Heroes:") + "[]", ctrlW - 24);
      if (typeof pickerBox.row === "function") pickerBox.row();
      var slotIdx;
      var heroCols = isNarrow ? 3 : 5;
      var heroBtnW = Math.max(76, Math.floor((ctrlW - 36) / heroCols));
      for (slotIdx = 0; slotIdx < 3; slotIdx++) {
        (function(sIdx) {
          addLabel(pickerBox, tr("sr.ui.slot", "Slot") + " " + (sIdx + 1) + ":", ctrlW - 24);
          if (typeof pickerBox.row === "function") pickerBox.row();
          var rowTbl = makeTable(pickerBox);
          var hi;
          for (hi = 0; hi < core.HEROES.length; hi++) {
            (function(heroDef, hPos) {
              var chosen = camp.squad[sIdx].id === heroDef.id;
              var hLbl = (chosen ? "[#f5d07a]*" : "[" + heroDef.color + "]") + tr(heroDef.nameKey, heroDef.id) + "[]";
              addButton(rowTbl, hLbl, function() {
                var sw = core.swapCampaignHero(uiState.campaign, sIdx, heroDef.id);
                if (sw && sw.ok) playSafeSound(["uiButton", "click"]);
                rebuildDialog();
              }, heroBtnW, btnH);
              if (isNarrow && hPos === 2 && typeof rowTbl.row === "function") {
                rowTbl.row();
              }
            })(core.HEROES[hi], hi);
          }
          if (typeof pickerBox.row === "function") pickerBox.row();
        })(slotIdx);
      }
      if (typeof ctrlHost.row === "function") ctrlHost.row();
    }

    // 3-Hero Active Squad Strip
    var squadRow = makeTable(ctrlHost);
    var squadCardW = Math.max(96, Math.floor((ctrlW - 24) / 3));
    var si;
    for (si = 0; si < camp.squad.length; si++) {
      (function(slot) {
        var h = camp.squad[slot];
        var active = slot === camp.activeHeroIndex;
        var hText = (active ? "[#f5d07a]> " : "[" + h.color + "]") + tr(h.nameKey, h.id) + "[]\n" +
          "HP " + h.hp + "/" + h.maxHp + (h.shield > 0 ? "+" + h.shield : "") + "\nU:" + h.ult + "%";
        var hStyle = active
          ? getTileButtonStyle("40341a", "594824", "705b2e")
          : getTileButtonStyle("19233d", "253459", "314473");
        addButton(squadRow, hText, function() {
          core.switchCampaignHero(uiState.campaign, slot);
          playSafeSound(["uiButton", "click"]);
          rebuildDialog();
        }, squadCardW, getTouchHeight(64), hStyle);
      })(si);
    }
    if (typeof ctrlHost.row === "function") ctrlHost.row();

    // Branching Constellation Map View
    if (camp.phase === "map") {
      var mapBox = makeTable(content, "131b33");
      addLabel(mapBox, "[#f5d07a]" + tr("sr.campaign.map_title", "6-Stage Branching Constellation — Choose an Unlocked Star Node:") + "[]", panelW - 24);
      if (typeof mapBox.row === "function") mapBox.row();
      var ni;
      var nodeCols = isNarrow ? 1 : 2;
      var nodeBtnW = Math.floor((panelW - 36) / nodeCols);
      var nodeGrid = makeTable(mapBox);
      for (ni = 0; ni < core.CAMPAIGN_NODES.length; ni++) {
        (function(nd, pos) {
          var unlocked = camp.unlockedNodes.indexOf(nd.id) !== -1;
          var cleared = camp.clearedNodes.indexOf(nd.id) !== -1;
          var canEnter = unlocked && !cleared;
          var tag = cleared ? "[#6ee67c]OK[]" : (nd.isBoss ? "[#ff5e6c]BOSS[]" : (unlocked ? "[#f5d07a]OPEN[]" : "[#687694]LOCK[]"));
          var lbl = "S" + nd.stageNum + " " + tr(nd.nameKey, nd.id) + "\n" + tag;
          var st = cleared
            ? getTileButtonStyle("1a3625", "1a3625", "1a3625")
            : (canEnter ? getTileButtonStyle("263459", "35497d", "425c9c") : getTileButtonStyle("141926", "141926", "141926"));
          addButton(nodeGrid, lbl, function() {
            if (canEnter) {
              var enRes = core.enterCampaignNode(uiState.campaign, nd.id);
              if (enRes && enRes.ok) playSafeSound(["uiButton", "click"]);
              rebuildDialog();
            }
          }, nodeBtnW, getTouchHeight(54), st);
          if ((nodeCols === 1 || pos % 2 === 1) && typeof nodeGrid.row === "function") {
            nodeGrid.row();
          }
        })(core.CAMPAIGN_NODES[ni], ni);
      }
      if (typeof content.row === "function") content.row();
      return;
    }

    // Relic Draft Phase
    if (camp.phase === "relic_draft") {
      var draftBox = makeTable(content, "1d2442");
      addLabel(draftBox, "[#f5d07a]" + tr("sr.ui.draft_title", "Stage Cleared! Choose 1 Relic:") + "[]", panelW - 24);
      if (typeof draftBox.row === "function") draftBox.row();
      var draftRow = makeTable(draftBox);
      var draftCols = isNarrow ? 1 : 3;
      var draftW = Math.floor((panelW - 36) / draftCols);
      var di;
      for (di = 0; di < camp.draftOptions.length; di++) {
        (function(optIdx) {
          var rel = core.getRelicById(camp.draftOptions[optIdx]);
          var rLabel = rel
            ? "[" + rel.color + "]" + tr(rel.nameKey, rel.id) + "[]\n" + tr(rel.descKey, "")
            : camp.draftOptions[optIdx];
          addButton(draftRow, rLabel, function() {
            core.chooseCampaignRelic(uiState.campaign, optIdx);
            playSafeSound(["uiUnlock", "uiButton", "click"]);
            rebuildDialog();
          }, draftW, getTouchHeight(78));
          if (draftCols === 1 && typeof draftRow.row === "function") draftRow.row();
        })(di);
      }
      if (typeof content.row === "function") content.row();
      return;
    }

    // Victory / Defeat banner
    if (camp.phase === "campaign_won") {
      addLabel(ctrlHost, "[#f5d07a]" + tr("sr.campaign.won", "STAR COLOSSUS VANQUISHED! Score: ") + camp.score + "[]", ctrlW - 20);
      if (typeof ctrlHost.row === "function") ctrlHost.row();
    } else if (camp.phase === "campaign_lost") {
      addLabel(ctrlHost, "[#ff5e6c]" + tr("sr.campaign.lost", "Squad Fallen! Press Reset to launch a new constellation run.") + "[]", ctrlW - 20);
      if (typeof ctrlHost.row === "function") ctrlHost.row();
    }

    // Active Hero Action Mode Bar: Card / Move / Ultimate / End Turn
    var activeHero = camp.squad[camp.activeHeroIndex] || camp.squad[0];
    var actRow = makeTable(ctrlHost);
    var actCols = isNarrow ? 2 : 4;
    var actW = Math.floor((ctrlW - 24) / actCols);
    addButton(actRow, (camp.actionMode === "card" ? "[#f5d07a]*" : "") + tr("sr.campaign.mode_card", "Card"), function() {
      camp.actionMode = "card";
      rebuildDialog();
    }, actW, btnH);
    addButton(actRow, (camp.actionMode === "move" ? "[#6ee67c]*" : "") + tr("sr.campaign.mode_move", "Move (1AP)"), function() {
      camp.actionMode = "move";
      rebuildDialog();
    }, actW, btnH);
    if (isNarrow && typeof actRow.row === "function") actRow.row();
    var ultReady = activeHero && activeHero.hp > 0 && activeHero.ult >= 100;
    var ultLabel = (ultReady ? "[#f5d07a]" : "[#7c8aa6]") + tr("sr.campaign.mode_ult", "ULT") + " " + (activeHero ? activeHero.ult : 0) + "%[]";
    addButton(actRow, ultLabel, function() {
      if (ultReady) {
        camp.actionMode = "ult";
        rebuildDialog();
      }
    }, actW, btnH, ultReady ? getTileButtonStyle("4d3d19", "6e5724", "85692b") : null);
    addButton(actRow, tr("sr.campaign.end_turn", "End Turn"), function() {
      core.endCampaignTurn(uiState.campaign);
      playSafeSound(["uiButton", "click"]);
      rebuildDialog();
    }, actW, btnH);
    if (typeof ctrlHost.row === "function") ctrlHost.row();

    // Determine if currently selected card is a blink card (tectonic_step)
    var selCardDef = (camp.actionMode === "card" && camp.hand.length > 0 && camp.selectedCardIndex < camp.hand.length)
      ? core.getCardDef(camp.hand[camp.selectedCardIndex])
      : null;
    var isBlinkSelect = Boolean(selCardDef && selCardDef.kind === "blink");

    // 6x6 Sprite-Enhanced Elevation Tactical Board
    var gridTbl = makeTable(boardHost, "101628");
    var r, c;
    for (r = 0; r < core.BOARD_SIZE; r++) {
      for (c = 0; c < core.BOARD_SIZE; c++) {
        (function(rowIdx, colIdx) {
          var tile = camp.tiles[rowIdx][colIdx];
          var heroHere = core.findHeroAt(camp, rowIdx, colIdx);
          var enemyHere = core.findEnemyAt(camp, rowIdx, colIdx);
          var hl = null;
          var distToHero = activeHero ? (Math.abs(activeHero.r - rowIdx) + Math.abs(activeHero.c - colIdx)) : 99;
          var emptyPassable = tile.terrain !== "wall" && tile.terrain !== "cliff" && !heroHere && !enemyHere;
          if (heroHere && activeHero && heroHere.id === activeHero.id) {
            hl = "active";
          } else if (camp.actionMode === "move" && activeHero && emptyPassable && distToHero > 0 && distToHero <= activeHero.moveRange) {
            hl = "move";
          } else if (isBlinkSelect && activeHero && emptyPassable && distToHero > 0 && distToHero <= selCardDef.range) {
            hl = "move";
          } else if ((camp.actionMode === "card" || camp.actionMode === "ult") && !isBlinkSelect && enemyHere) {
            hl = "target";
          }

          var iconReg = null;
          var txt;
          if (heroHere) {
            iconReg = pickHeroSprite(heroHere.id);
            txt = "[" + heroHere.color + "]" + heroHere.badge + "[]" + (tile.elev >= 2 ? "[#f5d07a]^[]" : "") + " " + heroHere.hp;
          } else if (enemyHere) {
            iconReg = pickEnemySprite(enemyHere);
            var eCol = enemyHere.boss ? "#ff5e6c" : "#ffae70";
            var badges = formatStatusBadges(enemyHere);
            txt = "[" + eCol + "]" + (enemyHere.boss ? "BOSS" : enemyHere.kind) + " " + enemyHere.hp + "[]" +
              (enemyHere.shield > 0 ? "[#9aa8c7]+" + enemyHere.shield + "[]" : "") +
              (badges ? " " + badges : (tile.elev >= 2 && !iconReg ? "\n[#f5d07a]^25%[]" : ""));
          } else {
            iconReg = pickTerrainSprite(tile);
            txt = formatTerrainTag(tile);
          }

          var cols = tileColorsForCell(tile, hl);
          addSpriteTileButton(gridTbl, iconReg, txt, function() {
            if (camp.phase !== "battle") return;
            if (camp.actionMode === "move") {
              var mRes = core.moveCampaignHero(uiState.campaign, rowIdx, colIdx);
              if (mRes && mRes.ok) playSafeSound(["uiButton", "click"]);
            } else if (camp.actionMode === "ult") {
              var uRes = core.castHeroUltimate(uiState.campaign, rowIdx, colIdx);
              if (uRes && uRes.ok) playSafeSound(["shockwaveTower", "pulseBlast", "explosion"]);
            } else if (camp.hand.length > 0) {
              var cRes = core.playCampaignCard(uiState.campaign, camp.selectedCardIndex, rowIdx, colIdx);
              if (cRes && cRes.ok) {
                playSafeSound(cRes.reactions && cRes.reactions.length > 0 ? ["shockwaveTower", "pulseBlast", "explosion"] : ["shootSap", "sap", "shoot"]);
              }
            }
            rebuildDialog();
          }, cellW, cellH, cols);
        })(r, c);
      }
      if (gridTbl && typeof gridTbl.row === "function") {
        gridTbl.row();
      }
    }
    if (typeof boardHost.row === "function") boardHost.row();

    // Hand of Tactical Cards (2x2 grid in right column on desktop, responsive 2-col on mobile)
    var handRow = makeTable(ctrlHost);
    var handCols = 2;
    var handW = Math.floor((ctrlW - 20) / handCols);
    var ci;
    for (ci = 0; ci < camp.hand.length; ci++) {
      (function(hIdx) {
        var cDef = core.getCardDef(camp.hand[hIdx]);
        var sel = camp.actionMode === "card" && camp.selectedCardIndex === hIdx;
        var cText = (sel ? "[#f5d07a]* " : "[" + cDef.color + "]") + tr(cDef.nameKey, cDef.id) + "[]\n" +
          cDef.cost + "AP | " + cDef.element;
        addButton(handRow, cText, function() {
          camp.selectedCardIndex = hIdx;
          camp.actionMode = "card";
          if (cDef.kind === "shield" || cDef.kind === "heal") {
            var selfRes = core.playCampaignCard(uiState.campaign, hIdx, 0, 0);
            if (selfRes && selfRes.ok) {
              playSafeSound(["healWave", "uiButton", "click"]);
            }
          }
          rebuildDialog();
        }, handW, getTouchHeight(52), sel ? getTileButtonStyle("40341a", "594824", "705b2e") : null);
        if (hIdx % 2 === 1 && typeof handRow.row === "function") {
          handRow.row();
        }
      })(ci);
    }
    if (typeof ctrlHost.row === "function") ctrlHost.row();

    // Combat Log + Relics
    if (camp.log && camp.log.length > 0) {
      addLabel(boardHost, "[#9eb3db]" + camp.log.slice(0, 2).join(" | ") + "[]", twoCol ? 440 : (panelW - 20));
      if (typeof boardHost.row === "function") boardHost.row();
    }
    if (camp.relics && camp.relics.length > 0) {
      var rNames = [];
      var rk;
      for (rk = 0; rk < camp.relics.length; rk++) {
        var ri = core.getRelicById(camp.relics[rk]);
        rNames.push(ri ? tr(ri.nameKey, ri.id) : camp.relics[rk]);
      }
      addLabel(ctrlHost, "[#f5d07a]" + tr("sr.ui.relics", "Relics") + ":[] " + rNames.join(", "), ctrlW - 20);
    }
  }

  // -------------------------------------------------------------------------
  // Tab 2: 8 Deterministic Elemental Alchemy Trials (Par, 24 Stars, Undo/Reset)
  // -------------------------------------------------------------------------

  function renderTrialsTab(content, panelW) {
    var board = uiState.trial;
    var btnH = getTouchHeight(48);
    var twoCol = !isMobile() && panelW >= 820;
    var isNarrow = panelW < 580;
    var totalStars = core.computeTotalTrialStars(uiState.bestTrialStars);

    var boardHost = content;
    var ctrlHost = content;
    var ctrlW = panelW;
    var cellW = Math.max(48, Math.min(82, Math.floor((panelW - 24) / 6)));
    var cellH = getTouchHeight(54);

    if (twoCol) {
      var split = makeTable(content);
      boardHost = makeColumnTable(split, "101628", 4);
      ctrlHost = makeColumnTable(split, null, 4);
      cellW = panelW < 960 ? 68 : 74;
      cellH = panelW < 960 ? 66 : 70;
      ctrlW = Math.max(412, panelW - (cellW * 6 + 34));
    }

    var header = makeTable(ctrlHost, "141c33");
    addLabel(header, "[#f5d07a]" + tr(board.nameKey, board.trialId) + "[] — " + tr(board.descKey, ""), ctrlW - 24);
    if (typeof header.row === "function") header.row();
    var statusText =
      tr("sr.ui.moves", "Moves") + ": " + board.moves + "/" + board.maxMoves +
      " | " + tr("sr.ui.par", "Par") + ": " + board.par +
      " | " + tr("sr.ui.stars", "Stars") + ": " + totalStars + "/24" +
      " | " + tr("sr.ui.enemies", "Enemies") + ": " + core.countLivingEnemies(board);
    addLabel(header, statusText, ctrlW - 24);
    if (typeof ctrlHost.row === "function") ctrlHost.row();

    if (board.phase === "won") {
      addLabel(ctrlHost, "[#6ee67c]" + tr("sr.ui.won", "Trial Cleared!") + " " + formatStarString(board.stars) + " (" + board.stars + "/3)[]", ctrlW - 20);
      if (typeof ctrlHost.row === "function") ctrlHost.row();
    } else if (board.phase === "lost") {
      addLabel(ctrlHost, "[#ff5e6c]" + tr("sr.ui.lost", "Out of moves! Press Undo or Reset to try again.") + "[]", ctrlW - 20);
      if (typeof ctrlHost.row === "function") ctrlHost.row();
    }

    // Trial Selector (1..8): 4x2 on narrow or 2-col right pane, 8x1 on wide single-col
    var selRow = makeTable(ctrlHost);
    var selCols = (isNarrow || twoCol) ? 4 : 8;
    var selBtnW = Math.floor((ctrlW - 28) / selCols);
    var ti;
    for (ti = 0; ti < core.TRIALS.length; ti++) {
      (function(idx) {
        var tDef = core.TRIALS[idx];
        var earned = uiState.bestTrialStars[tDef.id] || 0;
        var active = board.trialIndex === idx;
        var tag = (active ? "[#f5d07a][" : "") + String(idx + 1) + (earned > 0 ? "*" + earned : "") + (active ? "][]" : "");
        addButton(selRow, tag, function() {
          uiState.trial = core.createTrialGame(idx);
          playSafeSound(["uiButton", "click"]);
          rebuildDialog();
        }, selBtnW, btnH, active ? getTileButtonStyle("40341a", "594824", "705b2e") : null);
        if (selCols === 4 && idx === 3 && typeof selRow.row === "function") {
          selRow.row();
        }
      })(ti);
    }
    if (typeof ctrlHost.row === "function") ctrlHost.row();

    // Undo / Reset / Next Trial controls
    var toolCtrl = makeTable(ctrlHost);
    var tcCols = isNarrow ? 2 : 3;
    var tcW = Math.floor((ctrlW - 24) / tcCols);
    addButton(toolCtrl, tr("sr.ui.undo", "Undo") + " (" + board.history.length + ")", function() {
      core.undoTrialMove(uiState.trial);
      playSafeSound(["uiButton", "click"]);
      rebuildDialog();
    }, tcW, btnH);
    addButton(toolCtrl, tr("sr.ui.reset", "Reset"), function() {
      uiState.trial = core.resetTrial(uiState.trial);
      playSafeSound(["uiButton", "click"]);
      rebuildDialog();
    }, tcW, btnH);
    if (isNarrow && typeof toolCtrl.row === "function") toolCtrl.row();
    if (board.trialIndex < core.TRIALS.length - 1) {
      addButton(toolCtrl, tr("sr.ui.next_trial", "Next Trial >"), function() {
        uiState.trial = core.createTrialGame(board.trialIndex + 1);
        playSafeSound(["uiButton", "click"]);
        rebuildDialog();
      }, tcW, btnH);
    }
    if (typeof ctrlHost.row === "function") ctrlHost.row();

    // 6-Rune Selector Row (3x2 on narrow or desktop right col, 6x1 on wide single-col; NO 114px floor!)
    var runeRow = makeTable(ctrlHost);
    var runeCols = (isNarrow || twoCol) ? 3 : 6;
    var runeW = Math.floor((ctrlW - 24) / runeCols);
    var ri;
    for (ri = 0; ri < core.RUNES.length; ri++) {
      (function(runeId, rPos) {
        var meta = core.RUNE_META[runeId];
        var cnt = board.budget[runeId] || 0;
        var active = uiState.selectedRune === runeId;
        var rLabel = (active ? "[#f5d07a]*" : "[" + meta.color + "]") + tr(meta.nameKey, runeId) + "(" + cnt + ")[]";
        addButton(runeRow, rLabel, function() {
          uiState.selectedRune = runeId;
          rebuildDialog();
        }, runeW, btnH, active ? getTileButtonStyle("40341a", "594824", "705b2e") : null);
        if (runeCols === 3 && rPos === 2 && typeof runeRow.row === "function") {
          runeRow.row();
        }
      })(core.RUNES[ri], ri);
    }
    if (typeof ctrlHost.row === "function") ctrlHost.row();

    // 6x6 Sprite-Enhanced Alchemy Board
    var gridTbl = makeTable(boardHost, "101628");
    var r, c;
    for (r = 0; r < core.BOARD_SIZE; r++) {
      for (c = 0; c < core.BOARD_SIZE; c++) {
        (function(rowIdx, colIdx) {
          var tile = board.tiles[rowIdx][colIdx];
          var enemy = core.findEnemyAt(board, rowIdx, colIdx);
          var iconReg = null;
          var txt;
          if (enemy) {
            iconReg = pickEnemySprite(enemy);
            var badges = formatStatusBadges(enemy);
            txt = "[#ffae70]" + enemy.kind + " " + enemy.hp + "[]" + (badges ? " " + badges : "");
          } else {
            iconReg = pickTerrainSprite(tile);
            txt = formatTerrainTag(tile);
          }
          var cols = tileColorsForCell(tile, enemy ? "target" : null);
          addSpriteTileButton(gridTbl, iconReg, txt, function() {
            var res = core.placeTrialRune(uiState.trial, rowIdx, colIdx, uiState.selectedRune);
            if (res && res.ok) {
              if (res.phase === "won") {
                var prevBest = uiState.bestTrialStars[uiState.trial.trialId] || 0;
                if (res.stars > prevBest) {
                  uiState.bestTrialStars[uiState.trial.trialId] = res.stars;
                }
                playSafeSound(["uiUnlock", "shockwaveTower", "pulseBlast"]);
              } else if (res.reactions && res.reactions.length > 0) {
                playSafeSound(["shockwaveTower", "pulseBlast", "shootSap", "sap"]);
              } else {
                playSafeSound(["uiButton", "click"]);
              }
            }
            rebuildDialog();
          }, cellW, cellH, cols);
        })(r, c);
      }
      if (gridTbl && typeof gridTbl.row === "function") {
        gridTbl.row();
      }
    }
    if (typeof boardHost.row === "function") boardHost.row();

    var lastMsg = board.lastReactions && board.lastReactions.length > 0
      ? tr("sr.ui.triggered", "Triggered") + ": [#f5d07a]" + tr("sr.reaction." + board.lastReactions[0].id + ".name", board.lastReactions[0].id) + "[]"
      : tr("sr.ui.hint", "Tap an empty tile (.) or high-ground (^25%) to place the selected rune.");
    addLabel(boardHost, lastMsg, twoCol ? 440 : (panelW - 20));
  }

  // -------------------------------------------------------------------------
  // Tab 3: Live Interactive Terrain-Reaction Sandbox + Full Codex + Links
  // -------------------------------------------------------------------------

  function renderSandboxAndCodexTab(content, panelW) {
    var sb = uiState.sandbox;
    var btnH = getTouchHeight(48);
    var twoCol = !isMobile() && panelW >= 820;
    var isNarrow = panelW < 580;

    // Sub-view switcher inside Tab 3
    var subRow = makeTable(content);
    var subW = isNarrow ? Math.floor((panelW - 24) / 2) : 220;
    addButton(subRow, (uiState.sandboxSubView === "sandbox" ? "[#f5d07a]* " : "") + tr("sr.sandbox.sub_board", "Live Sandbox") + (uiState.sandboxSubView === "sandbox" ? "[]" : ""), function() {
      uiState.sandboxSubView = "sandbox";
      rebuildDialog();
    }, subW, btnH);
    addButton(subRow, (uiState.sandboxSubView === "codex" ? "[#f5d07a]* " : "") + tr("sr.sandbox.sub_codex", "Codex & Links") + (uiState.sandboxSubView === "codex" ? "[]" : ""), function() {
      uiState.sandboxSubView = "codex";
      rebuildDialog();
    }, subW, btnH);
    if (typeof content.row === "function") content.row();

    if (uiState.sandboxSubView === "sandbox") {
      var boardHost = content;
      var ctrlHost = content;
      var ctrlW = panelW;
      var cellW = Math.max(48, Math.min(82, Math.floor((panelW - 24) / 6)));
      var cellH = getTouchHeight(52);

      if (twoCol) {
        var split = makeTable(content);
        boardHost = makeColumnTable(split, "101628", 4);
        ctrlHost = makeColumnTable(split, null, 4);
        cellW = panelW < 960 ? 68 : 74;
        cellH = panelW < 960 ? 62 : 66;
        ctrlW = Math.max(412, panelW - (cellW * 6 + 34));
      }

      var sbHead = makeTable(ctrlHost, "141c33");
      addLabel(sbHead, "[#f5d07a]" + tr("sr.sandbox.title", "Live Terrain-Reaction Sandbox") + "[] — " +
        tr("sr.sandbox.stats", "Total Dmg") + ": " + sb.totalDamage + " | " +
        tr("sr.sandbox.rx_count", "Reactions") + ": " + sb.reactionsCount, ctrlW - 24);
      if (typeof ctrlHost.row === "function") ctrlHost.row();

      // Presets row (3+2 when narrow or desktop right col, 5x1 otherwise)
      var presetRow = makeTable(ctrlHost);
      var presets = [
        { id: "wildfire", key: "sr.sandbox.preset.wildfire", fb: "Wildfire" },
        { id: "electrified_mist", key: "sr.sandbox.preset.mist", fb: "Storm Mist" },
        { id: "cliff_drop", key: "sr.sandbox.preset.cliff", fb: "Cliff-Drop" },
        { id: "catalyst", key: "sr.sandbox.preset.catalyst", fb: "Catalyst" },
        { id: "clear", key: "sr.sandbox.preset.clear", fb: "Clear" }
      ];
      var preCols = (isNarrow || twoCol) ? 3 : 5;
      var preW = Math.floor((ctrlW - 24) / preCols);
      var pi;
      for (pi = 0; pi < presets.length; pi++) {
        (function(pr, pos) {
          addButton(presetRow, tr(pr.key, pr.fb), function() {
            uiState.sandbox = core.createSandbox(pr.id);
            playSafeSound(["uiButton", "click"]);
            rebuildDialog();
          }, preW, btnH);
          if (preCols === 3 && pos === 2 && typeof presetRow.row === "function") {
            presetRow.row();
          }
        })(presets[pi], pi);
      }
      if (typeof ctrlHost.row === "function") ctrlHost.row();

      // Localized Fire 6 Elemental Turrets row (3x2 on narrow or desktop right col)
      var fireRow = makeTable(ctrlHost);
      var fireTools = [
        { id: "fire_flame", key: "sr.sandbox.tool.fire_flame", fb: "Flame", col: "#ff8547" },
        { id: "fire_frost", key: "sr.sandbox.tool.fire_frost", fb: "Frost", col: "#66dcff" },
        { id: "fire_vine", key: "sr.sandbox.tool.fire_vine", fb: "Vine", col: "#6ee67c" },
        { id: "fire_rift", key: "sr.sandbox.tool.fire_rift", fb: "Rift", col: "#c58cff" },
        { id: "fire_storm", key: "sr.sandbox.tool.fire_storm", fb: "Storm", col: "#5ce6ff" },
        { id: "fire_astral", key: "sr.sandbox.tool.fire_astral", fb: "Astral", col: "#f5d07a" }
      ];
      var toolCols = (isNarrow || twoCol) ? 3 : 6;
      var toolW = Math.floor((ctrlW - 24) / toolCols);
      var fi;
      for (fi = 0; fi < fireTools.length; fi++) {
        (function(ft, pos) {
          var active = sb.tool === ft.id;
          var lbl = tr(ft.key, ft.fb);
          addButton(fireRow, (active ? "[#f5d07a]*" : "[" + ft.col + "]") + lbl + "[]", function() {
            sb.tool = ft.id;
            rebuildDialog();
          }, toolW, btnH, active ? getTileButtonStyle("40341a", "594824", "705b2e") : null);
          if (toolCols === 3 && pos === 2 && typeof fireRow.row === "function") {
            fireRow.row();
          }
        })(fireTools[fi], fi);
      }
      if (typeof ctrlHost.row === "function") ctrlHost.row();

      // Localized Paint Terrain + Spawn Dummies row (3x2 on narrow or desktop right col)
      var paintRow = makeTable(ctrlHost);
      var paintTools = [
        { id: "terrain_high", key: "sr.sandbox.tool.terrain_high", fb: "^25%" },
        { id: "terrain_vine", key: "sr.sandbox.tool.terrain_vine", fb: "+Vine" },
        { id: "terrain_mist", key: "sr.sandbox.tool.terrain_mist", fb: "+Mist" },
        { id: "terrain_wall", key: "sr.sandbox.tool.terrain_wall", fb: "+Wall" },
        { id: "terrain_cliff", key: "sr.sandbox.tool.terrain_cliff", fb: "+Cliff" },
        { id: "spawn_H", key: "sr.sandbox.tool.spawn_H", fb: "+Dummy" }
      ];
      var ti2;
      for (ti2 = 0; ti2 < paintTools.length; ti2++) {
        (function(pt, pos) {
          var active = sb.tool === pt.id;
          var pLbl = tr(pt.key, pt.fb);
          addButton(paintRow, (active ? "[#f5d07a]*" : "") + pLbl + (active ? "[]" : ""), function() {
            sb.tool = pt.id;
            rebuildDialog();
          }, toolW, btnH, active ? getTileButtonStyle("40341a", "594824", "705b2e") : null);
          if (toolCols === 3 && pos === 2 && typeof paintRow.row === "function") {
            paintRow.row();
          }
        })(paintTools[ti2], ti2);
      }
      if (typeof ctrlHost.row === "function") ctrlHost.row();

      // 6x6 Sprite-Enhanced Sandbox Board
      var sbGrid = makeTable(boardHost, "101628");
      var r, c;
      for (r = 0; r < core.BOARD_SIZE; r++) {
        for (c = 0; c < core.BOARD_SIZE; c++) {
          (function(rowIdx, colIdx) {
            var tile = sb.tiles[rowIdx][colIdx];
            var enemy = core.findEnemyAt(sb, rowIdx, colIdx);
            var iconReg = enemy ? pickEnemySprite(enemy) : pickTerrainSprite(tile);
            var txt = enemy
              ? "[#ffae70]" + enemy.kind + " " + enemy.hp + "[]" + (formatStatusBadges(enemy) ? " " + formatStatusBadges(enemy) : "")
              : formatTerrainTag(tile);
            var cols = tileColorsForCell(tile, enemy ? "target" : null);
            addSpriteTileButton(sbGrid, iconReg, txt, function() {
              var res = core.applySandboxTool(uiState.sandbox, rowIdx, colIdx);
              if (res && res.reactions && res.reactions.length > 0) {
                playSafeSound(["shockwaveTower", "pulseBlast", "explosion"]);
              } else if (res && res.ok) {
                playSafeSound(["uiButton", "click"]);
              }
              rebuildDialog();
            }, cellW, cellH, cols);
          })(r, c);
        }
        if (sbGrid && typeof sbGrid.row === "function") sbGrid.row();
      }
      if (typeof boardHost.row === "function") boardHost.row();

      if (sb.log && sb.log.length > 0) {
        addLabel(boardHost, "[#9eb3db]" + sb.log.slice(0, 2).join(" | ") + "[]", twoCol ? 440 : (panelW - 20));
      }
      return;
    }

    // Complete 6-Turret / 4-Block / 6-Reaction Codex + Official Allowlisted Links
    var codexW = Math.min(panelW, 880);
    var codexBox = makeTable(content, "141c33");
    addLabel(codexBox, "[#f5d07a]" + tr("sr.codex.turrets_title", "6 Elemental Power Turrets & 4 Tactical Defense Blocks") + "[]", codexW - 24);
    if (typeof codexBox.row === "function") codexBox.row();

    var allBlocks = core.TURRET_CODEX.concat(core.BLOCK_CODEX);
    var bi;
    for (bi = 0; bi < allBlocks.length; bi++) {
      var bInfo = allBlocks[bi];
      var bRow = makeTable(codexBox);
      var reg = findAtlasRegion(core.MOD_ID + "-" + bInfo.id + "-preview") || findAtlasRegion(core.MOD_ID + "-" + bInfo.id);
      if (reg && typeof bRow.image === "function") {
        var imgCell = bRow.image(reg);
        if (imgCell && typeof imgCell.size === "function") imgCell.size(36, 36);
      }
      var bName = tr("block." + core.MOD_ID + "-" + bInfo.id + ".name", bInfo.id);
      var bDesc = tr("block." + core.MOD_ID + "-" + bInfo.id + ".description", "");
      addLabel(bRow, "[" + bInfo.color + "]" + bName + "[]: " + bDesc, codexW - 84);
      if (typeof codexBox.row === "function") codexBox.row();
    }
    if (typeof content.row === "function") content.row();

    var rxBox = makeTable(content, "141c33");
    addLabel(rxBox, "[#f5d07a]" + tr("sr.codex.title", "6 Cross-Turret Elemental Chain Reactions") + "[]", codexW - 24);
    if (typeof rxBox.row === "function") rxBox.row();
    var rxi;
    for (rxi = 0; rxi < core.REACTION_LIST.length; rxi++) {
      var rx = core.REACTION_LIST[rxi];
      var bonusText = rx.tectonicBonusDamage
        ? "[+" + rx.baseBonusDamage + "/+" + rx.bastionBonusDamage + "/+" + rx.tectonicBonusDamage + "]"
        : "[+" + rx.baseBonusDamage + "]";
      var line = "[" + rx.color + "]" + tr(rx.nameKey, rx.id) + "[] (" +
        tr(rx.comboKey, "") + ") — " +
        tr(rx.descKey, "") + " " + bonusText;
      addLabel(rxBox, line, codexW - 24);
      if (typeof rxBox.row === "function") rxBox.row();
    }
    addLabel(rxBox, "[#8ce0ff]" + tr("sr.codex.tip", "Tip: Pair Cryo Menders with Frost Obelisks and Tectonic Pylons with Rift Repulsors.") + "[]", codexW - 24);
    if (typeof content.row === "function") content.row();

    var aboutBox = makeTable(content, "141c33");
    addLabel(aboutBox, "[#f5d07a]" + tr("sr.about.title", "Shattered Realms: Elemental Maze TD") + " v" + core.MOD_VERSION + "[]", codexW - 24);
    if (typeof aboutBox.row === "function") aboutBox.row();
    addLabel(aboutBox, tr("sr.about.platform", "Platform: Mindustry v7 (146+) & v8 (160+) on PC & Android."), codexW - 24);
    if (typeof aboutBox.row === "function") aboutBox.row();
    addLabel(aboutBox, tr("sr.about.ios_note", "Note: iOS builds disable Rhino JS mods; all 10 HJSON blocks & 6 statuses still load."), codexW - 24);
    if (typeof aboutBox.row === "function") aboutBox.row();

    var linkRow = makeTable(aboutBox);
    var linkCols = isNarrow ? 1 : 2;
    var linkW = Math.floor((codexW - 44) / linkCols);
    var li;
    for (li = 0; li < core.ABOUT_LINKS.length; li++) {
      (function(link, idx) {
        addButton(linkRow, tr(link.labelKey, link.fallback), function() {
          safeOpenURI(link.url);
        }, linkW, btnH);
        if ((linkCols === 1 || idx % 2 === 1) && typeof linkRow.row === "function") {
          linkRow.row();
        }
      })(core.ABOUT_LINKS[li], li);
    }
  }

  // -------------------------------------------------------------------------
  // Main Celestial-Atlas BaseDialog Controller
  // -------------------------------------------------------------------------

  function rebuildDialog() {
    if (!dialogInstance || !dialogInstance.cont) return;
    var cont = dialogInstance.cont;
    var panelW = getResponsiveWidth();
    var isNarrow = panelW < 580;
    var tabH = getTouchHeight(48);
    clearTable(cont);

    // Header crest + 3 Main Tabs
    var topBar = makeTable(cont, "101628");
    var emb = findAtlasRegion(core.MOD_ID + "-sr-emblem");
    if (emb && !isNarrow && typeof topBar.image === "function") {
      var embCell = topBar.image(emb);
      if (embCell && typeof embCell.size === "function") embCell.size(40, 40);
    }
    var tabW = Math.floor((panelW - (isNarrow ? 24 : 76)) / 3);
    addButton(topBar, (uiState.activeTab === "campaign" ? "[#f5d07a]*" : "") + tr("sr.tab.campaign", "Starpath Campaign") + (uiState.activeTab === "campaign" ? "[]" : ""), function() {
      uiState.activeTab = "campaign";
      rebuildDialog();
    }, tabW, tabH, uiState.activeTab === "campaign" ? getTileButtonStyle("40341a", "594824", "705b2e") : null);
    addButton(topBar, (uiState.activeTab === "trials" ? "[#f5d07a]*" : "") + tr("sr.tab.trials", "Alchemy Trials (8)") + (uiState.activeTab === "trials" ? "[]" : ""), function() {
      uiState.activeTab = "trials";
      rebuildDialog();
    }, tabW, tabH, uiState.activeTab === "trials" ? getTileButtonStyle("40341a", "594824", "705b2e") : null);
    addButton(topBar, (uiState.activeTab === "sandbox" ? "[#f5d07a]*" : "") + tr("sr.tab.sandbox", "Sandbox & Codex") + (uiState.activeTab === "sandbox" ? "[]" : ""), function() {
      uiState.activeTab = "sandbox";
      rebuildDialog();
    }, tabW, tabH, uiState.activeTab === "sandbox" ? getTileButtonStyle("40341a", "594824", "705b2e") : null);
    if (typeof cont.row === "function") cont.row();

    function renderActiveBody(body) {
      if (uiState.activeTab === "trials") {
        renderTrialsTab(body, panelW);
      } else if (uiState.activeTab === "sandbox") {
        renderSandboxAndCodexTab(body, panelW);
      } else {
        renderCampaignTab(body, panelW);
      }
    }

    if (typeof cont.pane === "function") {
      var paneCell = cont.pane(asCons(renderActiveBody));
      if (paneCell && typeof paneCell.grow === "function") {
        paneCell.grow();
      }
    } else {
      renderActiveBody(cont);
    }
  }

  function createDialogIfNeeded() {
    if (isHeadless()) return null;
    if (dialogInstance) return dialogInstance;
    if (typeof BaseDialog !== "function") return null;
    dialogInstance = new BaseDialog(tr("sr.dialog.title", "Shattered Realms: Elemental Tactical Simulator 1.0"));
    try {
      if (typeof dialogInstance.setTitleColor === "function" && typeof Color !== "undefined" && Color && typeof Color.valueOf === "function") {
        dialogInstance.setTitleColor(Color.valueOf("f5d07a"));
      }
    } catch (err) {
      // optional title tint
    }
    if (typeof dialogInstance.addCloseButton === "function") {
      dialogInstance.addCloseButton();
    }
    if (typeof dialogInstance.addCloseListener === "function") {
      dialogInstance.addCloseListener();
    }
    return dialogInstance;
  }

  function openAstrolabeDialog(tab) {
    if (isHeadless()) return null;
    if (tab) {
      uiState.activeTab = tab;
    }
    var dlg = createDialogIfNeeded();
    if (!dlg) return null;
    rebuildDialog();
    if (typeof dlg.show === "function") {
      dlg.show();
    }
    return dlg;
  }

  function installHudAndMenuButtons() {
    if (isHeadless()) return;

    if (!uiState.hudButtonAdded) {
      try {
        if (typeof Vars !== "undefined" && Vars && Vars.ui && Vars.ui.hudGroup && typeof Vars.ui.hudGroup.fill === "function") {
          Vars.ui.hudGroup.fill(asCons(function(tbl) {
            if (tbl && typeof tbl.left === "function") {
              tbl.left().marginLeft(8);
            }
            if (tbl && typeof Touchable !== "undefined" && Touchable && Touchable.childrenOnly) {
              tbl.touchable = Touchable.childrenOnly;
            }
            if (tbl && typeof tbl.visible === "function") {
              tbl.visible(asBoolp(function() {
                if (typeof Vars === "undefined" || !Vars || !Vars.state || typeof Vars.state.isGame !== "function") {
                  return true;
                }
                var hudShown = !Vars.ui || !Vars.ui.hudfrag || Vars.ui.hudfrag.shown !== false;
                return Boolean(Vars.state.isGame() && hudShown);
              }));
            }
            addButton(tbl, tr("sr.hud.open", "Star Hub"), function() {
              openAstrolabeDialog("campaign");
            }, 124, getTouchHeight(48));
          }));
          uiState.hudButtonAdded = true;
        }
      } catch (err) {
        logErr("HUD button install skipped: " + String(err));
      }
    }

    if (!uiState.menuButtonAdded) {
      try {
        if (typeof Vars !== "undefined" && Vars && Vars.ui && Vars.ui.menufrag && typeof Vars.ui.menufrag.addButton === "function") {
          var menuIcon = (typeof Icon !== "undefined" && Icon && Icon.star) ? Icon.star : null;
          if (menuIcon) {
            Vars.ui.menufrag.addButton(tr("sr.hud.open", "Star Hub"), menuIcon, asRunnable(function() {
              openAstrolabeDialog("campaign");
            }));
          } else {
            Vars.ui.menufrag.addButton(tr("sr.hud.open", "Star Hub"), asRunnable(function() {
              openAstrolabeDialog("campaign");
            }));
          }
          uiState.menuButtonAdded = true;
        }
      } catch (err) {
        logErr("Menu button install skipped: " + String(err));
      }
    }
  }

  function registerEvents() {
    if (typeof Events === "undefined" || !Events || typeof Events.on !== "function") {
      return;
    }
    if (typeof ContentInitEvent !== "undefined") {
      Events.on(ContentInitEvent, asCons(function() {
        try {
          patchCrossVersionBlockSounds();
        } catch (err) {
          logErr("ContentInitEvent error: " + String(err));
        }
      }));
    }
    if (typeof ClientLoadEvent !== "undefined") {
      Events.on(ClientLoadEvent, asCons(function() {
        try {
          patchCrossVersionBlockSounds();
          installHudAndMenuButtons();
          logInfo("Loaded v" + core.MOD_VERSION + " (6 Turrets, 4 Blocks, 6 Reactions, Elemental Tactical Simulator 1.0).");
        } catch (err) {
          logErr("ClientLoadEvent error: " + String(err));
        }
      }));
    }
    if (typeof WorldLoadEvent !== "undefined") {
      Events.on(WorldLoadEvent, asCons(function() {
        clearUnitMarks();
      }));
    }
    if (typeof ResetEvent !== "undefined") {
      Events.on(ResetEvent, asCons(function() {
        clearUnitMarks();
      }));
    }
    if (typeof TapEvent !== "undefined") {
      Events.on(TapEvent, asCons(function(e) {
        try {
          handleTap(e);
        } catch (err) {
          logErr("TapEvent error: " + String(err));
        }
      }));
    }
    if (typeof UnitDamageEvent !== "undefined") {
      Events.on(UnitDamageEvent, asCons(function(e) {
        try {
          handleUnitDamage(e);
        } catch (err) {
          logErr("UnitDamageEvent error: " + String(err));
        }
      }));
    }
  }

  registerEvents();

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      core: core,
      uiState: uiState,
      openAstrolabeDialog: openAstrolabeDialog,
      rebuildDialog: rebuildDialog,
      handleTap: handleTap,
      handleUnitDamage: handleUnitDamage,
      clearUnitMarks: clearUnitMarks,
      patchCrossVersionBlockSounds: patchCrossVersionBlockSounds,
      isAllowedOfficialURI: isAllowedOfficialURI,
      safeOpenURI: safeOpenURI,
      getResponsiveWidth: getResponsiveWidth,
      getReactionTriggerCount: function() { return reactionTriggerCounter; },
      isApplyingReactionDamage: function() { return applyingReactionDamage; },
      getTrackedUnitCount: function() { return trackedUnitCount; }
    };
  }
})();
