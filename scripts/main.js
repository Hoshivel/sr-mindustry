/*
 * Shattered Realms: Elemental Maze TD - Mindustry Rhino Entrypoint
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
          // try next module specifier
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
  var STATUS_BURN = "sr-wildfire-burn";
  var STATUS_FROST = "sr-frost-marked";
  var STATUS_VINE = "sr-vine-rooted";
  var MAX_TRACKED_UNITS = 256;
  var MARK_TTL_MS = 18000;

  var unitMarks = {};
  var trackedUnitCount = 0;
  var markOpCounter = 0;
  var applyingReactionDamage = false;
  var reactionTriggerCounter = 0;

  var dialogInstance = null;
  var uiState = {
    activeTab: "astrolabe",
    selectedRune: "flame",
    board: core.createPuzzleGame(0),
    hudButtonAdded: false,
    menuButtonAdded: false
  };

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

  function safeOpenURI(url) {
    if (!url) return false;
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
    }
    var fromOwner = detectElementFromOwner(e.bullet);
    if (fromOwner) return fromOwner;

    if (e.bullet.type && typeof e.bullet.type.knockback === "number" && e.bullet.type.knockback >= 12) {
      return "rift";
    }
    return null;
  }

  function getWallContext(unit) {
    var ctx = { nearWall: false, nearBastion: false };
    if (!unit) return ctx;
    if (typeof unit.nearBastion === "boolean") {
      ctx.nearBastion = unit.nearBastion;
      if (unit.nearBastion) ctx.nearWall = true;
    }
    if (typeof unit.nearWall === "boolean") {
      ctx.nearWall = unit.nearWall || ctx.nearBastion;
      return ctx;
    }
    try {
      if (typeof Vars === "undefined" || !Vars || !Vars.world || typeof Vars.world.tileWorld !== "function") {
        return ctx;
      }
      var tileSize = Vars.tilesize || 8;
      var offsets = [
        [-tileSize * 1.5, 0],
        [tileSize * 1.5, 0],
        [0, -tileSize * 1.5],
        [0, tileSize * 1.5]
      ];
      var i;
      for (i = 0; i < offsets.length; i++) {
        var t = Vars.world.tileWorld(unit.x + offsets[i][0], unit.y + offsets[i][1]);
        if (t) {
          var blk = typeof t.block === "function" ? t.block() : t.block;
          if (blockNameEquals(blk, BASTION_SHORT, BASTION_FULL)) {
            ctx.nearWall = true;
            ctx.nearBastion = true;
          } else if (typeof t.solid === "function" && t.solid()) {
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

  function playSafeSound(soundName) {
    try {
      if (typeof Sounds !== "undefined" && Sounds && Sounds[soundName] && typeof Sounds[soundName].play === "function") {
        Sounds[soundName].play(0.35);
      }
    } catch (err) {
      // ignore audio failures
    }
  }

  function handleUnitDamage(e) {
    if (applyingReactionDamage) return;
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
    var wallCtx = getWallContext(e.unit);
    var res = core.evaluateTurretReaction(state, {
      element: element,
      nowMs: nowMs,
      cooldownMs: 350,
      nearWall: wallCtx.nearWall,
      nearBastion: wallCtx.nearBastion,
      nearVine: Boolean(e.nearVine || state.vine > 0)
    });

    if (!res.reactions || res.reactions.length === 0) return;

    var sFrost = lookupStatus(STATUS_FROST);
    var sVine = lookupStatus(STATUS_VINE);
    var blindStatus = sFrost || (typeof StatusEffects !== "undefined" && StatusEffects ? StatusEffects.slow : null);

    applyingReactionDamage = true;
    try {
      reactionTriggerCounter += res.reactions.length;
      if (res.consumeFrost && sFrost && typeof e.unit.unapply === "function") {
        e.unit.unapply(sFrost);
      }
      if (res.applyBlind && blindStatus && typeof e.unit.apply === "function") {
        e.unit.apply(blindStatus, 120);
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
              Groups.unit.each(function(other) {
                if (!isLivingUnit(other) || other === e.unit || other.team !== e.unit.team) return;
                var dx = other.x - e.unit.x;
                var dy = other.y - e.unit.y;
                if ((dx * dx + dy * dy) <= r2) {
                  applyUnitBonusDamage(other, dmg);
                }
              });
            })(rx.radius, rx.bonusDamage);
          }
        }

        if (res.spreadVine) {
          Groups.unit.each(function(other) {
            if (!isLivingUnit(other) || other === e.unit || other.team !== e.unit.team) return;
            var dx = other.x - e.unit.x;
            var dy = other.y - e.unit.y;
            if ((dx * dx + dy * dy) <= (56 * 56)) {
              var oId = getUnitId(other);
              if (oId) {
                getOrCreateMark(oId, nowMs).vine = 1;
              }
              if (sVine && typeof other.apply === "function") {
                other.apply(sVine, 240);
              }
            }
          });
        }
      }
      playSafeSound("pulseBlast");
    } finally {
      applyingReactionDamage = false;
    }
  }

  function handleTap(e) {
    if (!e || !e.tile) return;
    var blk = typeof e.tile.block === "function" ? e.tile.block() : e.tile.block;
    if (blockNameEquals(blk, CONDUIT_SHORT, CONDUIT_FULL)) {
      openAstrolabeDialog("astrolabe");
    }
  }

  function formatCellLabel(board, r, c) {
    var enemy = core.findEnemyAt(board, r, c);
    if (enemy) {
      var tags = "";
      if (enemy.burn) tags += "F";
      if (enemy.frost > 0) tags += "I" + enemy.frost;
      if (enemy.vine) tags += "V";
      if (enemy.blind) tags += "B";
      return enemy.kind + enemy.hp + (tags ? "\n" + tags : "");
    }
    var tile = board.tiles[r][c];
    if (tile === "W") return tr("sr.tile.wall", "[#9aa8c7]W[]");
    if (tile === "V") return tr("sr.tile.vine", "[#6ee67c]V[]");
    if (tile && tile.indexOf("R:") === 0) {
      var rid = tile.substring(2);
      var meta = core.RUNE_META[rid];
      return meta ? meta.symbol : "*";
    }
    return ".";
  }

  function makeTable(parent) {
    if (parent && typeof parent.table === "function") {
      var t = parent.table();
      if (t && typeof t.get === "function") return t.get();
      if (t) return t;
    }
    if (typeof Table === "function") {
      return new Table();
    }
    return null;
  }

  function addLabel(tbl, text, wrapWidth) {
    if (!tbl || typeof tbl.add !== "function") return null;
    var cell = tbl.add(String(text));
    if (cell && wrapWidth && typeof cell.wrap === "function") {
      cell.wrap().width(wrapWidth);
    }
    return cell;
  }

  function addButton(tbl, label, onClick, w, h) {
    if (!tbl || typeof tbl.button !== "function") return null;
    var cell = tbl.button(String(label), onClick);
    if (cell && w && h && typeof cell.size === "function") {
      cell.size(w, h);
    } else if (cell && typeof cell.height === "function" && h) {
      cell.height(h);
    }
    return cell;
  }

  function clearTable(tbl) {
    if (tbl && typeof tbl.clear === "function") {
      tbl.clear();
    } else if (tbl && typeof tbl.clearChildren === "function") {
      tbl.clearChildren();
    }
  }

  function renderAstrolabeTab(content) {
    var board = uiState.board;
    var titleKey = board.mode === "endless" ? "sr.endless.title" : board.nameKey;
    var descKey = board.mode === "endless" ? "sr.endless.desc" : board.descKey;

    addLabel(content, tr(titleKey, titleKey) + " — " + tr(descKey, ""), 520);
    if (typeof content.row === "function") content.row();

    // Status bar
    var statusText = tr("sr.ui.moves", "Moves") + ": " + board.moves + "/" + board.maxMoves +
      " | " + tr("sr.ui.par", "Par") + ": " + board.par +
      " | " + tr("sr.ui.score", "Score") + ": " + board.score +
      " | " + tr("sr.ui.wave", "Wave") + ": " + board.wave +
      " | " + tr("sr.ui.enemies", "Enemies") + ": " + core.countLivingEnemies(board);
    addLabel(content, statusText, 520);
    if (typeof content.row === "function") content.row();

    if (board.phase === "won") {
      addLabel(content, tr("sr.ui.won", "Sector Cleared! Try the next puzzle or Endless Mode."), 520);
      if (typeof content.row === "function") content.row();
    } else if (board.phase === "lost") {
      addLabel(content, tr("sr.ui.lost", "Out of moves or breached! Press Reset to retry."), 520);
      if (typeof content.row === "function") content.row();
    } else if (board.phase === "relic_draft") {
      addLabel(content, tr("sr.ui.draft_title", "Choose 1 Relic for Next Wave:"), 520);
      if (typeof content.row === "function") content.row();
      var draftRow = makeTable(content);
      var di;
      for (di = 0; di < board.draftOptions.length; di++) {
        (function(optIdx) {
          var rel = core.getRelicById(board.draftOptions[optIdx]);
          var label = rel ? tr(rel.nameKey, rel.id) : board.draftOptions[optIdx];
          addButton(draftRow, label, function() {
            core.selectRelic(uiState.board, optIdx);
            rebuildDialog();
          }, 168, 48);
        })(di);
      }
      if (typeof content.row === "function") content.row();
    }

    // Puzzle selector row (1-6 + Endless + Reset)
    var selRow = makeTable(content);
    var pi;
    for (pi = 0; pi < core.PUZZLES.length; pi++) {
      (function(idx) {
        var tag = (board.mode === "puzzle" && board.puzzleIndex === idx ? "[" : "") +
          String(idx + 1) +
          (board.mode === "puzzle" && board.puzzleIndex === idx ? "]" : "");
        addButton(selRow, tag, function() {
          uiState.board = core.createPuzzleGame(idx);
          rebuildDialog();
        }, 42, 36);
      })(pi);
    }
    addButton(selRow, tr("sr.ui.endless", "Endless"), function() {
      uiState.board = core.createEndlessGame(20260711);
      rebuildDialog();
    }, 86, 36);
    addButton(selRow, tr("sr.ui.reset", "Reset"), function() {
      uiState.board = core.resetGame(uiState.board);
      rebuildDialog();
    }, 76, 36);
    if (typeof content.row === "function") content.row();

    // Rune selector row
    var runeRow = makeTable(content);
    var ri;
    for (ri = 0; ri < core.RUNES.length; ri++) {
      (function(runeId) {
        var meta = core.RUNE_META[runeId];
        var cnt = board.budget[runeId] || 0;
        var active = uiState.selectedRune === runeId;
        var rLabel = (active ? "*" : "") + tr(meta.nameKey, runeId) + "(" + cnt + ")";
        addButton(runeRow, rLabel, function() {
          uiState.selectedRune = runeId;
          rebuildDialog();
        }, 98, 40);
      })(core.RUNES[ri]);
    }
    if (typeof content.row === "function") content.row();

    // 6x6 Interactive Grid
    var gridTbl = makeTable(content);
    var r, c;
    for (r = 0; r < core.BOARD_SIZE; r++) {
      for (c = 0; c < core.BOARD_SIZE; c++) {
        (function(rowIdx, colIdx) {
          var cellText = formatCellLabel(board, rowIdx, colIdx);
          addButton(gridTbl, cellText, function() {
            var res = core.placeRune(uiState.board, rowIdx, colIdx, uiState.selectedRune);
            if (res && res.ok && res.reactions && res.reactions.length > 0) {
              playSafeSound("sap");
            }
            rebuildDialog();
          }, 64, 48);
        })(r, c);
      }
      if (gridTbl && typeof gridTbl.row === "function") {
        gridTbl.row();
      }
    }
    if (typeof content.row === "function") content.row();

    // Last reaction readout + owned relics
    var lastMsg = board.lastReactions && board.lastReactions.length > 0
      ? tr("sr.ui.triggered", "Triggered") + ": " + tr("sr.reaction." + board.lastReactions[0].id + ".name", board.lastReactions[0].id)
      : tr("sr.ui.hint", "Tap an empty tile (.) to place the selected rune.");
    addLabel(content, lastMsg, 520);
    if (typeof content.row === "function") content.row();

    if (board.relics && board.relics.length > 0) {
      var relicNames = [];
      var k;
      for (k = 0; k < board.relics.length; k++) {
        var rInfo = core.getRelicById(board.relics[k]);
        relicNames.push(rInfo ? tr(rInfo.nameKey, rInfo.id) : board.relics[k]);
      }
      addLabel(content, tr("sr.ui.relics", "Relics") + ": " + relicNames.join(", "), 520);
    }
  }

  function renderCodexTab(content) {
    addLabel(content, tr("sr.codex.title", "Elemental Chain Reactions"), 520);
    if (typeof content.row === "function") content.row();
    var i;
    for (i = 0; i < core.REACTION_LIST.length; i++) {
      var rx = core.REACTION_LIST[i];
      var bonusText = rx.bastionBonusDamage
        ? "[+" + rx.baseBonusDamage + "/+" + rx.bastionBonusDamage + "]"
        : "[+" + rx.baseBonusDamage + "]";
      var line = "[" + rx.color + "]" + tr(rx.nameKey, rx.id) + "[] (" +
        tr(rx.comboKey, "") + ") — " +
        tr(rx.descKey, "") + " " + bonusText;
      addLabel(content, line, 520);
      if (typeof content.row === "function") content.row();
    }
    addLabel(content, tr("sr.codex.tip", "Tip: Build Bastion Walls beside choke points to amplify Rift Repulsor Wall Slams."), 520);
  }

  function renderAboutTab(content) {
    addLabel(content, tr("sr.about.title", "Shattered Realms: Elemental Maze TD") + " v" + core.MOD_VERSION, 520);
    if (typeof content.row === "function") content.row();
    addLabel(content, tr("sr.about.platform", "Platform: Mindustry v7 (146+) & v8 (160+) on PC & Android."), 520);
    if (typeof content.row === "function") content.row();
    addLabel(content, tr("sr.about.ios_note", "Note: iOS builds disable Rhino JS mods; HJSON blocks still load."), 520);
    if (typeof content.row === "function") content.row();

    var linkRow = makeTable(content);
    var i;
    for (i = 0; i < core.ABOUT_LINKS.length; i++) {
      (function(link) {
        addButton(linkRow, tr(link.labelKey, link.fallback), function() {
          safeOpenURI(link.url);
        }, 250, 44);
        if (i % 2 === 1 && linkRow && typeof linkRow.row === "function") {
          linkRow.row();
        }
      })(core.ABOUT_LINKS[i]);
    }
  }

  function rebuildDialog() {
    if (!dialogInstance || !dialogInstance.cont) return;
    var cont = dialogInstance.cont;
    clearTable(cont);

    // Tab bar
    var tabs = makeTable(cont);
    addButton(tabs, tr("sr.tab.astrolabe", "Astrolabe"), function() {
      uiState.activeTab = "astrolabe";
      rebuildDialog();
    }, 150, 40);
    addButton(tabs, tr("sr.tab.codex", "Reactions"), function() {
      uiState.activeTab = "codex";
      rebuildDialog();
    }, 150, 40);
    addButton(tabs, tr("sr.tab.about", "About"), function() {
      uiState.activeTab = "about";
      rebuildDialog();
    }, 150, 40);
    if (typeof cont.row === "function") cont.row();

    if (typeof cont.pane === "function") {
      var paneCell = cont.pane(function(body) {
        if (uiState.activeTab === "codex") {
          renderCodexTab(body);
        } else if (uiState.activeTab === "about") {
          renderAboutTab(body);
        } else {
          renderAstrolabeTab(body);
        }
      });
      if (paneCell && typeof paneCell.grow === "function") {
        paneCell.grow();
      }
    } else if (uiState.activeTab === "codex") {
      renderCodexTab(cont);
    } else if (uiState.activeTab === "about") {
      renderAboutTab(cont);
    } else {
      renderAstrolabeTab(cont);
    }
  }

  function createDialogIfNeeded() {
    if (dialogInstance) return dialogInstance;
    if (typeof BaseDialog !== "function") return null;
    dialogInstance = new BaseDialog(tr("sr.dialog.title", "Shattered Realms Astrolabe"));
    if (typeof dialogInstance.addCloseButton === "function") {
      dialogInstance.addCloseButton();
    }
    return dialogInstance;
  }

  function openAstrolabeDialog(tab) {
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

  function installHudButton() {
    if (uiState.hudButtonAdded) return;
    try {
      if (typeof Vars !== "undefined" && Vars && Vars.ui && Vars.ui.hudGroup && typeof Vars.ui.hudGroup.fill === "function") {
        Vars.ui.hudGroup.fill(function(tbl) {
          if (tbl && typeof tbl.bottom === "function") {
            tbl.bottom().left().marginBottom(10).marginLeft(10);
          }
          addButton(tbl, tr("sr.hud.open", "Astrolabe"), function() {
            openAstrolabeDialog("astrolabe");
          }, 118, 38);
        });
        uiState.hudButtonAdded = true;
      }
    } catch (err) {
      logErr("HUD button install skipped: " + String(err));
    }

    try {
      if (!uiState.menuButtonAdded && typeof Vars !== "undefined" && Vars && Vars.ui && Vars.ui.menufrag && typeof Vars.ui.menufrag.addButton === "function") {
        Vars.ui.menufrag.addButton(tr("sr.hud.open", "Astrolabe"), function() {
          openAstrolabeDialog("astrolabe");
        });
        uiState.menuButtonAdded = true;
      }
    } catch (err) {
      // Optional menu button across v7/v8 differences
    }
  }

  function registerEvents() {
    if (typeof Events === "undefined" || !Events || typeof Events.on !== "function") {
      return;
    }
    if (typeof ClientLoadEvent !== "undefined") {
      Events.on(ClientLoadEvent, function() {
        try {
          installHudButton();
          logInfo("Loaded v" + core.MOD_VERSION + " (Elemental Maze TD & 6x6 Astrolabe).");
        } catch (err) {
          logErr("ClientLoadEvent error: " + String(err));
        }
      });
    }
    if (typeof TapEvent !== "undefined") {
      Events.on(TapEvent, function(e) {
        try {
          handleTap(e);
        } catch (err) {
          logErr("TapEvent error: " + String(err));
        }
      });
    }
    if (typeof UnitDamageEvent !== "undefined") {
      Events.on(UnitDamageEvent, function(e) {
        try {
          handleUnitDamage(e);
        } catch (err) {
          logErr("UnitDamageEvent error: " + String(err));
        }
      });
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
      getReactionTriggerCount: function() { return reactionTriggerCounter; },
      isApplyingReactionDamage: function() { return applyingReactionDamage; },
      getTrackedUnitCount: function() { return trackedUnitCount; }
    };
  }
})();
