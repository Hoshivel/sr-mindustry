/*
 * Shattered Realms: Elemental Maze TD - Core Reactions & 6x6 Astrolabe Engine
 * Strict ES5 / Rhino-compatible JavaScript (Mindustry v7 146+ & v8 160+).
 */

(function(root, factory) {
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory();
  } else {
    root.SRCoreReactions = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function() {
  "use strict";

  var MOD_ID = "sr-mindustry";
  var MOD_VERSION = "0.1.0";
  var BOARD_SIZE = 6;
  var UTM_QUERY = "?utm_source=sr_mindustry&utm_medium=mod_about";

  var ABOUT_LINKS = [
    {
      id: "site",
      labelKey: "sr.about.link.site",
      fallback: "Shattered Realms Official Site",
      url: "https://sr.hoshivel.com/" + UTM_QUERY
    },
    {
      id: "demo",
      labelKey: "sr.about.link.demo",
      fallback: "Browser Tactical Demo",
      url: "https://demo.sr.hoshivel.com/" + UTM_QUERY
    },
    {
      id: "repo",
      labelKey: "sr.about.link.repo",
      fallback: "GitHub Repository",
      url: "https://github.com/Hoshivel/sr-mindustry" + UTM_QUERY
    },
    {
      id: "issues",
      labelKey: "sr.about.link.issues",
      fallback: "Report Issues & Feedback",
      url: "https://github.com/Hoshivel/sr-mindustry/issues" + UTM_QUERY
    }
  ];

  var RUNES = ["flame", "frost", "vine", "rift", "wall"];

  var RUNE_META = {
    flame: { id: "flame", symbol: "F", color: "#ff7a3d", nameKey: "sr.rune.flame" },
    frost: { id: "frost", symbol: "I", color: "#66dcff", nameKey: "sr.rune.frost" },
    vine: { id: "vine", symbol: "V", color: "#63d973", nameKey: "sr.rune.vine" },
    rift: { id: "rift", symbol: "R", color: "#b980ff", nameKey: "sr.rune.rift" },
    wall: { id: "wall", symbol: "W", color: "#9aa8c7", nameKey: "sr.rune.wall" }
  };

  var REACTION_LIST = [
    {
      id: "vine_burn",
      nameKey: "sr.reaction.vine_burn.name",
      comboKey: "sr.reaction.vine_burn.combo",
      descKey: "sr.reaction.vine_burn.desc",
      color: "#ff8c42",
      baseBonusDamage: 32,
      aoeRadius: 48
    },
    {
      id: "frost_shatter",
      nameKey: "sr.reaction.frost_shatter.name",
      comboKey: "sr.reaction.frost_shatter.combo",
      descKey: "sr.reaction.frost_shatter.desc",
      color: "#7ae5ff",
      baseBonusDamage: 55,
      aoeRadius: 36
    },
    {
      id: "steam_blind",
      nameKey: "sr.reaction.steam_blind.name",
      comboKey: "sr.reaction.steam_blind.combo",
      descKey: "sr.reaction.steam_blind.desc",
      color: "#d9e8f5",
      baseBonusDamage: 24,
      aoeRadius: 40
    },
    {
      id: "wall_slam",
      nameKey: "sr.reaction.wall_slam.name",
      comboKey: "sr.reaction.wall_slam.combo",
      descKey: "sr.reaction.wall_slam.desc",
      color: "#c99dff",
      baseBonusDamage: 46,
      bastionBonusDamage: 62,
      aoeRadius: 28
    },
    {
      id: "scatter_trap",
      nameKey: "sr.reaction.scatter_trap.name",
      comboKey: "sr.reaction.scatter_trap.combo",
      descKey: "sr.reaction.scatter_trap.desc",
      color: "#7ee87e",
      baseBonusDamage: 20,
      aoeRadius: 56
    }
  ];

  var RELICS = [
    {
      id: "ember_core",
      nameKey: "sr.relic.ember_core.name",
      descKey: "sr.relic.ember_core.desc",
      color: "#ff8243"
    },
    {
      id: "glacier_lens",
      nameKey: "sr.relic.glacier_lens.name",
      descKey: "sr.relic.glacier_lens.desc",
      color: "#6ce0ff"
    },
    {
      id: "thorn_sigil",
      nameKey: "sr.relic.thorn_sigil.name",
      descKey: "sr.relic.thorn_sigil.desc",
      color: "#6ee67c"
    },
    {
      id: "bastion_echo",
      nameKey: "sr.relic.bastion_echo.name",
      descKey: "sr.relic.bastion_echo.desc",
      color: "#b7c4e0"
    },
    {
      id: "rift_capacitor",
      nameKey: "sr.relic.rift_capacitor.name",
      descKey: "sr.relic.rift_capacitor.desc",
      color: "#c08cff"
    },
    {
      id: "astral_conduit",
      nameKey: "sr.relic.astral_conduit.name",
      descKey: "sr.relic.astral_conduit.desc",
      color: "#f5d07a"
    }
  ];

  var DIRS = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1]
  ];

  var PUZZLES = [
    {
      id: "p1",
      nameKey: "sr.puzzle.p1.name",
      descKey: "sr.puzzle.p1.desc",
      par: 2,
      maxMoves: 3,
      budget: { flame: 2, frost: 1, vine: 1, rift: 1, wall: 0 },
      grid: [
        "..E...",
        "..V...",
        ".E.E..",
        "......",
        "......",
        "......"
      ],
      solutionMoves: [
        { r: 2, c: 2, rune: "flame" },
        { r: 0, c: 1, rune: "flame" }
      ]
    },
    {
      id: "p2",
      nameKey: "sr.puzzle.p2.name",
      descKey: "sr.puzzle.p2.desc",
      par: 2,
      maxMoves: 3,
      budget: { flame: 0, frost: 1, vine: 1, rift: 2, wall: 2 },
      grid: [
        "......",
        "..H...",
        "...HW.",
        "......",
        "......",
        "......"
      ],
      solutionMoves: [
        { r: 0, c: 2, rune: "wall" },
        { r: 2, c: 2, rune: "rift" }
      ]
    },
    {
      id: "p3",
      nameKey: "sr.puzzle.p3.name",
      descKey: "sr.puzzle.p3.desc",
      par: 3,
      maxMoves: 4,
      budget: { flame: 1, frost: 3, vine: 1, rift: 1, wall: 0 },
      grid: [
        ".W..W.",
        "......",
        "..B...",
        "......",
        ".W..W.",
        "......"
      ],
      solutionMoves: [
        { r: 1, c: 2, rune: "frost" },
        { r: 2, c: 1, rune: "frost" },
        { r: 2, c: 3, rune: "frost" }
      ]
    },
    {
      id: "p4",
      nameKey: "sr.puzzle.p4.name",
      descKey: "sr.puzzle.p4.desc",
      par: 3,
      maxMoves: 4,
      budget: { flame: 2, frost: 2, vine: 0, rift: 1, wall: 1 },
      grid: [
        "..W...",
        ".W.W..",
        "..H...",
        ".E....",
        "......",
        "......"
      ],
      solutionMoves: [
        { r: 2, c: 1, rune: "frost" },
        { r: 2, c: 3, rune: "flame" },
        { r: 3, c: 2, rune: "flame" }
      ]
    },
    {
      id: "p5",
      nameKey: "sr.puzzle.p5.name",
      descKey: "sr.puzzle.p5.desc",
      par: 2,
      maxMoves: 3,
      budget: { flame: 2, frost: 1, vine: 1, rift: 2, wall: 1 },
      grid: [
        "......",
        "..EV..",
        "..E.E.",
        "..W...",
        "......",
        "......"
      ],
      solutionMoves: [
        { r: 1, c: 4, rune: "rift" },
        { r: 0, c: 2, rune: "flame" }
      ]
    },
    {
      id: "p6",
      nameKey: "sr.puzzle.p6.name",
      descKey: "sr.puzzle.p6.desc",
      par: 4,
      maxMoves: 5,
      budget: { flame: 2, frost: 1, vine: 1, rift: 1, wall: 1 },
      grid: [
        "..W...",
        ".B.H..",
        "..V...",
        ".H.E..",
        "..W...",
        "......"
      ],
      solutionMoves: [
        { r: 1, c: 2, rune: "flame" },
        { r: 2, c: 2, rune: "vine" },
        { r: 2, c: 3, rune: "rift" },
        { r: 2, c: 1, rune: "flame" }
      ]
    }
  ];

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function cloneBudget(b) {
    var out = {};
    var i;
    for (i = 0; i < RUNES.length; i++) {
      var r = RUNES[i];
      out[r] = b && typeof b[r] === "number" ? b[r] : 0;
    }
    return out;
  }

  function createRng(seed) {
    var s = typeof seed === "number" && isFinite(seed) ? (seed | 0) : 133791;
    if (s === 0) s = 2463534242 | 0;
    return {
      nextUint32: function() {
        // xorshift32 deterministic PRNG
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        return s >>> 0;
      },
      nextFloat: function() {
        return this.nextUint32() / 4294967296;
      },
      nextInt: function(max) {
        if (!max || max <= 1) return 0;
        return this.nextUint32() % max;
      },
      getState: function() {
        return s >>> 0;
      }
    };
  }

  function createUnitMarkState() {
    return {
      burn: 0,
      frost: 0,
      vine: 0,
      lastHitMs: 0,
      lastReactionMs: 0,
      cooldowns: {}
    };
  }

  /*
   * Evaluate live Mindustry cross-turret elemental chain reactions.
   * Returns { reactions: [...], totalBonusDamage: number, consumeFrost: boolean, applyBlind: boolean, spreadVine: boolean }.
   */
  function evaluateTurretReaction(state, event) {
    var result = {
      reactions: [],
      totalBonusDamage: 0,
      consumeFrost: false,
      applyBlind: false,
      spreadVine: false
    };

    if (!state || !event || typeof event !== "object") {
      return result;
    }

    var element = event.element;
    var nowMs = typeof event.nowMs === "number" && isFinite(event.nowMs) ? event.nowMs : 0;
    var cooldownMs = typeof event.cooldownMs === "number" && isFinite(event.cooldownMs) ? event.cooldownMs : 350;
    var nearWall = Boolean(event.nearWall);
    var nearBastion = Boolean(event.nearBastion);
    var nearVine = Boolean(event.nearVine);

    if (!state.cooldowns) {
      state.cooldowns = {};
    }

    function canFire(reactionId) {
      if (cooldownMs <= 0) return true;
      var prev = hasOwn(state.cooldowns, reactionId) ? state.cooldowns[reactionId] : -999999;
      return (nowMs - prev) >= cooldownMs;
    }

    function fire(reactionId, bonusDamage, radius) {
      state.cooldowns[reactionId] = nowMs;
      state.lastReactionMs = nowMs;
      result.reactions.push({
        id: reactionId,
        bonusDamage: bonusDamage,
        radius: radius
      });
      result.totalBonusDamage += bonusDamage;
    }

    state.lastHitMs = nowMs;

    if (element === "flame") {
      if (state.vine > 0 && canFire("vine_burn")) {
        state.vine = 0;
        fire("vine_burn", 32, 48);
      }
      if (state.frost > 0 && canFire("steam_blind")) {
        state.frost = Math.max(0, state.frost - 1);
        result.applyBlind = true;
        fire("steam_blind", 24, 40);
      }
      state.burn = 1;
    } else if (element === "frost") {
      if (state.burn > 0 && canFire("steam_blind")) {
        state.burn = 0;
        result.applyBlind = true;
        fire("steam_blind", 24, 40);
      }
      state.frost = (state.frost || 0) + 1;
      if (state.frost >= 3 && canFire("frost_shatter")) {
        state.frost = 0;
        result.consumeFrost = true;
        fire("frost_shatter", 55, 36);
      }
    } else if (element === "vine") {
      if (state.burn > 0 && canFire("vine_burn")) {
        state.burn = 0;
        fire("vine_burn", 32, 48);
      } else {
        state.vine = 1;
      }
    } else if (element === "rift") {
      if ((nearWall || nearBastion) && canFire("wall_slam")) {
        fire("wall_slam", nearBastion ? 62 : 46, 28);
      }
      if ((state.vine > 0 || nearVine) && canFire("scatter_trap")) {
        result.spreadVine = true;
        fire("scatter_trap", 20, 56);
      }
    }

    return result;
  }

  function hasRelic(board, relicId) {
    var i;
    if (!board || !board.relics) return false;
    for (i = 0; i < board.relics.length; i++) {
      if (board.relics[i] === relicId) return true;
    }
    return false;
  }

  function enemyHpForChar(ch) {
    if (ch === "E") return 4;
    if (ch === "H") return 6;
    if (ch === "B") return 8;
    return 0;
  }

  function parseGrid(lines) {
    var tiles = [];
    var enemies = [];
    var r, c, line, ch, hp;
    var nextId = 1;
    for (r = 0; r < BOARD_SIZE; r++) {
      var row = [];
      line = lines[r] || "......";
      for (c = 0; c < BOARD_SIZE; c++) {
        ch = c < line.length ? line.charAt(c) : ".";
        hp = enemyHpForChar(ch);
        if (hp > 0) {
          row.push(".");
          enemies.push({
            id: nextId,
            kind: ch,
            r: r,
            c: c,
            hp: hp,
            maxHp: hp,
            burn: false,
            frost: 0,
            vine: false,
            blind: false
          });
          nextId += 1;
        } else if (ch === "W" || ch === "V") {
          row.push(ch);
        } else {
          row.push(".");
        }
      }
      tiles.push(row);
    }
    return { tiles: tiles, enemies: enemies, nextEnemyId: nextId };
  }

  function findEnemyAt(board, r, c) {
    var i;
    for (i = 0; i < board.enemies.length; i++) {
      var e = board.enemies[i];
      if (e.hp > 0 && e.r === r && e.c === c) {
        return e;
      }
    }
    return null;
  }

  function countLivingEnemies(board) {
    var n = 0;
    var i;
    for (i = 0; i < board.enemies.length; i++) {
      if (board.enemies[i].hp > 0) n += 1;
    }
    return n;
  }

  function totalRemainingRunes(budget) {
    var sum = 0;
    var i;
    for (i = 0; i < RUNES.length; i++) {
      sum += budget[RUNES[i]] || 0;
    }
    return sum;
  }

  function hasAnyPlaceableEmptyTile(board) {
    var r, c;
    for (r = 0; r < BOARD_SIZE; r++) {
      for (c = 0; c < BOARD_SIZE; c++) {
        if (board.tiles[r][c] === "." && !findEnemyAt(board, r, c)) {
          return true;
        }
      }
    }
    return false;
  }

  function applyDamage(enemy, amount) {
    if (!enemy || enemy.hp <= 0 || amount <= 0) return 0;
    var applied = Math.min(enemy.hp, amount);
    enemy.hp -= applied;
    return applied;
  }

  function isInBounds(r, c) {
    return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
  }

  function getPuzzleByIndex(index) {
    if (index < 0 || index >= PUZZLES.length) return null;
    return PUZZLES[index];
  }

  function createPuzzleGame(puzzleIndex) {
    var p = getPuzzleByIndex(puzzleIndex) || PUZZLES[0];
    var parsed = parseGrid(p.grid);
    return {
      mode: "puzzle",
      puzzleIndex: puzzleIndex >= 0 && puzzleIndex < PUZZLES.length ? puzzleIndex : 0,
      puzzleId: p.id,
      nameKey: p.nameKey,
      descKey: p.descKey,
      par: p.par,
      maxMoves: p.maxMoves,
      moves: 0,
      score: 0,
      wave: 1,
      reactionsCount: 0,
      phase: "playing",
      tiles: parsed.tiles,
      enemies: parsed.enemies,
      nextEnemyId: parsed.nextEnemyId,
      budget: cloneBudget(p.budget),
      relics: [],
      draftOptions: [],
      lastReactions: [],
      rngState: 0,
      breaches: 0,
      lastMessage: "ready"
    };
  }

  function computeEndlessBudget(wave, relics, masteryStacks) {
    var fakeBoard = { relics: relics || [] };
    var extra = typeof masteryStacks === "number" && masteryStacks > 0 ? masteryStacks : 0;
    var b = {
      flame: 2 + (wave >= 3 ? 1 : 0) + (hasRelic(fakeBoard, "rift_capacitor") ? 1 : 0) + Math.floor((extra + 1) / 2),
      frost: 2 + (wave >= 4 ? 1 : 0),
      vine: 2 + (hasRelic(fakeBoard, "thorn_sigil") ? 1 : 0),
      rift: 2 + (hasRelic(fakeBoard, "rift_capacitor") ? 1 : 0) + Math.floor(extra / 2),
      wall: 1 + (hasRelic(fakeBoard, "bastion_echo") ? 1 : 0)
    };
    return b;
  }

  function spawnEndlessWave(board) {
    var rng = createRng(board.rngState);
    var r, c;
    board.tiles = [];
    for (r = 0; r < BOARD_SIZE; r++) {
      var row = [];
      for (c = 0; c < BOARD_SIZE; c++) {
        row.push(".");
      }
      board.tiles.push(row);
    }
    board.enemies = [];

    // Place 2 deterministic walls and 2 vines in mid-board
    var wallCount = 0;
    var guard = 0;
    while (wallCount < 2 && guard < 40) {
      guard += 1;
      var wr = 1 + rng.nextInt(4);
      var wc = rng.nextInt(BOARD_SIZE);
      if (board.tiles[wr][wc] === ".") {
        board.tiles[wr][wc] = "W";
        wallCount += 1;
      }
    }

    var vineCount = 0;
    guard = 0;
    while (vineCount < 2 && guard < 40) {
      guard += 1;
      var vr = 1 + rng.nextInt(3);
      var vc = rng.nextInt(BOARD_SIZE);
      if (board.tiles[vr][vc] === ".") {
        board.tiles[vr][vc] = "V";
        vineCount += 1;
      }
    }

    // Spawn enemies in upper rows
    var enemyCount = Math.min(6, 2 + board.wave);
    var spawned = 0;
    guard = 0;
    while (spawned < enemyCount && guard < 80) {
      guard += 1;
      var er = rng.nextInt(3);
      var ec = rng.nextInt(BOARD_SIZE);
      if (board.tiles[er][ec] === "." && !findEnemyAt(board, er, ec)) {
        var kind = "E";
        if (board.wave >= 3 && spawned === 0) {
          kind = "B";
        } else if (board.wave >= 2 && spawned % 2 === 1) {
          kind = "H";
        }
        var baseHp = enemyHpForChar(kind) + Math.floor((board.wave - 1) / 2);
        board.enemies.push({
          id: board.nextEnemyId,
          kind: kind,
          r: er,
          c: ec,
          hp: baseHp,
          maxHp: baseHp,
          burn: false,
          frost: 0,
          vine: false,
          blind: false
        });
        board.nextEnemyId += 1;
        spawned += 1;
      }
    }

    board.moves = 0;
    board.maxMoves = 6 + Math.min(4, Math.floor(board.wave / 2));
    board.par = Math.max(2, enemyCount);
    board.budget = computeEndlessBudget(board.wave, board.relics, board.masteryStacks);
    board.rngState = rng.getState();
    board.phase = "playing";
    board.draftOptions = [];
    board.lastMessage = "wave_" + board.wave;
  }

  function createEndlessGame(seed) {
    var initSeed = typeof seed === "number" && isFinite(seed) ? seed : 20260711;
    var rng = createRng(initSeed);
    var board = {
      mode: "endless",
      puzzleIndex: -1,
      puzzleId: "endless",
      nameKey: "sr.endless.title",
      descKey: "sr.endless.desc",
      par: 3,
      maxMoves: 6,
      moves: 0,
      score: 0,
      wave: 1,
      reactionsCount: 0,
      phase: "playing",
      tiles: [],
      enemies: [],
      nextEnemyId: 1,
      budget: cloneBudget({}),
      relics: [],
      masteryStacks: 0,
      draftOptions: [],
      lastReactions: [],
      initialSeed: initSeed,
      rngState: rng.getState(),
      breaches: 0,
      lastMessage: "wave_1"
    };
    spawnEndlessWave(board);
    return board;
  }

  function pickThreeRelics(board) {
    var rng = createRng(board.rngState ^ (board.wave * 7919));
    var unowned = [];
    var owned = [];
    var i;
    for (i = 0; i < RELICS.length; i++) {
      if (hasRelic(board, RELICS[i].id)) {
        owned.push(RELICS[i].id);
      } else {
        unowned.push(RELICS[i].id);
      }
    }
    var picked = [];
    while (picked.length < 3 && unowned.length > 0) {
      var uIdx = rng.nextInt(unowned.length);
      picked.push(unowned.splice(uIdx, 1)[0]);
    }
    while (picked.length < 3 && owned.length > 0) {
      var oIdx = rng.nextInt(owned.length);
      picked.push(owned.splice(oIdx, 1)[0]);
    }
    board.rngState = rng.getState();
    return picked;
  }

  function getRelicById(id) {
    var i;
    for (i = 0; i < RELICS.length; i++) {
      if (RELICS[i].id === id) return RELICS[i];
    }
    return null;
  }

  function selectRelic(board, optionIndex) {
    if (!board || board.phase !== "relic_draft") {
      return { ok: false, reason: "not_in_draft" };
    }
    if (optionIndex < 0 || optionIndex >= board.draftOptions.length) {
      return { ok: false, reason: "invalid_option" };
    }
    var relicId = board.draftOptions[optionIndex];
    var isDuplicate = hasRelic(board, relicId);
    var scoreBonus = 50;
    if (isDuplicate) {
      // Grant real mastery bonus when all relics are nearly/fully owned
      board.masteryStacks = (board.masteryStacks || 0) + 1;
      scoreBonus = 150;
      if (board.breaches > 0) {
        board.breaches -= 1;
      }
    } else {
      board.relics.push(relicId);
    }
    board.wave += 1;
    board.score += scoreBonus;
    spawnEndlessWave(board);
    return {
      ok: true,
      relicId: relicId,
      duplicateBonus: isDuplicate,
      scoreBonus: scoreBonus,
      wave: board.wave
    };
  }

  function advanceEnemiesStep(board) {
    var i;
    for (i = 0; i < board.enemies.length; i++) {
      var e = board.enemies[i];
      if (e.hp <= 0) continue;
      if (e.blind) {
        e.blind = false;
        continue;
      }
      if (e.vine) {
        // Rooted enemies skip one step and shed root
        e.vine = false;
        continue;
      }
      var nr = e.r + 1;
      var nc = e.c;
      if (nr >= BOARD_SIZE) {
        board.breaches += 1;
        e.hp = 0;
        continue;
      }
      if (board.tiles[nr][nc] !== "W" && !findEnemyAt(board, nr, nc)) {
        e.r = nr;
        e.c = nc;
      }
    }
  }

  function placeRune(board, r, c, rune) {
    if (!board || board.phase !== "playing") {
      return { ok: false, reason: "not_playing", reactions: [] };
    }
    if (!isInBounds(r, c)) {
      return { ok: false, reason: "out_of_bounds", reactions: [] };
    }
    if (RUNES.indexOf(rune) === -1) {
      return { ok: false, reason: "invalid_rune", reactions: [] };
    }
    if (!board.budget || (board.budget[rune] || 0) <= 0) {
      return { ok: false, reason: "no_budget", reactions: [] };
    }
    if (board.tiles[r][c] !== "." || findEnemyAt(board, r, c)) {
      return { ok: false, reason: "occupied", reactions: [] };
    }

    var triggered = [];
    var emberBonus = hasRelic(board, "ember_core") ? 1 : 0;
    var steamBonus = hasRelic(board, "astral_conduit") ? 2 : 0;
    var thornBonus = hasRelic(board, "thorn_sigil") ? 1 : 0;
    var bastionBonus = hasRelic(board, "bastion_echo") ? 2 : 0;
    var frostThreshold = hasRelic(board, "glacier_lens") ? 2 : 3;

    function recordReaction(id, cr, cc) {
      triggered.push({ id: id, r: cr, c: cc });
      board.reactionsCount += 1;
      var pts = hasRelic(board, "astral_conduit") ? 38 : 30;
      board.score += pts;
    }

    function triggerVineBurnAoE(cr, cc) {
      var j;
      for (j = 0; j < board.enemies.length; j++) {
        var ae = board.enemies[j];
        if (ae.hp <= 0) continue;
        var dist = Math.abs(ae.r - cr) + Math.abs(ae.c - cc);
        if (dist <= 2) {
          applyDamage(ae, 3 + emberBonus);
        }
      }
      recordReaction("vine_burn", cr, cc);
    }

    function triggerScatterTrapAoE(cr, cc) {
      var j;
      for (j = 0; j < board.enemies.length; j++) {
        var se = board.enemies[j];
        if (se.hp <= 0) continue;
        var d = Math.max(Math.abs(se.r - cr), Math.abs(se.c - cc));
        if (d <= 1) {
          applyDamage(se, 2 + thornBonus);
          se.vine = true;
        }
      }
      recordReaction("scatter_trap", cr, cc);
    }

    board.moves += 1;
    board.budget[rune] -= 1;

    var i, nr, nc, target;

    if (rune === "flame") {
      board.tiles[r][c] = "R:flame";
      for (i = 0; i < DIRS.length; i++) {
        nr = r + DIRS[i][0];
        nc = c + DIRS[i][1];
        if (!isInBounds(nr, nc)) continue;
        target = findEnemyAt(board, nr, nc);
        if (target) {
          applyDamage(target, 2 + emberBonus);
          if (target.frost > 0) {
            target.frost = Math.max(0, target.frost - 1);
            target.blind = true;
            applyDamage(target, 2 + steamBonus);
            recordReaction("steam_blind", nr, nc);
          }
          if (target.vine) {
            target.vine = false;
            triggerVineBurnAoE(nr, nc);
          }
          target.burn = true;
        }
        if (board.tiles[nr][nc] === "V") {
          board.tiles[nr][nc] = ".";
          triggerVineBurnAoE(nr, nc);
        }
      }
    } else if (rune === "frost") {
      board.tiles[r][c] = "R:frost";
      for (i = 0; i < DIRS.length; i++) {
        nr = r + DIRS[i][0];
        nc = c + DIRS[i][1];
        if (!isInBounds(nr, nc)) continue;
        target = findEnemyAt(board, nr, nc);
        if (target) {
          applyDamage(target, 1);
          if (target.burn) {
            target.burn = false;
            target.blind = true;
            applyDamage(target, 2 + steamBonus);
            recordReaction("steam_blind", nr, nc);
          }
          target.frost += 1;
          if (target.frost >= frostThreshold) {
            target.frost = 0;
            applyDamage(target, 5);
            recordReaction("frost_shatter", nr, nc);
          }
        }
      }
    } else if (rune === "vine") {
      board.tiles[r][c] = "V";
      for (i = 0; i < DIRS.length; i++) {
        nr = r + DIRS[i][0];
        nc = c + DIRS[i][1];
        if (!isInBounds(nr, nc)) continue;
        target = findEnemyAt(board, nr, nc);
        if (target) {
          applyDamage(target, 1);
          if (target.burn) {
            target.burn = false;
            triggerVineBurnAoE(nr, nc);
          } else {
            target.vine = true;
          }
        }
      }
    } else if (rune === "rift") {
      board.tiles[r][c] = "R:rift";
      var pushList = [];
      for (i = 0; i < DIRS.length; i++) {
        nr = r + DIRS[i][0];
        nc = c + DIRS[i][1];
        if (!isInBounds(nr, nc)) continue;
        if (board.tiles[nr][nc] === "V") {
          triggerScatterTrapAoE(nr, nc);
        }
        target = findEnemyAt(board, nr, nc);
        if (target) {
          pushList.push({
            enemy: target,
            dr: DIRS[i][0],
            dc: DIRS[i][1]
          });
        }
      }
      for (i = 0; i < pushList.length; i++) {
        var pItem = pushList[i];
        var pe = pItem.enemy;
        if (pe.hp <= 0) continue;
        applyDamage(pe, 2);
        if (pe.hp <= 0) continue;
        var pr = pe.r + pItem.dr;
        var pc = pe.c + pItem.dc;
        if (!isInBounds(pr, pc) || board.tiles[pr][pc] === "W") {
          applyDamage(pe, 4 + bastionBonus);
          recordReaction("wall_slam", pe.r, pe.c);
        } else {
          var blocker = findEnemyAt(board, pr, pc);
          if (blocker) {
            applyDamage(pe, 1);
            applyDamage(blocker, 1);
          } else {
            pe.r = pr;
            pe.c = pc;
            if (board.tiles[pr][pc] === "V") {
              triggerScatterTrapAoE(pr, pc);
            }
          }
        }
      }
    } else if (rune === "wall") {
      board.tiles[r][c] = "W";
    }

    board.lastReactions = triggered;
    board.lastMessage = triggered.length > 0 ? triggered[0].id : rune;

    var remaining = countLivingEnemies(board);
    if (remaining === 0) {
      if (board.mode === "puzzle") {
        board.phase = "won";
        var parBonus = Math.max(0, (board.par - board.moves) * 25);
        board.score += 150 + parBonus;
      } else {
        board.score += 100 + board.wave * 20;
        board.draftOptions = pickThreeRelics(board);
        board.phase = "relic_draft";
      }
    } else {
      if (board.mode === "endless" && board.moves % 3 === 0) {
        advanceEnemiesStep(board);
        if (board.breaches > 0) {
          board.phase = "lost";
          return {
            ok: true,
            reactions: triggered,
            phase: board.phase,
            enemiesRemaining: countLivingEnemies(board)
          };
        }
      }
      if (
        board.moves >= board.maxMoves ||
        totalRemainingRunes(board.budget) <= 0 ||
        !hasAnyPlaceableEmptyTile(board)
      ) {
        board.phase = "lost";
      }
    }

    return {
      ok: true,
      reactions: triggered,
      phase: board.phase,
      enemiesRemaining: countLivingEnemies(board)
    };
  }

  function resetGame(board) {
    if (!board) return createPuzzleGame(0);
    if (board.mode === "endless") {
      var seed = typeof board.initialSeed === "number" && isFinite(board.initialSeed) ? board.initialSeed : 20260711;
      return createEndlessGame(seed);
    }
    return createPuzzleGame(board.puzzleIndex);
  }

  return {
    MOD_ID: MOD_ID,
    MOD_VERSION: MOD_VERSION,
    BOARD_SIZE: BOARD_SIZE,
    UTM_QUERY: UTM_QUERY,
    ABOUT_LINKS: ABOUT_LINKS,
    RUNES: RUNES,
    RUNE_META: RUNE_META,
    REACTION_LIST: REACTION_LIST,
    RELICS: RELICS,
    PUZZLES: PUZZLES,
    createRng: createRng,
    createUnitMarkState: createUnitMarkState,
    evaluateTurretReaction: evaluateTurretReaction,
    createPuzzleGame: createPuzzleGame,
    createEndlessGame: createEndlessGame,
    placeRune: placeRune,
    selectRelic: selectRelic,
    resetGame: resetGame,
    findEnemyAt: findEnemyAt,
    countLivingEnemies: countLivingEnemies,
    getRelicById: getRelicById,
    getPuzzleByIndex: getPuzzleByIndex
  };
});
