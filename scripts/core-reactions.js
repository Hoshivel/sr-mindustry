/*
 * Shattered Realms: Elemental Maze TD v1.0.0 - Core Engine
 * Strict ES5 / Rhino-compatible JavaScript (Mindustry v7 146+ & v8 160+, PC & Android).
 * Deterministic PRNG only - zero Math.random usage.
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
  var MOD_VERSION = "1.0.0";
  var BOARD_SIZE = 6;
  var UTM_QUERY = "?utm_source=sr_mindustry&utm_medium=mod_about";

  var ABOUT_LINKS = [
    {
      id: "demo",
      labelKey: "sr.about.link.demo",
      fallback: "Browser Tactical Demo (demo.sr.hoshivel.com)",
      url: "https://demo.sr.hoshivel.com/" + UTM_QUERY
    },
    {
      id: "site",
      labelKey: "sr.about.link.site",
      fallback: "Official Site (sr.hoshivel.com)",
      url: "https://sr.hoshivel.com/" + UTM_QUERY
    },
    {
      id: "hoshivel",
      labelKey: "sr.about.link.hoshivel",
      fallback: "Hoshivel Portal (hoshivel.com)",
      url: "https://hoshivel.com/" + UTM_QUERY
    },
    {
      id: "repo",
      labelKey: "sr.about.link.repo",
      fallback: "GitHub (Hoshivel/sr-mindustry)",
      url: "https://github.com/Hoshivel/sr-mindustry" + UTM_QUERY
    }
  ];

  // -------------------------------------------------------------------------
  // Codex Data: 6 Turrets, 4 Defense/Tactical Blocks, 6 Elemental Reactions
  // -------------------------------------------------------------------------

  var TURRET_CODEX = [
    { id: "sr-flame-pylon", element: "flame", color: "#ff8547", status: "sr-wildfire-burn" },
    { id: "sr-frost-obelisk", element: "frost", color: "#66dcff", status: "sr-frost-marked" },
    { id: "sr-vine-snare", element: "vine", color: "#6ee67c", status: "sr-vine-rooted" },
    { id: "sr-rift-repulsor", element: "rift", color: "#c58cff", status: "knockback" },
    { id: "sr-storm-capacitor", element: "storm", color: "#5ce6ff", status: "sr-electrified-mist" },
    { id: "sr-astral-prism", element: "astral", color: "#f5d07a", status: "sr-astral-vulnerable" }
  ];

  var BLOCK_CODEX = [
    { id: "sr-bastion-wall", role: "defense", color: "#9aa8c7" },
    { id: "sr-star-conduit", role: "effect", color: "#f5d07a" },
    { id: "sr-cryo-mender", role: "defense", color: "#66dcff" },
    { id: "sr-tectonic-pylon", role: "defense", color: "#ffaa4c" }
  ];

  var REACTION_LIST = [
    {
      id: "wildfire",
      nameKey: "sr.reaction.wildfire.name",
      comboKey: "sr.reaction.wildfire.combo",
      descKey: "sr.reaction.wildfire.desc",
      color: "#ff8547",
      baseBonusDamage: 36,
      aoeRadius: 52
    },
    {
      id: "steam_meltdown",
      nameKey: "sr.reaction.steam_meltdown.name",
      comboKey: "sr.reaction.steam_meltdown.combo",
      descKey: "sr.reaction.steam_meltdown.desc",
      color: "#d9eeff",
      baseBonusDamage: 28,
      aoeRadius: 44
    },
    {
      id: "permafrost_shatter",
      nameKey: "sr.reaction.permafrost_shatter.name",
      comboKey: "sr.reaction.permafrost_shatter.combo",
      descKey: "sr.reaction.permafrost_shatter.desc",
      color: "#8ceeff",
      baseBonusDamage: 64,
      aoeRadius: 42
    },
    {
      id: "briar_bind",
      nameKey: "sr.reaction.briar_bind.name",
      comboKey: "sr.reaction.briar_bind.combo",
      descKey: "sr.reaction.briar_bind.desc",
      color: "#6ee67c",
      baseBonusDamage: 24,
      aoeRadius: 60
    },
    {
      id: "electrified_mist",
      nameKey: "sr.reaction.electrified_mist.name",
      comboKey: "sr.reaction.electrified_mist.combo",
      descKey: "sr.reaction.electrified_mist.desc",
      color: "#5ce6ff",
      baseBonusDamage: 44,
      aoeRadius: 64
    },
    {
      id: "rift_cliff_drop",
      nameKey: "sr.reaction.rift_cliff_drop.name",
      comboKey: "sr.reaction.rift_cliff_drop.combo",
      descKey: "sr.reaction.rift_cliff_drop.desc",
      color: "#c58cff",
      baseBonusDamage: 48,
      bastionBonusDamage: 68,
      tectonicBonusDamage: 78,
      aoeRadius: 32
    }
  ];

  // -------------------------------------------------------------------------
  // 5 Shattered Realms Heroes, 16 Tactical Cards, 8 Relics, 6-Stage Constellation
  // -------------------------------------------------------------------------

  var HEROES = [
    {
      id: "hakuto",
      nameKey: "sr.hero.hakuto.name",
      titleKey: "sr.hero.hakuto.title",
      ultNameKey: "sr.hero.hakuto.ult",
      element: "frost",
      color: "#66dcff",
      badge: "HK",
      maxHp: 16,
      atk: 3,
      moveRange: 2,
      atkRange: 3
    },
    {
      id: "sekien",
      nameKey: "sr.hero.sekien.name",
      titleKey: "sr.hero.sekien.title",
      ultNameKey: "sr.hero.sekien.ult",
      element: "flame",
      color: "#ff8547",
      badge: "SK",
      maxHp: 14,
      atk: 4,
      moveRange: 2,
      atkRange: 3
    },
    {
      id: "shadow",
      nameKey: "sr.hero.shadow.name",
      titleKey: "sr.hero.shadow.title",
      ultNameKey: "sr.hero.shadow.ult",
      element: "rift",
      color: "#c58cff",
      badge: "SH",
      maxHp: 15,
      atk: 4,
      moveRange: 3,
      atkRange: 2
    },
    {
      id: "aoiro",
      nameKey: "sr.hero.aoiro.name",
      titleKey: "sr.hero.aoiro.title",
      ultNameKey: "sr.hero.aoiro.ult",
      element: "vine",
      color: "#6ee67c",
      badge: "AO",
      maxHp: 15,
      atk: 3,
      moveRange: 2,
      atkRange: 3
    },
    {
      id: "kaijin",
      nameKey: "sr.hero.kaijin.name",
      titleKey: "sr.hero.kaijin.title",
      ultNameKey: "sr.hero.kaijin.ult",
      element: "astral",
      color: "#f5d07a",
      badge: "KJ",
      maxHp: 16,
      atk: 3,
      moveRange: 2,
      atkRange: 3
    }
  ];

  var TACTICAL_CARDS = [
    { id: "ember_bolt", nameKey: "sr.card.ember_bolt", cost: 1, element: "flame", power: 3, range: 3, aoe: 0, kind: "attack", color: "#ff8547" },
    { id: "solar_flare", nameKey: "sr.card.solar_flare", cost: 2, element: "flame", power: 4, range: 3, aoe: 1, kind: "attack", color: "#ff6b2b" },
    { id: "cryo_lance", nameKey: "sr.card.cryo_lance", cost: 1, element: "frost", power: 2, range: 4, aoe: 0, kind: "attack", stacks: 2, color: "#66dcff" },
    { id: "glacier_nova", nameKey: "sr.card.glacier_nova", cost: 2, element: "frost", power: 3, range: 3, aoe: 1, kind: "attack", stacks: 1, color: "#4bc2f0" },
    { id: "briar_shot", nameKey: "sr.card.briar_shot", cost: 1, element: "vine", power: 2, range: 3, aoe: 0, kind: "attack", plantVine: true, color: "#6ee67c" },
    { id: "thorn_bloom", nameKey: "sr.card.thorn_bloom", cost: 2, element: "vine", power: 3, range: 3, aoe: 1, kind: "attack", plantVine: true, color: "#47bf58" },
    { id: "rift_shove", nameKey: "sr.card.rift_shove", cost: 1, element: "rift", power: 2, range: 3, aoe: 0, kind: "attack", push: 1, color: "#c58cff" },
    { id: "gravity_well", nameKey: "sr.card.gravity_well", cost: 2, element: "rift", power: 3, range: 3, aoe: 1, kind: "attack", push: 1, color: "#a464eb" },
    { id: "storm_arc", nameKey: "sr.card.storm_arc", cost: 1, element: "storm", power: 3, range: 4, aoe: 0, kind: "attack", color: "#5ce6ff" },
    { id: "tempest_surge", nameKey: "sr.card.tempest_surge", cost: 2, element: "storm", power: 4, range: 3, aoe: 1, kind: "attack", color: "#36b8e8" },
    { id: "astral_beam", nameKey: "sr.card.astral_beam", cost: 2, element: "astral", power: 4, range: 4, aoe: 0, kind: "attack", color: "#f5d07a" },
    { id: "star_prism", nameKey: "sr.card.star_prism", cost: 1, element: "astral", power: 2, range: 4, aoe: 0, kind: "attack", ultBoost: 25, color: "#ffe394" },
    { id: "bastion_guard", nameKey: "sr.card.bastion_guard", cost: 1, element: "defense", power: 4, range: 0, aoe: 0, kind: "shield", color: "#9aa8c7" },
    { id: "cryo_mend", nameKey: "sr.card.cryo_mend", cost: 1, element: "support", power: 3, range: 0, aoe: 0, kind: "heal", color: "#7ef5c6" },
    { id: "tectonic_step", nameKey: "sr.card.tectonic_step", cost: 0, element: "tactical", power: 2, range: 2, aoe: 0, kind: "blink", ultBoost: 15, color: "#ffaa4c" },
    { id: "convergence_rite", nameKey: "sr.card.convergence_rite", cost: 2, element: "astral", power: 5, range: 4, aoe: 1, kind: "attack", drawOne: true, color: "#ffd970" }
  ];

  var RELICS = [
    { id: "ember_core", nameKey: "sr.relic.ember_core.name", descKey: "sr.relic.ember_core.desc", color: "#ff8547" },
    { id: "glacier_lens", nameKey: "sr.relic.glacier_lens.name", descKey: "sr.relic.glacier_lens.desc", color: "#66dcff" },
    { id: "thorn_sigil", nameKey: "sr.relic.thorn_sigil.name", descKey: "sr.relic.thorn_sigil.desc", color: "#6ee67c" },
    { id: "bastion_echo", nameKey: "sr.relic.bastion_echo.name", descKey: "sr.relic.bastion_echo.desc", color: "#b7c4e0" },
    { id: "storm_coil", nameKey: "sr.relic.storm_coil.name", descKey: "sr.relic.storm_coil.desc", color: "#5ce6ff" },
    { id: "astral_lens", nameKey: "sr.relic.astral_lens.name", descKey: "sr.relic.astral_lens.desc", color: "#f5d07a" },
    { id: "highground_crest", nameKey: "sr.relic.highground_crest.name", descKey: "sr.relic.highground_crest.desc", color: "#ffd970" },
    { id: "chrono_astrolabe", nameKey: "sr.relic.chrono_astrolabe.name", descKey: "sr.relic.chrono_astrolabe.desc", color: "#c58cff" }
  ];

  // 6-Stage Branching Constellation (stage 1 -> 2a/2b -> 3 -> 4a/4b -> 5 -> 6 Star Colossus Boss)
  var CAMPAIGN_NODES = [
    {
      id: "stage_1",
      stageNum: 1,
      branch: "center",
      nameKey: "sr.stage.s1.name",
      next: ["stage_2a", "stage_2b"],
      isBoss: false,
      grid: [
        ".E..E.",
        "..V...",
        ".^..^.",
        "......",
        ".^..^.",
        "......"
      ]
    },
    {
      id: "stage_2a",
      stageNum: 2,
      branch: "upper",
      nameKey: "sr.stage.s2a.name",
      next: ["stage_3"],
      isBoss: false,
      grid: [
        ".H..E.",
        ".VV...",
        "..^E^.",
        "..W...",
        ".^..^.",
        "......"
      ]
    },
    {
      id: "stage_2b",
      stageNum: 2,
      branch: "lower",
      nameKey: "sr.stage.s2b.name",
      next: ["stage_3"],
      isBoss: false,
      grid: [
        "C.H..C",
        ".M.M..",
        "..E^E.",
        "......",
        ".^..^.",
        "......"
      ]
    },
    {
      id: "stage_3",
      stageNum: 3,
      branch: "center",
      nameKey: "sr.stage.s3.name",
      next: ["stage_4a", "stage_4b"],
      isBoss: false,
      grid: [
        ".E.H.E",
        ".V..M.",
        ".^W.^.",
        "......",
        ".^..^.",
        "......"
      ]
    },
    {
      id: "stage_4a",
      stageNum: 4,
      branch: "upper",
      nameKey: "sr.stage.s4a.name",
      next: ["stage_5"],
      isBoss: false,
      grid: [
        ".H..H.",
        ".M.EM.",
        ".^..^.",
        "..M...",
        ".^..^.",
        "......"
      ]
    },
    {
      id: "stage_4b",
      stageNum: 4,
      branch: "lower",
      nameKey: "sr.stage.s4b.name",
      next: ["stage_5"],
      isBoss: false,
      grid: [
        "C.H.HC",
        ".W..W.",
        ".^E.^.",
        "..V...",
        ".^..^.",
        "......"
      ]
    },
    {
      id: "stage_5",
      stageNum: 5,
      branch: "center",
      nameKey: "sr.stage.s5.name",
      next: ["stage_6"],
      isBoss: false,
      grid: [
        "C.B.HC",
        ".V.M..",
        ".^E.^.",
        "..W...",
        ".^..^.",
        "......"
      ]
    },
    {
      id: "stage_6",
      stageNum: 6,
      branch: "boss",
      nameKey: "sr.stage.s6.name",
      next: [],
      isBoss: true,
      grid: [
        "C.X..C",
        ".V.M..",
        ".E..E.",
        ".^W.^.",
        ".^..^.",
        "......"
      ]
    }
  ];

  // -------------------------------------------------------------------------
  // Tab 2: 8 Deterministic Elemental Alchemy Trials (Par Moves, 24 Stars Max)
  // -------------------------------------------------------------------------

  var RUNES = ["flame", "frost", "vine", "rift", "storm", "wall"];

  var RUNE_META = {
    flame: { id: "flame", symbol: "F", color: "#ff8547", nameKey: "sr.rune.flame" },
    frost: { id: "frost", symbol: "I", color: "#66dcff", nameKey: "sr.rune.frost" },
    vine: { id: "vine", symbol: "V", color: "#6ee67c", nameKey: "sr.rune.vine" },
    rift: { id: "rift", symbol: "R", color: "#c58cff", nameKey: "sr.rune.rift" },
    storm: { id: "storm", symbol: "S", color: "#5ce6ff", nameKey: "sr.rune.storm" },
    wall: { id: "wall", symbol: "W", color: "#9aa8c7", nameKey: "sr.rune.wall" }
  };

  var TRIALS = [
    {
      id: "t1",
      nameKey: "sr.trial.t1.name",
      descKey: "sr.trial.t1.desc",
      featuredReaction: "wildfire",
      par: 2,
      maxMoves: 4,
      budget: { flame: 3, frost: 0, vine: 1, rift: 0, storm: 0, wall: 0 },
      grid: [
        "..E...",
        "..VV..",
        ".EE...",
        "......",
        "......",
        "......"
      ],
      solutionMoves: [
        { r: 1, c: 1, rune: "flame" },
        { r: 1, c: 4, rune: "flame" }
      ]
    },
    {
      id: "t2",
      nameKey: "sr.trial.t2.name",
      descKey: "sr.trial.t2.desc",
      featuredReaction: "steam_meltdown",
      par: 2,
      maxMoves: 4,
      budget: { flame: 2, frost: 2, vine: 0, rift: 0, storm: 0, wall: 0 },
      grid: [
        "......",
        "...E..",
        "..H^..",
        "......",
        "......",
        "......"
      ],
      solutionMoves: [
        { r: 2, c: 3, rune: "frost" },
        { r: 1, c: 2, rune: "flame" }
      ]
    },
    {
      id: "t3",
      nameKey: "sr.trial.t3.name",
      descKey: "sr.trial.t3.desc",
      featuredReaction: "permafrost_shatter",
      par: 3,
      maxMoves: 5,
      budget: { flame: 1, frost: 4, vine: 0, rift: 0, storm: 0, wall: 0 },
      grid: [
        ".W..W.",
        "......",
        "..B...",
        "..E...",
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
      id: "t4",
      nameKey: "sr.trial.t4.name",
      descKey: "sr.trial.t4.desc",
      featuredReaction: "briar_bind",
      par: 2,
      maxMoves: 4,
      budget: { flame: 2, frost: 0, vine: 0, rift: 2, storm: 0, wall: 0 },
      grid: [
        "......",
        "..E...",
        ".EV...",
        "..E...",
        "......",
        "......"
      ],
      solutionMoves: [
        { r: 2, c: 3, rune: "rift" },
        { r: 1, c: 1, rune: "flame" }
      ]
    },
    {
      id: "t5",
      nameKey: "sr.trial.t5.name",
      descKey: "sr.trial.t5.desc",
      featuredReaction: "electrified_mist",
      par: 2,
      maxMoves: 4,
      budget: { flame: 0, frost: 1, vine: 0, rift: 0, storm: 3, wall: 0 },
      grid: [
        "..E...",
        "..EM..",
        "..ME..",
        "......",
        "......",
        "......"
      ],
      solutionMoves: [
        { r: 2, c: 1, rune: "storm" },
        { r: 1, c: 4, rune: "storm" }
      ]
    },
    {
      id: "t6",
      nameKey: "sr.trial.t6.name",
      descKey: "sr.trial.t6.desc",
      featuredReaction: "rift_cliff_drop",
      par: 2,
      maxMoves: 4,
      budget: { flame: 0, frost: 0, vine: 0, rift: 2, storm: 0, wall: 2 },
      grid: [
        "..C...",
        "..H...",
        "...H..",
        "......",
        "......",
        "......"
      ],
      solutionMoves: [
        { r: 2, c: 4, rune: "wall" },
        { r: 2, c: 2, rune: "rift" }
      ]
    },
    {
      id: "t7",
      nameKey: "sr.trial.t7.name",
      descKey: "sr.trial.t7.desc",
      featuredReaction: "electrified_mist",
      par: 3,
      maxMoves: 5,
      budget: { flame: 1, frost: 2, vine: 0, rift: 0, storm: 2, wall: 0 },
      grid: [
        "......",
        "...E..",
        "..BV..",
        "...E..",
        "......",
        "......"
      ],
      solutionMoves: [
        { r: 2, c: 1, rune: "frost" },
        { r: 1, c: 2, rune: "storm" },
        { r: 2, c: 4, rune: "flame" }
      ]
    },
    {
      id: "t8",
      nameKey: "sr.trial.t8.name",
      descKey: "sr.trial.t8.desc",
      featuredReaction: "rift_cliff_drop",
      par: 4,
      maxMoves: 6,
      budget: { flame: 1, frost: 0, vine: 0, rift: 2, storm: 1, wall: 0 },
      grid: [
        "....C.",
        "..HWHW",
        ".HV.EW",
        ".WBM..",
        "..W...",
        "......"
      ],
      solutionMoves: [
        { r: 2, c: 3, rune: "rift" },
        { r: 3, c: 4, rune: "storm" },
        { r: 1, c: 1, rune: "flame" },
        { r: 2, c: 4, rune: "rift" }
      ]
    }
  ];

  var DIRS = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1]
  ];

  // -------------------------------------------------------------------------
  // Helpers & Deterministic PRNG
  // -------------------------------------------------------------------------

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function isInBounds(r, c) {
    return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
  }

  function manhattan(r1, c1, r2, c2) {
    return Math.abs(r1 - r2) + Math.abs(c1 - c2);
  }

  function createRng(seed) {
    var s = typeof seed === "number" && isFinite(seed) ? (seed | 0) : 133791;
    if (s === 0) s = 2463534242 | 0;
    return {
      nextUint32: function() {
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

  function cloneBudget(b) {
    var out = {};
    var i;
    for (i = 0; i < RUNES.length; i++) {
      var r = RUNES[i];
      out[r] = b && typeof b[r] === "number" ? b[r] : 0;
    }
    return out;
  }

  function getHeroDef(id) {
    var i;
    for (i = 0; i < HEROES.length; i++) {
      if (HEROES[i].id === id) return HEROES[i];
    }
    return null;
  }

  function getCardDef(id) {
    var i;
    for (i = 0; i < TACTICAL_CARDS.length; i++) {
      if (TACTICAL_CARDS[i].id === id) return TACTICAL_CARDS[i];
    }
    return null;
  }

  function getRelicById(id) {
    var i;
    for (i = 0; i < RELICS.length; i++) {
      if (RELICS[i].id === id) return RELICS[i];
    }
    return null;
  }

  function getCampaignNodeById(id) {
    var i;
    for (i = 0; i < CAMPAIGN_NODES.length; i++) {
      if (CAMPAIGN_NODES[i].id === id) return CAMPAIGN_NODES[i];
    }
    return null;
  }

  function getTrialByIndex(index) {
    if (index < 0 || index >= TRIALS.length) return null;
    return TRIALS[index];
  }

  // -------------------------------------------------------------------------
  // Live Mindustry Combat Elemental Chain Evaluator (6 Elements, 6 Reactions)
  // -------------------------------------------------------------------------

  function createUnitMarkState() {
    return {
      burn: 0,
      frost: 0,
      vine: 0,
      storm: 0,
      astral: 0,
      lastHitMs: 0,
      lastReactionMs: 0,
      cooldowns: {}
    };
  }

  function evaluateTurretReaction(state, event) {
    var result = {
      reactions: [],
      totalBonusDamage: 0,
      consumeFrost: false,
      applyPermafrost: false,
      applyBlind: false,
      spreadVine: false,
      spreadStorm: false,
      applyAstral: false
    };

    if (!state || !event || typeof event !== "object") {
      return result;
    }

    var element = event.element;
    var nowMs = typeof event.nowMs === "number" && isFinite(event.nowMs) ? event.nowMs : 0;
    var cooldownMs = typeof event.cooldownMs === "number" && isFinite(event.cooldownMs) ? event.cooldownMs : 350;
    var nearWall = Boolean(event.nearWall);
    var nearBastion = Boolean(event.nearBastion);
    var nearTectonic = Boolean(event.nearTectonic);
    var nearCryoMender = Boolean(event.nearCryoMender);
    var nearVine = Boolean(event.nearVine);

    if (!state.cooldowns) {
      state.cooldowns = {};
    }

    function canFire(reactionId) {
      if (cooldownMs <= 0) return true;
      var prev = hasOwn(state.cooldowns, reactionId) ? state.cooldowns[reactionId] : -999999;
      return (nowMs - prev) >= cooldownMs;
    }

    function fire(reactionId, baseDamage, radius) {
      var dmg = baseDamage;
      if (state.astral > 0) {
        dmg = Math.round(dmg * 1.25);
      }
      state.cooldowns[reactionId] = nowMs;
      state.lastReactionMs = nowMs;
      result.reactions.push({
        id: reactionId,
        bonusDamage: dmg,
        radius: radius
      });
      result.totalBonusDamage += dmg;
    }

    state.lastHitMs = nowMs;

    if (element === "flame") {
      if (state.vine > 0 && canFire("wildfire")) {
        state.vine = 0;
        fire("wildfire", 36, 52);
      }
      if (state.frost > 0 && canFire("steam_meltdown")) {
        state.frost = Math.max(0, state.frost - 1);
        result.applyBlind = true;
        fire("steam_meltdown", 28, 44);
      }
      state.burn = 1;
    } else if (element === "frost") {
      if (state.burn > 0 && canFire("steam_meltdown")) {
        state.burn = 0;
        result.applyBlind = true;
        fire("steam_meltdown", 28, 44);
      }
      if (state.storm > 0 && canFire("electrified_mist")) {
        state.storm = 0;
        result.spreadStorm = true;
        fire("electrified_mist", 44, 64);
      }
      state.frost = (state.frost || 0) + 1;
      var threshold = nearCryoMender ? 2 : 3;
      if (state.frost >= threshold && canFire("permafrost_shatter")) {
        state.frost = 0;
        result.consumeFrost = true;
        result.applyPermafrost = true;
        fire("permafrost_shatter", nearCryoMender ? 74 : 64, 42);
      }
    } else if (element === "vine") {
      if (state.burn > 0 && canFire("wildfire")) {
        state.burn = 0;
        fire("wildfire", 36, 52);
      } else {
        state.vine = 1;
      }
    } else if (element === "rift") {
      if ((nearWall || nearBastion || nearTectonic) && canFire("rift_cliff_drop")) {
        var slamDmg = nearTectonic ? 78 : (nearBastion ? 68 : 48);
        fire("rift_cliff_drop", slamDmg, 32);
      }
      if ((state.vine > 0 || nearVine) && canFire("briar_bind")) {
        result.spreadVine = true;
        fire("briar_bind", 24, 60);
      }
    } else if (element === "storm") {
      if ((state.frost > 0 || state.vine > 0) && canFire("electrified_mist")) {
        if (state.frost > 0) state.frost = Math.max(0, state.frost - 1);
        result.spreadStorm = true;
        fire("electrified_mist", 44, 64);
      } else {
        state.storm = 1;
      }
    } else if (element === "astral") {
      state.astral = 1;
      result.applyAstral = true;
      // Multi-element catalyst: catalyzes existing elemental marks
      if (state.frost >= 2 && canFire("permafrost_shatter")) {
        state.frost = 0;
        result.consumeFrost = true;
        result.applyPermafrost = true;
        fire("permafrost_shatter", 64, 42);
      } else if (state.burn > 0 && canFire("wildfire")) {
        state.burn = 0;
        fire("wildfire", 32, 48);
      } else if (state.storm > 0 && canFire("electrified_mist")) {
        state.storm = 0;
        result.spreadStorm = true;
        fire("electrified_mist", 40, 60);
      }
    }

    return result;
  }

  // -------------------------------------------------------------------------
  // Shared 6x6 Grid Parser (Terrain, Elevation, Units)
  // -------------------------------------------------------------------------

  function enemyStatsForChar(ch, stageScale) {
    var scale = typeof stageScale === "number" ? stageScale : 0;
    if (ch === "E") return { kind: "E", hp: 4 + scale, atk: 2 + Math.floor(scale / 2), boss: false };
    if (ch === "H") return { kind: "H", hp: 6 + scale * 2, atk: 3 + Math.floor(scale / 2), boss: false };
    if (ch === "B") return { kind: "B", hp: 9 + scale * 2, atk: 4 + Math.floor(scale / 2), boss: false };
    if (ch === "X") return { kind: "X", hp: 36, atk: 5, boss: true };
    return null;
  }

  function parseTacticalGrid(lines, stageScale) {
    var tiles = [];
    var enemies = [];
    var r, c, line, ch, st;
    var nextId = 1;
    for (r = 0; r < BOARD_SIZE; r++) {
      var row = [];
      line = lines[r] || "......";
      for (c = 0; c < BOARD_SIZE; c++) {
        ch = c < line.length ? line.charAt(c) : ".";
        st = enemyStatsForChar(ch, stageScale);
        if (st) {
          row.push({ terrain: "plain", elev: 1, rune: null });
          enemies.push({
            id: nextId,
            kind: st.kind,
            boss: st.boss,
            r: r,
            c: c,
            hp: st.hp,
            maxHp: st.hp,
            atk: st.atk,
            shield: st.boss ? 6 : 0,
            burn: false,
            frost: 0,
            vine: false,
            storm: false,
            astral: false,
            blind: false,
            intent: st.boss ? "astral_sweep" : "advance"
          });
          nextId += 1;
        } else if (ch === "^") {
          row.push({ terrain: "plain", elev: 2, rune: null });
        } else if (ch === "W") {
          row.push({ terrain: "wall", elev: 1, rune: null });
        } else if (ch === "V") {
          row.push({ terrain: "vine", elev: 1, rune: null });
        } else if (ch === "M") {
          row.push({ terrain: "mist", elev: 1, rune: null });
        } else if (ch === "C") {
          row.push({ terrain: "cliff", elev: 0, rune: null });
        } else {
          row.push({ terrain: "plain", elev: 1, rune: null });
        }
      }
      tiles.push(row);
    }
    return { tiles: tiles, enemies: enemies, nextEnemyId: nextId };
  }

  function findEnemyAt(board, r, c) {
    var i;
    if (!board || !board.enemies) return null;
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
    if (!board || !board.enemies) return 0;
    for (i = 0; i < board.enemies.length; i++) {
      if (board.enemies[i].hp > 0) n += 1;
    }
    return n;
  }

  function applyEnemyDamage(enemy, amount) {
    if (!enemy || enemy.hp <= 0 || amount <= 0) return 0;
    var rem = amount;
    if (enemy.shield && enemy.shield > 0) {
      var absorbed = Math.min(enemy.shield, rem);
      enemy.shield -= absorbed;
      rem -= absorbed;
    }
    var applied = Math.min(enemy.hp, rem);
    enemy.hp -= applied;
    return applied + (amount - rem);
  }

  function cloneBoardSnapshot(board) {
    var tilesCopy = [];
    var r, c, i;
    for (r = 0; r < BOARD_SIZE; r++) {
      var row = [];
      for (c = 0; c < BOARD_SIZE; c++) {
        var t = board.tiles[r][c];
        row.push({ terrain: t.terrain, elev: t.elev, rune: t.rune });
      }
      tilesCopy.push(row);
    }
    var enemiesCopy = [];
    for (i = 0; i < board.enemies.length; i++) {
      var e = board.enemies[i];
      enemiesCopy.push({
        id: e.id,
        kind: e.kind,
        boss: e.boss,
        r: e.r,
        c: e.c,
        hp: e.hp,
        maxHp: e.maxHp,
        atk: e.atk,
        shield: e.shield,
        burn: e.burn,
        frost: e.frost,
        vine: e.vine,
        storm: e.storm,
        astral: e.astral,
        blind: e.blind,
        intent: e.intent
      });
    }
    var lastRxCopy = [];
    for (i = 0; i < board.lastReactions.length; i++) {
      lastRxCopy.push({
        id: board.lastReactions[i].id,
        r: board.lastReactions[i].r,
        c: board.lastReactions[i].c
      });
    }
    return {
      moves: board.moves,
      score: board.score,
      reactionsCount: board.reactionsCount,
      phase: board.phase,
      stars: board.stars,
      tiles: tilesCopy,
      enemies: enemiesCopy,
      budget: cloneBudget(board.budget),
      lastReactions: lastRxCopy,
      lastMessage: board.lastMessage
    };
  }

  // -------------------------------------------------------------------------
  // Tab 2 Engine: 8 Elemental Alchemy Trials (Par, 3-Star, Undo/Reset)
  // -------------------------------------------------------------------------

  function createTrialGame(trialIndex) {
    var idx = trialIndex >= 0 && trialIndex < TRIALS.length ? trialIndex : 0;
    var p = TRIALS[idx];
    var parsed = parseTacticalGrid(p.grid, 0);
    return {
      mode: "trial",
      trialIndex: idx,
      trialId: p.id,
      nameKey: p.nameKey,
      descKey: p.descKey,
      featuredReaction: p.featuredReaction,
      par: p.par,
      maxMoves: p.maxMoves,
      moves: 0,
      score: 0,
      stars: 0,
      reactionsCount: 0,
      phase: "playing",
      tiles: parsed.tiles,
      enemies: parsed.enemies,
      nextEnemyId: parsed.nextEnemyId,
      budget: cloneBudget(p.budget),
      lastReactions: [],
      lastMessage: "ready",
      history: []
    };
  }

  function totalRemainingRunes(budget) {
    var sum = 0;
    var i;
    for (i = 0; i < RUNES.length; i++) {
      sum += budget[RUNES[i]] || 0;
    }
    return sum;
  }

  function canPlaceTrialRune(board, r, c) {
    if (!isInBounds(r, c)) return false;
    var tile = board.tiles[r][c];
    if (tile.terrain !== "plain") return false;
    if (tile.rune) return false;
    if (findEnemyAt(board, r, c)) return false;
    return true;
  }

  function hasAnyPlaceableTrialTile(board) {
    var r, c;
    for (r = 0; r < BOARD_SIZE; r++) {
      for (c = 0; c < BOARD_SIZE; c++) {
        if (canPlaceTrialRune(board, r, c)) return true;
      }
    }
    return false;
  }

  function computeTrialStars(moves, par, maxMoves) {
    if (moves <= par) return 3;
    if (moves === par + 1 && moves <= maxMoves) return 2;
    if (moves <= maxMoves) return 1;
    return 0;
  }

  function computeTotalTrialStars(bestStarsById) {
    var sum = 0;
    var i;
    if (!bestStarsById) return 0;
    for (i = 0; i < TRIALS.length; i++) {
      var id = TRIALS[i].id;
      if (hasOwn(bestStarsById, id) && typeof bestStarsById[id] === "number") {
        sum += bestStarsById[id];
      }
    }
    return sum;
  }

  function placeTrialRune(board, r, c, rune) {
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
    if (!canPlaceTrialRune(board, r, c)) {
      return { ok: false, reason: "occupied", reactions: [] };
    }

    // Save undo snapshot before mutating
    board.history.push(cloneBoardSnapshot(board));

    var triggered = [];
    var srcTile = board.tiles[r][c];
    var highGroundBonus = srcTile.elev >= 2 ? 1 : 0;

    function recordReaction(id, cr, cc) {
      triggered.push({ id: id, r: cr, c: cc });
      board.reactionsCount += 1;
      board.score += 35;
    }

    function triggerWildfireAoE(cr, cc) {
      var j;
      for (j = 0; j < board.enemies.length; j++) {
        var ae = board.enemies[j];
        if (ae.hp <= 0) continue;
        if (manhattan(ae.r, ae.c, cr, cc) <= 2) {
          applyEnemyDamage(ae, 3);
        }
      }
      recordReaction("wildfire", cr, cc);
    }

    function triggerBriarBindAoE(cr, cc) {
      var j;
      for (j = 0; j < board.enemies.length; j++) {
        var se = board.enemies[j];
        if (se.hp <= 0) continue;
        if (Math.max(Math.abs(se.r - cr), Math.abs(se.c - cc)) <= 1) {
          applyEnemyDamage(se, 2);
          se.vine = true;
        }
      }
      recordReaction("briar_bind", cr, cc);
    }

    function triggerElectrifiedMistAoE(cr, cc) {
      var j;
      for (j = 0; j < board.enemies.length; j++) {
        var me = board.enemies[j];
        if (me.hp <= 0) continue;
        if (manhattan(me.r, me.c, cr, cc) <= 2) {
          applyEnemyDamage(me, 3);
          me.storm = true;
        }
      }
      recordReaction("electrified_mist", cr, cc);
    }

    function triggerPermafrostShatterAoE(cr, cc, mainTarget) {
      applyEnemyDamage(mainTarget, 6);
      var j;
      for (j = 0; j < board.enemies.length; j++) {
        var pe = board.enemies[j];
        if (pe.hp <= 0 || pe === mainTarget) continue;
        if (manhattan(pe.r, pe.c, cr, cc) <= 1) {
          applyEnemyDamage(pe, 4);
        }
      }
      recordReaction("permafrost_shatter", cr, cc);
    }

    board.moves += 1;
    board.budget[rune] -= 1;

    var i, nr, nc, target, nTile;

    if (rune === "flame") {
      srcTile.rune = "flame";
      for (i = 0; i < DIRS.length; i++) {
        nr = r + DIRS[i][0];
        nc = c + DIRS[i][1];
        if (!isInBounds(nr, nc)) continue;
        nTile = board.tiles[nr][nc];
        target = findEnemyAt(board, nr, nc);
        if (target) {
          applyEnemyDamage(target, 2 + highGroundBonus);
          if (target.frost > 0) {
            target.frost = Math.max(0, target.frost - 1);
            target.blind = true;
            applyEnemyDamage(target, 3);
            recordReaction("steam_meltdown", nr, nc);
          }
          if (target.vine) {
            target.vine = false;
            triggerWildfireAoE(nr, nc);
          }
          target.burn = true;
        }
        if (nTile.terrain === "vine") {
          nTile.terrain = "plain";
          triggerWildfireAoE(nr, nc);
        }
      }
    } else if (rune === "frost") {
      srcTile.rune = "frost";
      var frostTargets = [];
      for (i = 0; i < DIRS.length; i++) {
        nr = r + DIRS[i][0];
        nc = c + DIRS[i][1];
        if (!isInBounds(nr, nc)) continue;
        target = findEnemyAt(board, nr, nc);
        if (target) {
          frostTargets.push({
            enemy: target,
            nr: nr,
            nc: nc,
            hadBurn: Boolean(target.burn),
            hadStorm: Boolean(target.storm)
          });
        }
      }
      for (i = 0; i < frostTargets.length; i++) {
        var ft = frostTargets[i];
        target = ft.enemy;
        if (target.hp <= 0) continue;
        applyEnemyDamage(target, 1 + highGroundBonus);
        if (ft.hadBurn) {
          target.burn = false;
          target.blind = true;
          applyEnemyDamage(target, 3);
          recordReaction("steam_meltdown", ft.nr, ft.nc);
        }
        if (ft.hadStorm) {
          target.storm = false;
          triggerElectrifiedMistAoE(ft.nr, ft.nc);
        }
        target.frost += 1;
        if (target.frost >= 3) {
          target.frost = 0;
          triggerPermafrostShatterAoE(ft.nr, ft.nc, target);
        }
      }
    } else if (rune === "vine") {
      srcTile.terrain = "vine";
      for (i = 0; i < DIRS.length; i++) {
        nr = r + DIRS[i][0];
        nc = c + DIRS[i][1];
        if (!isInBounds(nr, nc)) continue;
        target = findEnemyAt(board, nr, nc);
        if (target) {
          applyEnemyDamage(target, 1 + highGroundBonus);
          if (target.burn) {
            target.burn = false;
            triggerWildfireAoE(nr, nc);
          } else {
            target.vine = true;
          }
        }
      }
    } else if (rune === "storm") {
      srcTile.rune = "storm";
      for (i = 0; i < DIRS.length; i++) {
        nr = r + DIRS[i][0];
        nc = c + DIRS[i][1];
        if (!isInBounds(nr, nc)) continue;
        nTile = board.tiles[nr][nc];
        if (nTile.terrain === "mist") {
          triggerElectrifiedMistAoE(nr, nc);
        }
        target = findEnemyAt(board, nr, nc);
        if (target) {
          applyEnemyDamage(target, 2 + highGroundBonus);
          if (target.frost > 0 || target.vine) {
            if (target.frost > 0) target.frost = Math.max(0, target.frost - 1);
            triggerElectrifiedMistAoE(nr, nc);
          } else {
            target.storm = true;
          }
        }
      }
    } else if (rune === "rift") {
      srcTile.rune = "rift";
      var pushList = [];
      for (i = 0; i < DIRS.length; i++) {
        nr = r + DIRS[i][0];
        nc = c + DIRS[i][1];
        if (!isInBounds(nr, nc)) continue;
        if (board.tiles[nr][nc].terrain === "vine") {
          triggerBriarBindAoE(nr, nc);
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
        applyEnemyDamage(pe, 2 + highGroundBonus);
        if (pe.hp <= 0) continue;
        var pr = pe.r + pItem.dr;
        var pc = pe.c + pItem.dc;
        if (!isInBounds(pr, pc) || board.tiles[pr][pc].terrain === "wall") {
          applyEnemyDamage(pe, 4);
          recordReaction("rift_cliff_drop", pe.r, pe.c);
        } else if (board.tiles[pr][pc].terrain === "cliff") {
          applyEnemyDamage(pe, 6);
          recordReaction("rift_cliff_drop", pr, pc);
        } else {
          var blocker = findEnemyAt(board, pr, pc);
          if (blocker) {
            applyEnemyDamage(pe, 2);
            applyEnemyDamage(blocker, 2);
          } else {
            pe.r = pr;
            pe.c = pc;
            if (board.tiles[pr][pc].terrain === "vine") {
              triggerBriarBindAoE(pr, pc);
            }
          }
        }
      }
    } else if (rune === "wall") {
      srcTile.terrain = "wall";
    }

    board.lastReactions = triggered;
    board.lastMessage = triggered.length > 0 ? triggered[0].id : rune;

    var remaining = countLivingEnemies(board);
    if (remaining === 0) {
      board.phase = "won";
      board.stars = computeTrialStars(board.moves, board.par, board.maxMoves);
      board.score += 150 + board.stars * 50;
    } else if (
      board.moves >= board.maxMoves ||
      totalRemainingRunes(board.budget) <= 0 ||
      !hasAnyPlaceableTrialTile(board)
    ) {
      board.phase = "lost";
      board.stars = 0;
    }

    return {
      ok: true,
      reactions: triggered,
      phase: board.phase,
      stars: board.stars,
      enemiesRemaining: remaining
    };
  }

  function undoTrialMove(board) {
    if (!board || !board.history || board.history.length === 0) {
      return { ok: false, reason: "empty_history" };
    }
    var snap = board.history.pop();
    board.moves = snap.moves;
    board.score = snap.score;
    board.reactionsCount = snap.reactionsCount;
    board.phase = snap.phase;
    board.stars = snap.stars;
    board.tiles = snap.tiles;
    board.enemies = snap.enemies;
    board.budget = snap.budget;
    board.lastReactions = snap.lastReactions;
    board.lastMessage = snap.lastMessage;
    return { ok: true, moves: board.moves };
  }

  function resetTrial(board) {
    if (!board) return createTrialGame(0);
    return createTrialGame(board.trialIndex);
  }

  // -------------------------------------------------------------------------
  // Tab 1 Engine: 5-Hero Tactical Campaign + 6-Stage Branching Constellation
  // -------------------------------------------------------------------------

  function campaignHasRelic(camp, relicId) {
    var i;
    if (!camp || !camp.relics) return false;
    for (i = 0; i < camp.relics.length; i++) {
      if (camp.relics[i] === relicId) return true;
    }
    return false;
  }

  function buildSquadUnits(squadIds) {
    var ids = [];
    var i;
    if (squadIds && squadIds.length === 3) {
      for (i = 0; i < 3; i++) {
        if (getHeroDef(squadIds[i]) && ids.indexOf(squadIds[i]) === -1) {
          ids.push(squadIds[i]);
        }
      }
    }
    if (ids.length < 3) {
      var defaults = ["hakuto", "sekien", "aoiro", "shadow", "kaijin"];
      for (i = 0; i < defaults.length && ids.length < 3; i++) {
        if (ids.indexOf(defaults[i]) === -1) ids.push(defaults[i]);
      }
    }
    var startCols = [1, 3, 4];
    var units = [];
    for (i = 0; i < 3; i++) {
      var def = getHeroDef(ids[i]);
      units.push({
        id: def.id,
        nameKey: def.nameKey,
        titleKey: def.titleKey,
        ultNameKey: def.ultNameKey,
        element: def.element,
        color: def.color,
        badge: def.badge,
        hp: def.maxHp,
        maxHp: def.maxHp,
        atk: def.atk,
        moveRange: def.moveRange,
        atkRange: def.atkRange,
        shield: 0,
        ult: 25,
        r: 5,
        c: startCols[i]
      });
    }
    return units;
  }

  function shuffleDeck(cardIds, rng) {
    var arr = cardIds.slice(0);
    var i;
    for (i = arr.length - 1; i > 0; i--) {
      var j = rng.nextInt(i + 1);
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function buildFullDeckIds() {
    var out = [];
    var i;
    for (i = 0; i < TACTICAL_CARDS.length; i++) {
      out.push(TACTICAL_CARDS[i].id);
    }
    return out;
  }

  function drawCampaignCards(camp, count) {
    var rng = createRng(camp.rngState);
    var drawn = 0;
    while (drawn < count && camp.hand.length < 6) {
      if (camp.drawPile.length === 0) {
        if (camp.discardPile.length === 0) break;
        camp.drawPile = shuffleDeck(camp.discardPile, rng);
        camp.discardPile = [];
      }
      if (camp.drawPile.length === 0) break;
      camp.hand.push(camp.drawPile.pop());
      drawn += 1;
    }
    camp.rngState = rng.getState();
    return drawn;
  }

  function findHeroAt(camp, r, c) {
    var i;
    if (!camp || !camp.squad) return null;
    for (i = 0; i < camp.squad.length; i++) {
      var h = camp.squad[i];
      if (h.hp > 0 && h.r === r && h.c === c) return h;
    }
    return null;
  }

  function countLivingHeroes(camp) {
    var n = 0;
    var i;
    for (i = 0; i < camp.squad.length; i++) {
      if (camp.squad[i].hp > 0) n += 1;
    }
    return n;
  }

  function ensureLivingActiveHero(camp) {
    if (camp.squad[camp.activeHeroIndex] && camp.squad[camp.activeHeroIndex].hp > 0) {
      return camp.squad[camp.activeHeroIndex];
    }
    var i;
    for (i = 0; i < camp.squad.length; i++) {
      if (camp.squad[i].hp > 0) {
        camp.activeHeroIndex = i;
        return camp.squad[i];
      }
    }
    return null;
  }

  function pushCampaignLog(camp, text) {
    camp.log.unshift(String(text));
    if (camp.log.length > 6) {
      camp.log.length = 6;
    }
  }

  function pickThreeCampaignRelics(camp) {
    var rng = createRng(camp.rngState ^ (camp.clearedNodes.length * 7919 + 31));
    var unowned = [];
    var owned = [];
    var i;
    for (i = 0; i < RELICS.length; i++) {
      if (campaignHasRelic(camp, RELICS[i].id)) {
        owned.push(RELICS[i].id);
      } else {
        unowned.push(RELICS[i].id);
      }
    }
    var picked = [];
    while (picked.length < 3 && unowned.length > 0) {
      picked.push(unowned.splice(rng.nextInt(unowned.length), 1)[0]);
    }
    while (picked.length < 3 && owned.length > 0) {
      picked.push(owned.splice(rng.nextInt(owned.length), 1)[0]);
    }
    camp.rngState = rng.getState();
    return picked;
  }

  function createCampaign(seed, squadIds) {
    var initSeed = typeof seed === "number" && isFinite(seed) ? seed : 20261231;
    var rng = createRng(initSeed);
    var camp = {
      mode: "campaign",
      initialSeed: initSeed,
      rngState: rng.getState(),
      phase: "map",
      currentNodeId: null,
      unlockedNodes: ["stage_1"],
      clearedNodes: [],
      stageNum: 0,
      turn: 1,
      ap: 3,
      maxAp: 3,
      score: 0,
      reactionsCount: 0,
      squad: buildSquadUnits(squadIds),
      activeHeroIndex: 0,
      actionMode: "card",
      selectedCardIndex: 0,
      drawPile: [],
      hand: [],
      discardPile: [],
      relics: [],
      draftOptions: [],
      tiles: [],
      enemies: [],
      nextEnemyId: 1,
      lastReactions: [],
      log: []
    };
    enterCampaignNode(camp, "stage_1");
    return camp;
  }

  function setCampaignSquad(camp, squadIds) {
    if (!camp) return { ok: false, reason: "invalid_campaign" };
    if (camp.phase === "campaign_lost" || camp.phase === "campaign_won") {
      return { ok: false, reason: "campaign_ended" };
    }
    var inBattle = camp.phase === "battle" || canResumeCampaignBattle(camp);
    var nextSquad = buildSquadUnits(squadIds);
    var i;
    for (i = 0; i < nextSquad.length; i++) {
      if (camp.squad[i]) {
        if (inBattle && camp.squad[i].hp <= 0) {
          return { ok: false, reason: "hero_down" };
        }
        nextSquad[i].r = camp.squad[i].r;
        nextSquad[i].c = camp.squad[i].c;
        if (inBattle) {
          nextSquad[i].hp = Math.min(nextSquad[i].maxHp, camp.squad[i].hp);
        }
      }
    }
    camp.squad = nextSquad;
    camp.activeHeroIndex = 0;
    return { ok: true, squad: camp.squad };
  }

  function canResumeCampaignBattle(camp) {
    if (!camp || !camp.currentNodeId) return false;
    if (camp.clearedNodes.indexOf(camp.currentNodeId) !== -1) return false;
    return countLivingEnemies(camp) > 0 && countLivingHeroes(camp) > 0;
  }

  function swapCampaignHero(camp, slotIdx, heroId) {
    if (!camp || slotIdx < 0 || slotIdx >= 3) return { ok: false, reason: "invalid_slot" };
    if (camp.phase === "campaign_lost" || camp.phase === "campaign_won") {
      return { ok: false, reason: "campaign_ended" };
    }
    var def = getHeroDef(heroId);
    if (!def) return { ok: false, reason: "invalid_hero" };
    var cur = camp.squad[slotIdx];
    if (cur.id === heroId) {
      return { ok: true, slot: slotIdx, heroId: heroId, noop: true };
    }
    var inBattle = camp.phase === "battle" || canResumeCampaignBattle(camp);
    if (inBattle && cur.hp <= 0) {
      return { ok: false, reason: "hero_down" };
    }
    var i;
    for (i = 0; i < 3; i++) {
      if (i !== slotIdx && camp.squad[i].id === heroId) {
        if (inBattle && camp.squad[i].hp <= 0) {
          return { ok: false, reason: "hero_down" };
        }
        var otherDef = getHeroDef(cur.id);
        var otherOldHp = camp.squad[i].hp;
        camp.squad[i].id = otherDef.id;
        camp.squad[i].nameKey = otherDef.nameKey;
        camp.squad[i].titleKey = otherDef.titleKey;
        camp.squad[i].ultNameKey = otherDef.ultNameKey;
        camp.squad[i].element = otherDef.element;
        camp.squad[i].color = otherDef.color;
        camp.squad[i].badge = otherDef.badge;
        camp.squad[i].maxHp = otherDef.maxHp;
        camp.squad[i].hp = inBattle ? Math.min(otherDef.maxHp, otherOldHp) : otherDef.maxHp;
        camp.squad[i].atk = otherDef.atk;
        camp.squad[i].moveRange = otherDef.moveRange;
        camp.squad[i].atkRange = otherDef.atkRange;
      }
    }
    var curOldHp = cur.hp;
    cur.id = def.id;
    cur.nameKey = def.nameKey;
    cur.titleKey = def.titleKey;
    cur.ultNameKey = def.ultNameKey;
    cur.element = def.element;
    cur.color = def.color;
    cur.badge = def.badge;
    cur.maxHp = def.maxHp;
    cur.hp = inBattle ? Math.min(def.maxHp, curOldHp) : def.maxHp;
    cur.atk = def.atk;
    cur.moveRange = def.moveRange;
    cur.atkRange = def.atkRange;
    return { ok: true, slot: slotIdx, heroId: heroId };
  }

  function enterCampaignNode(camp, nodeId) {
    if (!camp) return { ok: false, reason: "invalid_campaign" };
    if (camp.phase === "relic_draft" || camp.phase === "campaign_won" || camp.phase === "campaign_lost") {
      return { ok: false, reason: "invalid_phase" };
    }
    if (camp.clearedNodes.indexOf(nodeId) !== -1) {
      return { ok: false, reason: "already_cleared" };
    }
    if (camp.unlockedNodes.indexOf(nodeId) === -1) {
      return { ok: false, reason: "node_locked" };
    }
    var node = getCampaignNodeById(nodeId);
    if (!node) return { ok: false, reason: "unknown_node" };

    var stageScale = Math.max(0, node.stageNum - 1);
    var parsed = parseTacticalGrid(node.grid, stageScale);
    camp.currentNodeId = node.id;
    camp.stageNum = node.stageNum;
    camp.tiles = parsed.tiles;
    camp.enemies = parsed.enemies;
    camp.nextEnemyId = parsed.nextEnemyId;
    camp.turn = 1;
    camp.maxAp = campaignHasRelic(camp, "chrono_astrolabe") ? 4 : 3;
    camp.ap = camp.maxAp;
    camp.phase = "battle";
    camp.actionMode = "card";
    camp.selectedCardIndex = 0;
    camp.lastReactions = [];

    // Position squad on bottom tactical row & restore small rest HP
    var startCols = [1, 3, 4];
    var i;
    for (i = 0; i < camp.squad.length; i++) {
      var h = camp.squad[i];
      h.r = 5;
      h.c = startCols[i];
      h.shield = 0;
      if (h.hp <= 0) {
        h.hp = Math.ceil(h.maxHp * 0.5);
      } else {
        h.hp = Math.min(h.maxHp, h.hp + 4);
      }
      if (campaignHasRelic(camp, "chrono_astrolabe")) {
        h.ult = Math.min(100, h.ult + 15);
      }
    }
    ensureLivingActiveHero(camp);

    var rng = createRng(camp.rngState ^ (node.stageNum * 4099));
    camp.drawPile = shuffleDeck(buildFullDeckIds(), rng);
    camp.hand = [];
    camp.discardPile = [];
    camp.rngState = rng.getState();
    drawCampaignCards(camp, 4);
    pushCampaignLog(camp, "Stage " + node.stageNum + " ready");
    return { ok: true, nodeId: node.id, stageNum: node.stageNum };
  }

  function switchCampaignHero(camp, slotIdx) {
    if (!camp || slotIdx < 0 || slotIdx >= camp.squad.length) {
      return { ok: false, reason: "invalid_slot" };
    }
    if (camp.squad[slotIdx].hp <= 0) {
      return { ok: false, reason: "hero_down" };
    }
    camp.activeHeroIndex = slotIdx;
    return { ok: true, activeHeroIndex: slotIdx, heroId: camp.squad[slotIdx].id };
  }

  function moveCampaignHero(camp, targetR, targetC) {
    if (!camp || camp.phase !== "battle") {
      return { ok: false, reason: "not_in_battle" };
    }
    var hero = ensureLivingActiveHero(camp);
    if (!hero) return { ok: false, reason: "no_living_hero" };
    if (camp.ap < 1) return { ok: false, reason: "no_ap" };
    if (!isInBounds(targetR, targetC)) return { ok: false, reason: "out_of_bounds" };
    var tile = camp.tiles[targetR][targetC];
    if (tile.terrain === "wall" || tile.terrain === "cliff") {
      return { ok: false, reason: "impassable" };
    }
    if (findEnemyAt(camp, targetR, targetC) || findHeroAt(camp, targetR, targetC)) {
      return { ok: false, reason: "occupied" };
    }
    var dist = manhattan(hero.r, hero.c, targetR, targetC);
    if (dist <= 0 || dist > hero.moveRange) {
      return { ok: false, reason: "out_of_range" };
    }
    hero.r = targetR;
    hero.c = targetC;
    camp.ap -= 1;
    var hgText = tile.elev >= 2 ? " [HIGH +25%]" : "";
    pushCampaignLog(camp, hero.badge + " -> (" + targetR + "," + targetC + ")" + hgText);
    return { ok: true, r: targetR, c: targetC, elev: tile.elev, apLeft: camp.ap };
  }

  function applyCampaignElementalHit(camp, hero, target, element, baseDamage, opts) {
    var triggered = [];
    var heroElev = camp.tiles[hero.r][hero.c].elev;
    var targetElev = camp.tiles[target.r][target.c].elev;
    var highGround = heroElev > targetElev;
    var hgMult = highGround ? (campaignHasRelic(camp, "highground_crest") ? 1.5 : 1.25) : 1.0;
    var astralMult = target.astral ? (campaignHasRelic(camp, "astral_lens") ? 1.4 : 1.25) : 1.0;
    var emberBonus = campaignHasRelic(camp, "ember_core") ? 2 : 0;
    var thornBonus = campaignHasRelic(camp, "thorn_sigil") ? 2 : 0;
    var bastionBonus = campaignHasRelic(camp, "bastion_echo") ? 3 : 0;
    var stormBonus = campaignHasRelic(camp, "storm_coil") ? 2 : 0;
    var frostThreshold = campaignHasRelic(camp, "glacier_lens") ? 2 : 3;

    var dmg = Math.max(1, Math.ceil(baseDamage * hgMult * astralMult));
    if (element === "flame") dmg += emberBonus;
    applyEnemyDamage(target, dmg);

    function fireReaction(id, bonusDmg, cr, cc) {
      var finalBonus = Math.ceil(bonusDmg * astralMult);
      triggered.push({ id: id, r: cr, c: cc, bonus: finalBonus });
      camp.reactionsCount += 1;
      camp.score += 40;
      hero.ult = Math.min(100, hero.ult + 25);
      // Boss shield stagger on elemental reactions
      if (target.boss && target.shield > 0) {
        target.shield = Math.max(0, target.shield - 3);
      }
      return finalBonus;
    }

    var tTile = camp.tiles[target.r][target.c];
    var j, ae;

    if (element === "flame") {
      if (target.vine || tTile.terrain === "vine") {
        target.vine = false;
        if (tTile.terrain === "vine") tTile.terrain = "plain";
        var wf = fireReaction("wildfire", 4 + emberBonus, target.r, target.c);
        for (j = 0; j < camp.enemies.length; j++) {
          ae = camp.enemies[j];
          if (ae.hp > 0 && manhattan(ae.r, ae.c, target.r, target.c) <= 2) {
            applyEnemyDamage(ae, wf);
          }
        }
      }
      if (target.frost > 0) {
        target.frost = Math.max(0, target.frost - 1);
        target.blind = true;
        var sm = fireReaction("steam_meltdown", 3, target.r, target.c);
        applyEnemyDamage(target, sm);
      }
      target.burn = true;
    } else if (element === "frost") {
      if (target.burn) {
        target.burn = false;
        target.blind = true;
        var sm2 = fireReaction("steam_meltdown", 3, target.r, target.c);
        applyEnemyDamage(target, sm2);
      }
      if (target.storm) {
        target.storm = false;
        var em = fireReaction("electrified_mist", 4 + stormBonus, target.r, target.c);
        for (j = 0; j < camp.enemies.length; j++) {
          ae = camp.enemies[j];
          if (ae.hp > 0 && manhattan(ae.r, ae.c, target.r, target.c) <= 2) {
            applyEnemyDamage(ae, em);
          }
        }
      }
      var addStacks = (opts && opts.stacks ? opts.stacks : 1) + (hero.id === "hakuto" && highGround ? 1 : 0);
      target.frost += addStacks;
      if (target.frost >= frostThreshold) {
        target.frost = 0;
        var ps = fireReaction("permafrost_shatter", 6, target.r, target.c);
        applyEnemyDamage(target, ps);
      }
    } else if (element === "vine") {
      if (opts && opts.plantVine && tTile.terrain === "plain") {
        tTile.terrain = "vine";
      }
      if (target.burn) {
        target.burn = false;
        var wf2 = fireReaction("wildfire", 4 + emberBonus, target.r, target.c);
        for (j = 0; j < camp.enemies.length; j++) {
          ae = camp.enemies[j];
          if (ae.hp > 0 && manhattan(ae.r, ae.c, target.r, target.c) <= 2) {
            applyEnemyDamage(ae, wf2);
          }
        }
      } else {
        target.vine = true;
      }
    } else if (element === "storm") {
      if (target.frost > 0 || target.vine || tTile.terrain === "mist") {
        if (target.frost > 0) target.frost = Math.max(0, target.frost - 1);
        var em2 = fireReaction("electrified_mist", 4 + stormBonus, target.r, target.c);
        for (j = 0; j < camp.enemies.length; j++) {
          ae = camp.enemies[j];
          if (ae.hp > 0 && manhattan(ae.r, ae.c, target.r, target.c) <= 2) {
            applyEnemyDamage(ae, em2);
            ae.storm = true;
          }
        }
      } else {
        target.storm = true;
      }
    } else if (element === "rift") {
      if (target.vine || tTile.terrain === "vine") {
        var bb = fireReaction("briar_bind", 3 + thornBonus, target.r, target.c);
        var bindRad = campaignHasRelic(camp, "thorn_sigil") ? 2 : 1;
        for (j = 0; j < camp.enemies.length; j++) {
          ae = camp.enemies[j];
          if (ae.hp > 0 && Math.max(Math.abs(ae.r - target.r), Math.abs(ae.c - target.c)) <= bindRad) {
            applyEnemyDamage(ae, bb);
            ae.vine = true;
          }
        }
      }
      if (opts && opts.push && target.hp > 0) {
        var dr = target.r < hero.r ? -1 : (target.r > hero.r ? 1 : 0);
        var dc = target.c < hero.c ? -1 : (target.c > hero.c ? 1 : 0);
        if (dr !== 0 && dc !== 0) {
          if (Math.abs(target.r - hero.r) >= Math.abs(target.c - hero.c)) dc = 0;
          else dr = 0;
        }
        var pr = target.r + dr;
        var pc = target.c + dc;
        if (!isInBounds(pr, pc) || camp.tiles[pr][pc].terrain === "wall") {
          var ws = fireReaction("rift_cliff_drop", 4 + bastionBonus, target.r, target.c);
          applyEnemyDamage(target, ws);
          if (campaignHasRelic(camp, "bastion_echo")) hero.shield += 2;
        } else if (camp.tiles[pr][pc].terrain === "cliff") {
          var cd = fireReaction("rift_cliff_drop", 6 + bastionBonus, pr, pc);
          applyEnemyDamage(target, cd);
          if (campaignHasRelic(camp, "bastion_echo")) hero.shield += 2;
        } else if (!findEnemyAt(camp, pr, pc) && !findHeroAt(camp, pr, pc)) {
          target.r = pr;
          target.c = pc;
        }
      }
    } else if (element === "astral") {
      target.astral = true;
      if (target.frost >= 2) {
        target.frost = 0;
        applyEnemyDamage(target, fireReaction("permafrost_shatter", 5, target.r, target.c));
      } else if (target.burn) {
        target.burn = false;
        applyEnemyDamage(target, fireReaction("wildfire", 4, target.r, target.c));
      } else if (target.storm) {
        target.storm = false;
        applyEnemyDamage(target, fireReaction("electrified_mist", 4, target.r, target.c));
      }
    }

    return { damage: dmg, highGround: highGround, reactions: triggered };
  }

  function checkCampaignBattleVictory(camp) {
    if (countLivingEnemies(camp) > 0) return false;
    var node = getCampaignNodeById(camp.currentNodeId);
    if (camp.clearedNodes.indexOf(camp.currentNodeId) === -1) {
      camp.clearedNodes.push(camp.currentNodeId);
    }
    camp.score += 200 + (node && node.isBoss ? 500 : camp.stageNum * 40);
    if (node && node.isBoss) {
      camp.phase = "campaign_won";
      pushCampaignLog(camp, "STAR COLOSSUS DEFEATED!");
      return true;
    }
    if (node && node.next) {
      var i;
      for (i = 0; i < node.next.length; i++) {
        if (camp.unlockedNodes.indexOf(node.next[i]) === -1) {
          camp.unlockedNodes.push(node.next[i]);
        }
      }
    }
    camp.draftOptions = pickThreeCampaignRelics(camp);
    camp.phase = "relic_draft";
    pushCampaignLog(camp, "Stage cleared! Draft 1 Relic.");
    return true;
  }

  function playCampaignCard(camp, handIndex, targetR, targetC) {
    if (!camp || camp.phase !== "battle") {
      return { ok: false, reason: "not_in_battle", reactions: [] };
    }
    var hero = ensureLivingActiveHero(camp);
    if (!hero) return { ok: false, reason: "no_living_hero", reactions: [] };
    if (handIndex < 0 || handIndex >= camp.hand.length) {
      return { ok: false, reason: "invalid_card", reactions: [] };
    }
    var card = getCardDef(camp.hand[handIndex]);
    if (!card) return { ok: false, reason: "unknown_card", reactions: [] };
    if (camp.ap < card.cost) {
      return { ok: false, reason: "no_ap", reactions: [] };
    }

    var allReactions = [];
    var highGroundTriggered = false;
    var i;

    if (card.kind === "shield") {
      hero.shield += card.power;
      hero.ult = Math.min(100, hero.ult + 15);
      pushCampaignLog(camp, hero.badge + " Shield +" + card.power);
    } else if (card.kind === "heal") {
      for (i = 0; i < camp.squad.length; i++) {
        if (camp.squad[i].hp > 0) {
          camp.squad[i].hp = Math.min(camp.squad[i].maxHp, camp.squad[i].hp + card.power);
        }
      }
      hero.ult = Math.min(100, hero.ult + 15);
      pushCampaignLog(camp, "Squad healed +" + card.power);
    } else if (card.kind === "blink") {
      if (!isInBounds(targetR, targetC)) return { ok: false, reason: "out_of_bounds", reactions: [] };
      var bTile = camp.tiles[targetR][targetC];
      if (bTile.terrain === "wall" || bTile.terrain === "cliff") return { ok: false, reason: "impassable", reactions: [] };
      if (findEnemyAt(camp, targetR, targetC) || findHeroAt(camp, targetR, targetC)) return { ok: false, reason: "occupied", reactions: [] };
      if (manhattan(hero.r, hero.c, targetR, targetC) > card.range) return { ok: false, reason: "out_of_range", reactions: [] };
      hero.r = targetR;
      hero.c = targetC;
      hero.ult = Math.min(100, hero.ult + (card.ultBoost || 15));
      pushCampaignLog(camp, hero.badge + " blink -> (" + targetR + "," + targetC + ")");
    } else {
      if (!isInBounds(targetR, targetC)) return { ok: false, reason: "out_of_bounds", reactions: [] };
      var maxRng = Math.max(card.range, hero.atkRange);
      if (manhattan(hero.r, hero.c, targetR, targetC) > maxRng) {
        return { ok: false, reason: "out_of_range", reactions: [] };
      }
      var targets = [];
      for (i = 0; i < camp.enemies.length; i++) {
        var en = camp.enemies[i];
        if (en.hp <= 0) continue;
        if (manhattan(en.r, en.c, targetR, targetC) <= card.aoe) {
          targets.push(en);
        }
      }
      if (targets.length === 0) {
        return { ok: false, reason: "no_target", reactions: [] };
      }
      var basePower = card.power + Math.floor(hero.atk / 2);
      for (i = 0; i < targets.length; i++) {
        var hitRes = applyCampaignElementalHit(camp, hero, targets[i], card.element, basePower, card);
        if (hitRes.highGround) highGroundTriggered = true;
        var k;
        for (k = 0; k < hitRes.reactions.length; k++) {
          allReactions.push(hitRes.reactions[k]);
        }
      }
      hero.ult = Math.min(100, hero.ult + 20 + (card.ultBoost || 0));
      pushCampaignLog(camp, hero.badge + " " + card.id + (highGroundTriggered ? " [HIGH +25%]" : ""));
    }

    camp.ap -= card.cost;
    var usedId = camp.hand.splice(handIndex, 1)[0];
    camp.discardPile.push(usedId);
    if (card.drawOne) {
      drawCampaignCards(camp, 1);
    }
    if (camp.selectedCardIndex >= camp.hand.length) {
      camp.selectedCardIndex = Math.max(0, camp.hand.length - 1);
    }
    camp.lastReactions = allReactions;
    checkCampaignBattleVictory(camp);

    return {
      ok: true,
      cardId: usedId,
      highGround: highGroundTriggered,
      reactions: allReactions,
      phase: camp.phase,
      apLeft: camp.ap
    };
  }

  function castHeroUltimate(camp, targetR, targetC) {
    if (!camp || camp.phase !== "battle") {
      return { ok: false, reason: "not_in_battle", reactions: [] };
    }
    var hero = ensureLivingActiveHero(camp);
    if (!hero) return { ok: false, reason: "no_living_hero", reactions: [] };
    if (hero.ult < 100) {
      return { ok: false, reason: "ult_not_ready", reactions: [] };
    }

    var allReactions = [];
    var i, en, hitRes, k;
    var centerR = isInBounds(targetR, targetC) ? targetR : 1;
    var centerC = isInBounds(targetR, targetC) ? targetC : 2;

    if (hero.id === "hakuto") {
      // Eternal Frost: freezes & shatters enemies within radius 2 of target
      for (i = 0; i < camp.enemies.length; i++) {
        en = camp.enemies[i];
        if (en.hp > 0 && manhattan(en.r, en.c, centerR, centerC) <= 2) {
          hitRes = applyCampaignElementalHit(camp, hero, en, "frost", 5, { stacks: 3 });
          for (k = 0; k < hitRes.reactions.length; k++) allReactions.push(hitRes.reactions[k]);
        }
      }
    } else if (hero.id === "sekien") {
      // Phoenix Ascent: firestorm across radius 2
      for (i = 0; i < camp.enemies.length; i++) {
        en = camp.enemies[i];
        if (en.hp > 0 && manhattan(en.r, en.c, centerR, centerC) <= 2) {
          hitRes = applyCampaignElementalHit(camp, hero, en, "flame", 7, {});
          for (k = 0; k < hitRes.reactions.length; k++) allReactions.push(hitRes.reactions[k]);
        }
      }
    } else if (hero.id === "shadow") {
      // Eternal Erosion: radial rift shockwave knocking all foes within radius 3
      for (i = 0; i < camp.enemies.length; i++) {
        en = camp.enemies[i];
        if (en.hp > 0 && manhattan(en.r, en.c, centerR, centerC) <= 3) {
          hitRes = applyCampaignElementalHit(camp, hero, en, "rift", 6, { push: 1 });
          for (k = 0; k < hitRes.reactions.length; k++) allReactions.push(hitRes.reactions[k]);
        }
      }
    } else if (hero.id === "aoiro") {
      // Star Overload: binds & damages all enemies on board with thorny barrage
      for (i = 0; i < camp.enemies.length; i++) {
        en = camp.enemies[i];
        if (en.hp > 0) {
          hitRes = applyCampaignElementalHit(camp, hero, en, "vine", 5, { plantVine: true });
          for (k = 0; k < hitRes.reactions.length; k++) allReactions.push(hitRes.reactions[k]);
        }
      }
    } else {
      // Kaijin - Grand Convergence: astral beam across all enemies + squad heal
      for (i = 0; i < camp.enemies.length; i++) {
        en = camp.enemies[i];
        if (en.hp > 0) {
          hitRes = applyCampaignElementalHit(camp, hero, en, "astral", 6, {});
          for (k = 0; k < hitRes.reactions.length; k++) allReactions.push(hitRes.reactions[k]);
        }
      }
      for (i = 0; i < camp.squad.length; i++) {
        if (camp.squad[i].hp > 0) {
          camp.squad[i].hp = Math.min(camp.squad[i].maxHp, camp.squad[i].hp + 4);
        }
      }
    }

    hero.ult = 0;
    camp.lastReactions = allReactions;
    camp.actionMode = "card";
    pushCampaignLog(camp, hero.badge + " ULTIMATE!");
    checkCampaignBattleVictory(camp);

    return {
      ok: true,
      heroId: hero.id,
      reactions: allReactions,
      phase: camp.phase
    };
  }

  function endCampaignTurn(camp) {
    if (!camp || camp.phase !== "battle") {
      return { ok: false, reason: "not_in_battle" };
    }
    var i, j, en;

    // Discard remaining hand
    while (camp.hand.length > 0) {
      camp.discardPile.push(camp.hand.pop());
    }

    // Enemy phase
    for (i = 0; i < camp.enemies.length; i++) {
      en = camp.enemies[i];
      if (en.hp <= 0) continue;

      if (en.burn) {
        applyEnemyDamage(en, 1);
        if (en.hp <= 0) continue;
      }
      if (en.blind) {
        en.blind = false;
        continue;
      }

      // Find nearest living hero
      var nearest = null;
      var bestDist = 999;
      for (j = 0; j < camp.squad.length; j++) {
        var h = camp.squad[j];
        if (h.hp <= 0) continue;
        var d = manhattan(en.r, en.c, h.r, h.c);
        if (d < bestDist) {
          bestDist = d;
          nearest = h;
        }
      }
      if (!nearest) break;

      if (en.boss) {
        // Star Colossus telegraphed rotating boss mechanics
        if (en.intent === "astral_sweep") {
          for (j = 0; j < camp.squad.length; j++) {
            var sh = camp.squad[j];
            if (sh.hp <= 0) continue;
            var sDmg = 3;
            if (sh.shield > 0) {
              var sAbs = Math.min(sh.shield, sDmg);
              sh.shield -= sAbs;
              sDmg -= sAbs;
            }
            sh.hp = Math.max(0, sh.hp - sDmg);
            sh.ult = Math.min(100, sh.ult + 15);
          }
          en.intent = "summon_shard";
          pushCampaignLog(camp, "Colossus: Astral Sweep!");
        } else if (en.intent === "summon_shard") {
          if (camp.enemies.length < 7 && !findEnemyAt(camp, 1, 2) && !findHeroAt(camp, 1, 2)) {
            camp.enemies.push({
              id: camp.nextEnemyId,
              kind: "E",
              boss: false,
              r: 1,
              c: 2,
              hp: 4,
              maxHp: 4,
              atk: 2,
              shield: 0,
              burn: false,
              frost: 0,
              vine: false,
              storm: false,
              astral: false,
              blind: false,
              intent: "advance"
            });
            camp.nextEnemyId += 1;
          }
          en.shield = Math.min(6, en.shield + 3);
          en.intent = "solar_nova";
          pushCampaignLog(camp, "Colossus: Summon Shardling!");
        } else {
          var bDmg = en.atk;
          if (nearest.shield > 0) {
            var bAbs = Math.min(nearest.shield, bDmg);
            nearest.shield -= bAbs;
            bDmg -= bAbs;
          }
          nearest.hp = Math.max(0, nearest.hp - bDmg);
          nearest.ult = Math.min(100, nearest.ult + 20);
          en.intent = "astral_sweep";
          pushCampaignLog(camp, "Colossus: Solar Nova -> " + nearest.badge);
        }
      } else {
        // Move toward hero if not rooted and out of melee/short range
        if (!en.vine && bestDist > 1) {
          var stepR = en.r + (nearest.r > en.r ? 1 : (nearest.r < en.r ? -1 : 0));
          var stepC = en.c + (nearest.c > en.c ? 1 : (nearest.c < en.c ? -1 : 0));
          if (stepR !== en.r && isInBounds(stepR, en.c) &&
              camp.tiles[stepR][en.c].terrain !== "wall" &&
              camp.tiles[stepR][en.c].terrain !== "cliff" &&
              !findEnemyAt(camp, stepR, en.c) && !findHeroAt(camp, stepR, en.c)) {
            en.r = stepR;
          } else if (stepC !== en.c && isInBounds(en.r, stepC) &&
              camp.tiles[en.r][stepC].terrain !== "wall" &&
              camp.tiles[en.r][stepC].terrain !== "cliff" &&
              !findEnemyAt(camp, en.r, stepC) && !findHeroAt(camp, en.r, stepC)) {
            en.c = stepC;
          }
        } else if (en.vine) {
          en.vine = false;
        }
        if (manhattan(en.r, en.c, nearest.r, nearest.c) <= 2) {
          var eDmg = en.atk;
          if (nearest.shield > 0) {
            var abs = Math.min(nearest.shield, eDmg);
            nearest.shield -= abs;
            eDmg -= abs;
          }
          nearest.hp = Math.max(0, nearest.hp - eDmg);
          nearest.ult = Math.min(100, nearest.ult + 15);
        }
      }
    }

    if (checkCampaignBattleVictory(camp)) {
      return { ok: true, phase: camp.phase, turn: camp.turn };
    }

    if (countLivingHeroes(camp) === 0) {
      camp.phase = "campaign_lost";
      pushCampaignLog(camp, "Squad defeated.");
      return { ok: true, phase: camp.phase, turn: camp.turn };
    }

    ensureLivingActiveHero(camp);
    camp.turn += 1;
    camp.maxAp = campaignHasRelic(camp, "chrono_astrolabe") ? 4 : 3;
    camp.ap = camp.maxAp;
    if (campaignHasRelic(camp, "chrono_astrolabe")) {
      for (i = 0; i < camp.squad.length; i++) {
        if (camp.squad[i].hp > 0) {
          camp.squad[i].ult = Math.min(100, camp.squad[i].ult + 15);
        }
      }
    }
    drawCampaignCards(camp, 4);
    camp.selectedCardIndex = 0;
    return { ok: true, phase: camp.phase, turn: camp.turn, ap: camp.ap };
  }

  function chooseCampaignRelic(camp, optionIndex) {
    if (!camp || camp.phase !== "relic_draft") {
      return { ok: false, reason: "not_in_draft" };
    }
    if (optionIndex < 0 || optionIndex >= camp.draftOptions.length) {
      return { ok: false, reason: "invalid_option" };
    }
    var relicId = camp.draftOptions[optionIndex];
    if (!campaignHasRelic(camp, relicId)) {
      camp.relics.push(relicId);
    } else {
      camp.score += 120;
    }
    camp.draftOptions = [];
    camp.phase = "map";
    pushCampaignLog(camp, "Relic acquired: " + relicId);
    return { ok: true, relicId: relicId, unlockedNodes: camp.unlockedNodes };
  }

  // -------------------------------------------------------------------------
  // Tab 3 Engine: Live Interactive Terrain-Reaction Sandbox
  // -------------------------------------------------------------------------

  var SANDBOX_PRESETS = {
    wildfire: [
      "......",
      "..EV..",
      ".E..E.",
      "......",
      "......",
      "......"
    ],
    electrified_mist: [
      "......",
      "..EM..",
      "..ME..",
      "..E...",
      "......",
      "......"
    ],
    cliff_drop: [
      "..C...",
      "..H...",
      "...HW.",
      "..^...",
      "......",
      "......"
    ],
    catalyst: [
      "......",
      "..B...",
      ".EVME.",
      "..^...",
      "......",
      "......"
    ],
    clear: [
      "......",
      "......",
      "......",
      "......",
      "......",
      "......"
    ]
  };

  function createSandbox(presetId) {
    var key = presetId && hasOwn(SANDBOX_PRESETS, presetId) ? presetId : "wildfire";
    var parsed = parseTacticalGrid(SANDBOX_PRESETS[key], 0);
    return {
      mode: "sandbox",
      preset: key,
      tool: "fire_flame",
      tiles: parsed.tiles,
      enemies: parsed.enemies,
      nextEnemyId: parsed.nextEnemyId,
      totalDamage: 0,
      reactionsCount: 0,
      lastReactions: [],
      log: ["Sandbox preset: " + key]
    };
  }

  function applySandboxTool(sb, r, c, toolOverride) {
    if (!sb || !isInBounds(r, c)) {
      return { ok: false, reason: "out_of_bounds", reactions: [] };
    }
    var tool = toolOverride || sb.tool || "fire_flame";
    var tile = sb.tiles[r][c];
    var triggered = [];
    var dmgDone = 0;

    function logSb(msg) {
      sb.log.unshift(msg);
      if (sb.log.length > 6) sb.log.length = 6;
    }

    if (tool.indexOf("terrain_") === 0) {
      var kind = tool.substring(8);
      if ((kind === "wall" || kind === "cliff") && findEnemyAt(sb, r, c)) {
        return { ok: false, reason: "occupied", reactions: [] };
      }
      if (kind === "high") {
        tile.terrain = "plain";
        tile.elev = 2;
      } else if (kind === "cliff") {
        tile.terrain = "cliff";
        tile.elev = 0;
      } else {
        tile.terrain = kind;
        tile.elev = 1;
      }
      tile.rune = null;
      logSb("Paint " + kind + " @(" + r + "," + c + ")");
      return { ok: true, reactions: [], damage: 0 };
    }

    if (tool.indexOf("spawn_") === 0) {
      var ch = tool.substring(6);
      if (findEnemyAt(sb, r, c)) {
        return { ok: false, reason: "occupied", reactions: [] };
      }
      var st = enemyStatsForChar(ch, 0);
      if (!st) return { ok: false, reason: "invalid_unit", reactions: [] };
      tile.terrain = "plain";
      if (tile.elev < 1) tile.elev = 1;
      sb.enemies.push({
        id: sb.nextEnemyId,
        kind: st.kind,
        boss: false,
        r: r,
        c: c,
        hp: st.hp,
        maxHp: st.hp,
        atk: st.atk,
        shield: 0,
        burn: false,
        frost: 0,
        vine: false,
        storm: false,
        astral: false,
        blind: false,
        intent: "dummy"
      });
      sb.nextEnemyId += 1;
      logSb("Spawn " + ch + " @(" + r + "," + c + ")");
      return { ok: true, reactions: [], damage: 0 };
    }

    if (tool.indexOf("fire_") === 0) {
      var elem = tool.substring(5);
      var i, en;
      var hitTarget = findEnemyAt(sb, r, c);
      var targets = [];
      if (hitTarget) {
        targets.push(hitTarget);
      } else {
        for (i = 0; i < DIRS.length; i++) {
          var nr = r + DIRS[i][0];
          var nc = c + DIRS[i][1];
          if (isInBounds(nr, nc)) {
            var adj = findEnemyAt(sb, nr, nc);
            if (adj) targets.push(adj);
          }
        }
      }

      // Check direct tile triggers (Vine + Flame, Mist + Storm, Vine + Rift)
      if (elem === "flame" && tile.terrain === "vine") {
        tile.terrain = "plain";
        triggered.push({ id: "wildfire", r: r, c: c });
        for (i = 0; i < sb.enemies.length; i++) {
          en = sb.enemies[i];
          if (en.hp > 0 && manhattan(en.r, en.c, r, c) <= 2) {
            dmgDone += applyEnemyDamage(en, 3);
          }
        }
      } else if (elem === "storm" && tile.terrain === "mist") {
        triggered.push({ id: "electrified_mist", r: r, c: c });
        for (i = 0; i < sb.enemies.length; i++) {
          en = sb.enemies[i];
          if (en.hp > 0 && manhattan(en.r, en.c, r, c) <= 2) {
            dmgDone += applyEnemyDamage(en, 3);
            en.storm = true;
          }
        }
      } else if (elem === "rift" && tile.terrain === "vine") {
        triggered.push({ id: "briar_bind", r: r, c: c });
        for (i = 0; i < sb.enemies.length; i++) {
          en = sb.enemies[i];
          if (en.hp > 0 && Math.max(Math.abs(en.r - r), Math.abs(en.c - c)) <= 1) {
            dmgDone += applyEnemyDamage(en, 2);
            en.vine = true;
          }
        }
      }

      for (i = 0; i < targets.length; i++) {
        var t = targets[i];
        if (t.hp <= 0) continue;
        var mult = (tile.elev >= 2 ? 1.25 : 1.0) * (t.astral ? 1.25 : 1.0);
        dmgDone += applyEnemyDamage(t, Math.ceil(2 * mult));
        if (elem === "flame") {
          if (t.vine) {
            t.vine = false;
            triggered.push({ id: "wildfire", r: t.r, c: t.c });
            dmgDone += applyEnemyDamage(t, Math.ceil(3 * mult));
          }
          if (t.frost > 0) {
            t.frost -= 1;
            t.blind = true;
            triggered.push({ id: "steam_meltdown", r: t.r, c: t.c });
            dmgDone += applyEnemyDamage(t, Math.ceil(3 * mult));
          }
          t.burn = true;
        } else if (elem === "frost") {
          if (t.burn) {
            t.burn = false;
            t.blind = true;
            triggered.push({ id: "steam_meltdown", r: t.r, c: t.c });
            dmgDone += applyEnemyDamage(t, Math.ceil(3 * mult));
          }
          t.frost += 1;
          if (t.frost >= 3) {
            t.frost = 0;
            triggered.push({ id: "permafrost_shatter", r: t.r, c: t.c });
            dmgDone += applyEnemyDamage(t, Math.ceil(6 * mult));
          }
        } else if (elem === "vine") {
          if (t.burn) {
            t.burn = false;
            triggered.push({ id: "wildfire", r: t.r, c: t.c });
            dmgDone += applyEnemyDamage(t, Math.ceil(3 * mult));
          } else {
            t.vine = true;
          }
        } else if (elem === "storm") {
          if (t.frost > 0 || t.vine || sb.tiles[t.r][t.c].terrain === "mist") {
            if (t.frost > 0) t.frost -= 1;
            triggered.push({ id: "electrified_mist", r: t.r, c: t.c });
            dmgDone += applyEnemyDamage(t, Math.ceil(4 * mult));
          }
          t.storm = true;
        } else if (elem === "rift") {
          if (t.vine) {
            triggered.push({ id: "briar_bind", r: t.r, c: t.c });
            dmgDone += applyEnemyDamage(t, Math.ceil(2 * mult));
          }
          var dr = t.r === r && t.c === c ? -1 : (t.r - r);
          var dc = t.r === r && t.c === c ? 0 : (t.c - c);
          var pr = t.r + dr;
          var pc = t.c + dc;
          if (!isInBounds(pr, pc) || sb.tiles[pr][pc].terrain === "wall") {
            triggered.push({ id: "rift_cliff_drop", r: t.r, c: t.c });
            dmgDone += applyEnemyDamage(t, Math.ceil(4 * mult));
          } else if (sb.tiles[pr][pc].terrain === "cliff") {
            triggered.push({ id: "rift_cliff_drop", r: pr, c: pc });
            dmgDone += applyEnemyDamage(t, Math.ceil(6 * mult));
          } else if (!findEnemyAt(sb, pr, pc)) {
            t.r = pr;
            t.c = pc;
          }
        } else if (elem === "astral") {
          t.astral = true;
          if (t.frost >= 2) {
            t.frost = 0;
            triggered.push({ id: "permafrost_shatter", r: t.r, c: t.c });
            dmgDone += applyEnemyDamage(t, 6);
          } else if (t.burn) {
            t.burn = false;
            triggered.push({ id: "wildfire", r: t.r, c: t.c });
            dmgDone += applyEnemyDamage(t, 4);
          } else if (t.storm) {
            t.storm = false;
            triggered.push({ id: "electrified_mist", r: t.r, c: t.c });
            dmgDone += applyEnemyDamage(t, 4);
          }
        }
      }

      sb.totalDamage += dmgDone;
      sb.reactionsCount += triggered.length;
      sb.lastReactions = triggered;
      logSb("Fire " + elem + " @(" + r + "," + c + ") dmg=" + dmgDone + (triggered.length > 0 ? " [" + triggered[0].id + "]" : ""));
      return { ok: true, reactions: triggered, damage: dmgDone };
    }

    return { ok: false, reason: "invalid_tool", reactions: [] };
  }

  return {
    MOD_ID: MOD_ID,
    MOD_VERSION: MOD_VERSION,
    BOARD_SIZE: BOARD_SIZE,
    UTM_QUERY: UTM_QUERY,
    ABOUT_LINKS: ABOUT_LINKS,
    TURRET_CODEX: TURRET_CODEX,
    BLOCK_CODEX: BLOCK_CODEX,
    REACTION_LIST: REACTION_LIST,
    HEROES: HEROES,
    TACTICAL_CARDS: TACTICAL_CARDS,
    RELICS: RELICS,
    CAMPAIGN_NODES: CAMPAIGN_NODES,
    RUNES: RUNES,
    RUNE_META: RUNE_META,
    TRIALS: TRIALS,
    SANDBOX_PRESETS: SANDBOX_PRESETS,
    createRng: createRng,
    createUnitMarkState: createUnitMarkState,
    evaluateTurretReaction: evaluateTurretReaction,
    getHeroDef: getHeroDef,
    getCardDef: getCardDef,
    getRelicById: getRelicById,
    getCampaignNodeById: getCampaignNodeById,
    getTrialByIndex: getTrialByIndex,
    findEnemyAt: findEnemyAt,
    findHeroAt: findHeroAt,
    countLivingEnemies: countLivingEnemies,
    countLivingHeroes: countLivingHeroes,
    createTrialGame: createTrialGame,
    placeTrialRune: placeTrialRune,
    undoTrialMove: undoTrialMove,
    resetTrial: resetTrial,
    computeTotalTrialStars: computeTotalTrialStars,
    createCampaign: createCampaign,
    canResumeCampaignBattle: canResumeCampaignBattle,
    setCampaignSquad: setCampaignSquad,
    swapCampaignHero: swapCampaignHero,
    enterCampaignNode: enterCampaignNode,
    switchCampaignHero: switchCampaignHero,
    moveCampaignHero: moveCampaignHero,
    playCampaignCard: playCampaignCard,
    castHeroUltimate: castHeroUltimate,
    endCampaignTurn: endCampaignTurn,
    chooseCampaignRelic: chooseCampaignRelic,
    createSandbox: createSandbox,
    applySandboxTool: applySandboxTool
  };
});
