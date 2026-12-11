export const WORLD = { width: 960, height: 540, ground: 452 };
export const MAX_ENERGY = 100;
export const ARENA_SIZES = {
  1: { width: 1600, height: 900 },
  2: { width: 2200, height: 1200 },
  3: { width: 2800, height: 1400 },
  4: { width: 3400, height: 1600 },
  5: { width: 4000, height: 2000 },
  6: { width: 4800, height: 2400 },
};

export const CHARACTERS = [
  { id: "blaze", name: "BLAZE", style: "Ember striker", color: "#d74738", accent: "#ffbd50", speed: 245, damage: 0, defense: 0.05, special: "Flame Strike" },
  { id: "ryuen", name: "RYUEN", style: "Dragon disciple", color: "#e8e1d1", accent: "#d34145", speed: 255, damage: 2, defense: 0.05, special: "Dragon Uppercut" },
  { id: "volt", name: "VOLT", style: "Lightning runner", color: "#3978d6", accent: "#70e7fa", speed: 282, damage: -1, defense: 0.02, special: "Thunder Dash" },
  { id: "viper", name: "VIPER", style: "Venom counter", color: "#42966a", accent: "#c1e478", speed: 260, damage: 1, defense: 0.08, special: "Venom Sweep" },
  { id: "shadow", name: "SHADOW", style: "Swift assassin", color: "#7651b5", accent: "#e5ddff", speed: 280, damage: -1, defense: 0, special: "Shadow Dash" },
  { id: "titan", name: "TITAN", style: "Heavy brawler", color: "#9b493e", accent: "#ffd16f", speed: 210, damage: 3, defense: 0.15, special: "Ground Slam" },
];

export const PRESET_COSMETICS = {
  blaze: { primary: "#d74738", accent: "#ffbd50", skin: "#e6b287", hair: "#33252c", hairStyle: "spiky", headband: false, height: 1, pants: "#34384c", shoes: "#f0bf56", outfitStyle: "classic", pantsStyle: "trousers", mask: false, gloves: false },
  ryuen: { primary: "#e8e1d1", accent: "#d34145", skin: "#d7a47d", hair: "#26242b", hairStyle: "short", headband: true, height: 1, pants: "#333443", shoes: "#d34145", outfitStyle: "jacket", pantsStyle: "trousers", mask: false, gloves: true },
  volt: { primary: "#3978d6", accent: "#70e7fa", skin: "#e4b993", hair: "#263451", hairStyle: "spiky", headband: false, height: 1.1, pants: "#233b5c", shoes: "#70e7fa", outfitStyle: "armor", pantsStyle: "trousers", mask: false, gloves: true },
  viper: { primary: "#42966a", accent: "#c1e478", skin: "#c68e69", hair: "#25352f", hairStyle: "long", headband: false, height: 0.9, pants: "#2c4b3b", shoes: "#c1e478", outfitStyle: "classic", pantsStyle: "shorts", mask: true, gloves: false },
  shadow: { primary: "#7651b5", accent: "#e5ddff", skin: "#c99b7e", hair: "#211c30", hairStyle: "long", headband: true, height: 1, pants: "#29243a", shoes: "#e5ddff", outfitStyle: "jacket", pantsStyle: "trousers", mask: true, gloves: true },
  titan: { primary: "#9b493e", accent: "#ffd16f", skin: "#c99370", hair: "#302b2a", hairStyle: "short", headband: false, height: 1.1, pants: "#503c39", shoes: "#ffd16f", outfitStyle: "armor", pantsStyle: "trousers", mask: false, gloves: true },
};

export const ATTACKS = {
  lightPunch: { startup: 0.08, active: 0.10, recovery: 0.20, damage: 6, range: 48, stamina: 5, knockback: 100, shape: "punch" },
  fastPunch: { startup: 0.04, active: 0.08, recovery: 0.17, damage: 4, range: 42, stamina: 4, energyCost: 10, knockback: 70, shape: "punch" },
  heavyPunch: { startup: 0.16, active: 0.12, recovery: 0.29, damage: 12, range: 54, stamina: 10, knockback: 175, shape: "punch" },
  hook: { startup: 0.13, active: 0.12, recovery: 0.25, damage: 10, range: 48, stamina: 8, knockback: 120, shape: "hook" },
  uppercut: { startup: 0.15, active: 0.14, recovery: 0.31, damage: 14, range: 52, stamina: 12, knockback: 205, shape: "uppercut" },
  kick: { startup: 0.12, active: 0.13, recovery: 0.23, damage: 9, range: 66, stamina: 8, knockback: 135, shape: "kick" },
  heavyKick: { startup: 0.20, active: 0.15, recovery: 0.31, damage: 15, range: 74, stamina: 13, knockback: 210, shape: "kick" },
  sweep: { startup: 0.20, active: 0.16, recovery: 0.34, damage: 13, range: 78, stamina: 12, knockback: 170, shape: "sweep" },
  jumpAttack: { startup: 0.08, active: 0.14, recovery: 0.24, damage: 11, range: 68, stamina: 8, knockback: 150, shape: "kick" },
  dashAttack: { startup: 0.06, active: 0.13, recovery: 0.26, damage: 10, range: 62, stamina: 9, knockback: 165, shape: "punch" },
  special: { startup: 0.18, active: 0.18, recovery: 0.34, damage: 20, range: 106, stamina: 28, energyCost: 25, knockback: 260, shape: "special", cooldown: 3 },
  secondarySpecial: { startup: 0.20, active: 0.16, recovery: 0.38, damage: 18, range: 92, stamina: 22, energyCost: 25, knockback: 220, shape: "special", cooldown: 7 },
  ultimate: { startup: 0.28, active: 0.22, recovery: 0.44, damage: 32, range: 128, stamina: 25, energyCost: 80, knockback: 330, shape: "ultimate", cooldown: 8 },
  dragonStrike: { startup: 0.12, active: 0.16, recovery: 0.32, damage: 16, range: 72, stamina: 16, energyCost: 20, knockback: 210, shape: "kick", cooldown: 0.35 },
  lightningKick: { startup: 0.16, active: 0.16, recovery: 0.34, damage: 18, range: 80, stamina: 18, energyCost: 25, knockback: 230, shape: "kick", cooldown: 0.5 },
  shadowRush: { startup: 0.06, active: 0.20, recovery: 0.36, damage: 17, range: 70, stamina: 18, energyCost: 25, knockback: 205, shape: "spin", cooldown: 0.5 },
  skyBreaker: { startup: 0.12, active: 0.16, recovery: 0.38, damage: 20, range: 58, stamina: 20, energyCost: 30, knockback: 240, shape: "uppercut", cooldown: 0.6 },
  spiritBlast: { startup: 0.42, active: 0.10, recovery: 0.38, damage: 25, range: WORLD.width, stamina: 0, knockback: 220, shape: "projectile", energyCost: 40, cooldown: 6 },
};

const INPUT_ACTIONS = [
  ["lightPunch", "lightPunch"],
  ["heavyPunch", "heavyPunch"],
  ["kick", "kick"],
  ["heavyKick", "heavyKick"],
  ["sweep", "sweep"],
  ["jumpAttack", "jumpAttack"],
  ["dashAttack", "dashAttack"],
  ["special", "special"],
  ["secondarySpecial", "secondarySpecial"],
  ["ultimate", "ultimate"],
];

const COMBO_SEQUENCES = [
  { sequence: ["lightPunch", "lightPunch", "heavyPunch"], attack: "dragonStrike" },
  { sequence: ["heavyPunch", "heavyPunch", "special"], attack: "lightningKick" },
];
const COMBO_REQUESTS = ["spiritBlast", "shadowRush", "skyBreaker"];
const COMBO_ATTACKS = new Set(["dragonStrike", "lightningKick", "shadowRush", "skyBreaker", "spiritBlast", "secondarySpecial"]);

function getEnergy(fighter) {
  return fighter.energy ?? fighter.ultimateEnergy ?? 0;
}

function setEnergy(fighter, value) {
  fighter.energy = Math.max(0, Math.min(MAX_ENERGY, value));
  fighter.ultimateEnergy = fighter.energy;
}

function recordAudioEvent(match, type, seat, x, y, details = {}) {
  const id = (match.audioEventSequence ?? 0) + 1;
  match.audioEventSequence = id;
  match.audioEvents ??= [];
  match.audioEvents.push({
    id,
    type,
    seat,
    x: Math.round(x),
    y: Math.round(y),
    ...details,
  });
  if (match.audioEvents.length > 64) match.audioEvents.shift();
}

export function createFighter(seat, characterId = "blaze", x = 0, options = {}) {
  const character = CHARACTERS.find((item) => item.id === characterId) ?? CHARACTERS[0];
  const world = options.world ?? WORLD;
  const team = options.team ?? (seat === 0 ? "red" : "blue");
  return {
    seat,
    playerId: options.playerId ?? `local-${seat}`,
    name: options.name ?? character.name,
    team,
    characterId: character.id,
    color: character.color,
    accent: character.accent,
    cosmetics: { ...PRESET_COSMETICS[character.id], ...options.cosmetics },
    speed: character.speed,
    damageBonus: character.damage,
    damageReduction: character.defense,
    specialName: character.special,
    x,
    spawnX: x,
    y: world.ground - 88,
    vx: 0,
    vy: 0,
    width: 44,
    height: 88,
    facing: team === "red" ? 1 : -1,
    health: 100,
    stamina: 100,
    energy: MAX_ENERGY,
    ultimateEnergy: MAX_ENERGY,
    blocking: false,
    crouching: false,
    grounded: true,
    currentPlatformId: null,
    dropThroughPlatformId: null,
    attack: null,
    attackElapsed: 0,
    attackCooldown: 0,
    specialCooldown: 0,
    secondarySpecialCooldown: 0,
    spiritBlastCooldown: 0,
    ultimateCooldown: 0,
    hitstun: 0,
    respawnTimer: 0,
    spawnProtection: 0,
    dashTimer: 0,
    attackHit: false,
    attackSerial: 0,
    attackStartedAt: 0,
    hitSerial: 0,
    lastHit: null,
    comboHits: 0,
    comboTimer: 0,
    comboInputBuffer: [],
    bufferedAttack: null,
    projectileLaunched: false,
    lastComboName: "",
    animationTime: 0,
    landingTimer: 0,
    resultState: null,
    previousInput: {},
  };
}

function makeArenaPlatforms(world) {
  const smallWidth = Math.min(220, Math.max(120, Math.round(world.width * 0.12)));
  const wideWidth = Math.round(world.width * 0.34);
  const platform = (id, x, height, width) => ({
    id,
    x: Math.round(x),
    y: world.ground - height,
    width,
    height: 14,
  });
  return [
    platform("lower-left", world.width * 0.14, 56, smallWidth),
    platform("lower-right", world.width * 0.86 - smallWidth, 56, smallWidth),
    platform("middle-left", world.width * 0.08, 116, wideWidth),
    platform("middle-right", world.width * 0.58, 116, wideWidth),
    platform("upper-center", world.width * 0.33, 176, wideWidth),
    platform("top-left", world.width * 0.2, 236, smallWidth),
    platform("top-right", world.width * 0.8 - smallWidth, 236, smallWidth),
  ];
}

export function createMatch({
  mode = "solo",
  characterA = "blaze",
  characterB = "shadow",
  names = ["PLAYER 1", "PLAYER 2"],
  players,
  format = 1,
  mapId = "neon-city",
  durationSeconds = 99,
  friendlyFire = false,
  matchMode = "elimination",
  respawnDelay = 5,
} = {}) {
  const multiplayerPlayers = Array.isArray(players) && players.length >= 2;
  const roster = multiplayerPlayers ? players : [
    { seat: 0, characterId: characterA, name: names[0], team: "red" },
    { seat: 1, characterId: characterB, name: names[1], team: "blue" },
  ];
  const selectedFormat = Math.max(1, Math.min(6, Number.isInteger(format) ? format : Math.ceil(roster.length / 2)));
  const dimensions = multiplayerPlayers ? ARENA_SIZES[selectedFormat] : WORLD;
  const world = {
    width: dimensions.width,
    height: dimensions.height,
    ground: dimensions.height === WORLD.height ? WORLD.ground : dimensions.height - 100,
    mapId,
  };
  const teamSlots = { red: 0, blue: 0 };
  const fighters = roster.map((player, index) => {
    const team = player.team === "blue" ? "blue" : "red";
    const slot = teamSlots[team]++;
    const spawnSeparation = world.width * 0.18;
    const x = multiplayerPlayers
      ? team === "red"
        ? world.width / 2 - spawnSeparation + slot * 58
        : world.width / 2 + spawnSeparation - 44 - slot * 58
      : team === "red" ? 100 : world.width - 100 - 44;
    return createFighter(player.seat ?? index, player.characterId, x, {
      world,
      playerId: player.playerId,
      name: player.name ?? names[index] ?? `PLAYER ${index + 1}`,
      team,
      cosmetics: player.cosmetics,
    });
  });
  return {
    mode,
    status: "fight",
    fighters,
    world,
    platforms: multiplayerPlayers ? makeArenaPlatforms(world) : [],
    format: selectedFormat,
    mapId,
    friendlyFire: Boolean(friendlyFire),
    matchMode,
    respawnDelay,
    teamScores: { red: 0, blue: 0 },
    timer: durationSeconds,
    elapsed: 0,
    revision: 0,
    roundId: 1,
    audioEventSequence: 0,
    audioEvents: [],
    audioStepTimers: {},
    projectiles: [],
    winner: null,
    round: 1,
  };
}

export function isNewerMatchSnapshot(current, incoming) {
  if (!current) return true;
  if (Number.isFinite(current.roundId) && Number.isFinite(incoming?.roundId)) {
    if (incoming.roundId < current.roundId) return false;
    if (incoming.roundId > current.roundId) return true;
  }
  if (Number.isFinite(current.revision) && Number.isFinite(incoming?.revision)) {
    return incoming.revision > current.revision;
  }
  return true;
}

function rising(input, previous, key) {
  return Boolean(input[key] && !previous[key]);
}

export function startAttack(fighter, kind, comboCancel = false) {
  const spec = ATTACKS[kind];
  if (!fighter || !Number.isFinite(fighter.health) || fighter.health <= 0 || !spec || fighter.hitstun > 0 ||
      !Number.isFinite(fighter.stamina) || !Number.isFinite(getEnergy(fighter))) return false;
  if (kind === "special" && fighter.specialCooldown > 0) return false;
  if (kind === "ultimate" && fighter.ultimateCooldown > 0) return false;
  if (kind === "secondarySpecial" && fighter.secondarySpecialCooldown > 0) return false;
  if (kind === "spiritBlast" && fighter.spiritBlastCooldown > 0) return false;
  if (spec.energyCost && getEnergy(fighter) < spec.energyCost) return false;
  if (COMBO_ATTACKS.has(kind) && fighter[`${kind}Cooldown`] > 0) return false;
  if (fighter.stamina < spec.stamina) return false;
  if (fighter.attack) {
    if (!comboCancel) return false;
    const currentSpec = ATTACKS[fighter.attack];
    if (!currentSpec || fighter.attackElapsed < currentSpec.startup + currentSpec.active * 0.45) return false;
    fighter.attack = null;
    fighter.attackCooldown = 0;
  } else if (fighter.attackCooldown > 0) {
    return false;
  }

  fighter.stamina -= spec.stamina;
  fighter.attack = kind;
  fighter.attackElapsed = 0;
  fighter.attackSerial += 1;
  fighter.attackStartedAt = fighter.animationTime;
  fighter.attackCooldown = spec.startup + spec.active + spec.recovery + 0.06;
  fighter.attackHit = false;
  fighter.projectileLaunched = false;
  if (spec.energyCost) setEnergy(fighter, getEnergy(fighter) - spec.energyCost);
  if (COMBO_ATTACKS.has(kind)) {
    fighter.lastComboName = kind;
    fighter[`${kind}Cooldown`] = spec.cooldown ?? 0.4;
  }
  if (kind === "special") fighter.specialCooldown = spec.cooldown;
  if (kind === "secondarySpecial") fighter.secondarySpecialCooldown = spec.cooldown;
  if (kind === "spiritBlast") {
    fighter.spiritBlastCooldown = spec.cooldown;
  }
  if (kind === "ultimate") {
    fighter.ultimateCooldown = spec.cooldown;
  }
  if (kind === "shadowRush") {
    fighter.dashTimer = 0.22;
    fighter.vx = fighter.facing * fighter.speed * 2.4;
  }
  if (kind === "ultimate") fighter.cinematicTimer = 0.65;
  if (kind === "special" && ["shadow", "volt"].includes(fighter.characterId)) {
    fighter.dashTimer = 0.18;
    fighter.vx = fighter.facing * fighter.speed * (fighter.characterId === "volt" ? 2.4 : 2.2);
  }
  return true;
}

function findComboAttack(fighter, input, previous) {
  const requestedCombo = COMBO_REQUESTS.find((action) => rising(input, previous, action));
  if (requestedCombo) return requestedCombo;
  const newInputs = ["lightPunch", "heavyPunch", "special"].filter((key) => rising(input, previous, key));
  for (const key of newInputs) fighter.comboInputBuffer.push({ key, at: fighter.animationTime });
  fighter.comboInputBuffer = fighter.comboInputBuffer
    .filter((entry) => fighter.animationTime - entry.at <= 0.9)
    .slice(-3);
  for (const combo of COMBO_SEQUENCES) {
    const keys = fighter.comboInputBuffer.map((entry) => entry.key);
    if (keys.length === 3 && combo.sequence.every((key, index) => keys[index] === key)) {
      fighter.comboInputBuffer = [];
      return fighter.comboHits > 0 ? combo.attack : null;
    }
  }
  const keys = fighter.comboInputBuffer.map((entry) => entry.key);
  if (keys.length === 2 && keys[0] === "lightPunch" && keys[1] === "lightPunch") return "fastPunch";
  return null;
}

function requestAttack(fighter, kind, combo = false) {
  if (startAttack(fighter, kind, combo)) {
    fighter.bufferedAttack = null;
    return true;
  }
  if (combo && fighter.hitstun <= 0 && fighter.attack) {
    fighter.bufferedAttack = { kind, expiresAt: fighter.animationTime + 0.55, combo: true };
  }
  return false;
}

function findNearestOpponent(fighter, fighters, friendlyFire) {
  let nearest = null;
  let nearestDistance = Infinity;
  for (const candidate of fighters) {
    if (candidate === fighter || candidate.health <= 0 || (!friendlyFire && candidate.team === fighter.team)) continue;
    const distance = Math.abs(candidate.x + candidate.width / 2 - fighter.x - fighter.width / 2);
    if (distance < nearestDistance) {
      nearest = candidate;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function updateFighter(fighter, opponent, rawInput, dt, world, platforms = []) {
  const input = rawInput ?? {};
  const previous = fighter.previousInput;
  fighter.animationTime += dt;
  fighter.spawnProtection = Math.max(0, fighter.spawnProtection - dt);
  if (fighter.health <= 0) {
    fighter.previousInput = { ...input };
    return;
  }
  fighter.landingTimer = Math.max(0, fighter.landingTimer - dt);
  fighter.attackCooldown = Math.max(0, fighter.attackCooldown - dt);
  fighter.specialCooldown = Math.max(0, fighter.specialCooldown - dt);
  fighter.ultimateCooldown = Math.max(0, fighter.ultimateCooldown - dt);
  fighter.hitstun = Math.max(0, fighter.hitstun - dt);
  fighter.dashTimer = Math.max(0, fighter.dashTimer - dt);
  fighter.comboTimer = Math.max(0, fighter.comboTimer - dt);
  fighter.cinematicTimer = Math.max(0, (fighter.cinematicTimer ?? 0) - dt);
  if (!fighter.comboTimer) fighter.comboHits = 0;
  if (fighter.bufferedAttack && fighter.animationTime > fighter.bufferedAttack.expiresAt) fighter.bufferedAttack = null;
  for (const kind of COMBO_ATTACKS) {
    const key = `${kind}Cooldown`;
    fighter[key] = Math.max(0, (fighter[key] ?? 0) - dt);
  }
  if (opponent) fighter.facing = opponent.x + opponent.width / 2 >= fighter.x + fighter.width / 2 ? 1 : -1;

  if (!fighter.hitstun) {
  const jumpPressed = rising(input, previous, "jump");
  const dropPressed = rising(input, previous, "dropDown") ||
    (rising(input, previous, "crouch") && fighter.currentPlatformId !== null) ||
    (input.crouch && jumpPressed) ||
    (input.crouch && rising(input, previous, "block"));
  if (fighter.grounded) {
    const currentPlatform = platforms.find((entry) => entry.id === fighter.currentPlatformId);
    if (currentPlatform && dropPressed) {
        fighter.dropThroughPlatformId = currentPlatform.id;
        fighter.currentPlatformId = null;
        fighter.vy = 60;
      fighter.blocking = false;
      fighter.grounded = false;
    } else if (jumpPressed) {
        fighter.vy = -480;
        fighter.currentPlatformId = null;
      fighter.grounded = false;
      }
    }
    if (rising(input, previous, "dash") && fighter.dashTimer <= 0) {
      fighter.dashTimer = 0.18;
      fighter.vx = fighter.facing * fighter.speed * 2.4;
    }
    const comboAttack = findComboAttack(fighter, input, previous);
    if (comboAttack) {
      requestAttack(fighter, comboAttack, true);
    } else if (fighter.bufferedAttack && !fighter.attack && fighter.animationTime <= fighter.bufferedAttack.expiresAt) {
      if (startAttack(fighter, fighter.bufferedAttack.kind, fighter.bufferedAttack.combo)) {
        fighter.bufferedAttack = null;
      }
    } else {
      for (const [action, kind] of INPUT_ACTIONS) {
        if (rising(input, previous, action)) {
          if (action === "jumpAttack" && fighter.grounded) continue;
          if (action === "sweep" && !input.crouch) continue;
          if (action === "dashAttack" && fighter.dashTimer <= 0) continue;
          requestAttack(fighter, kind);
        }
      }
    }
    fighter.blocking = Boolean(input.block && !fighter.attack);
    fighter.crouching = Boolean(input.crouch && fighter.grounded);
    const direction = Number(Boolean(input.right)) - Number(Boolean(input.left));
    if (!fighter.attack && fighter.dashTimer <= 0) {
      fighter.vx = direction * fighter.speed * (fighter.blocking || fighter.crouching ? 0.55 : 1);
    }
  } else {
    fighter.blocking = false;
    fighter.crouching = false;
  }

  if (fighter.attack) {
    fighter.attackElapsed += dt;
    const spec = ATTACKS[fighter.attack];
    if (fighter.attackElapsed >= spec.startup + spec.active + spec.recovery) fighter.attack = null;
  }
  const wasGrounded = fighter.grounded;
  const previousBottom = fighter.y + fighter.height;
  fighter.vy += 1200 * dt;
  fighter.x += fighter.vx * dt;
  fighter.y += fighter.vy * dt;
  const currentBottom = fighter.y + fighter.height;
  const ignoredPlatform = platforms.find((entry) => entry.id === fighter.dropThroughPlatformId);
  if (!ignoredPlatform || currentBottom > ignoredPlatform.y + ignoredPlatform.height) {
    fighter.dropThroughPlatformId = null;
  }
  const landedPlatform = fighter.vy >= 0
    ? platforms
      .filter((entry) => entry.id !== fighter.dropThroughPlatformId &&
        previousBottom <= entry.y && currentBottom >= entry.y &&
        fighter.x + fighter.width > entry.x && fighter.x < entry.x + entry.width)
      .sort((first, second) => first.y - second.y)[0]
    : null;
  if (landedPlatform) {
    fighter.y = landedPlatform.y - fighter.height;
    fighter.vy = 0;
    fighter.grounded = true;
    fighter.currentPlatformId = landedPlatform.id;
    if (!wasGrounded) fighter.landingTimer = 0.16;
  } else if (currentBottom >= world.ground) {
    fighter.y = world.ground - fighter.height;
    fighter.vy = 0;
    fighter.grounded = true;
    fighter.currentPlatformId = null;
    if (!wasGrounded) fighter.landingTimer = 0.16;
  } else {
    fighter.grounded = false;
    fighter.currentPlatformId = null;
  }
  fighter.x = Math.max(0, Math.min(world.width - fighter.width, fighter.x));
  if (fighter.hitstun) fighter.vx *= Math.max(0, 1 - 4.5 * dt);
  else if (!fighter.attack && fighter.dashTimer <= 0) fighter.vx *= Math.max(0, 1 - 6 * dt);
  fighter.stamina = Math.min(100, fighter.stamina + 12 * dt);
  if (!fighter.attack) setEnergy(fighter, getEnergy(fighter) + 5 * dt);
  fighter.previousInput = { ...input };
}

function attackIsActive(fighter) {
  if (!fighter || fighter.health <= 0 || !fighter.attack) return false;
  const spec = ATTACKS[fighter.attack];
  return fighter.attackElapsed >= spec.startup && fighter.attackElapsed < spec.startup + spec.active;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function smooth(value) {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

function attackExtension(fighter, spec) {
  const elapsed = fighter.attackElapsed;
  if (elapsed < spec.startup) return smooth(elapsed / spec.startup);
  if (elapsed < spec.startup + spec.active) return 1;
  return 1 - smooth((elapsed - spec.startup - spec.active) / spec.recovery);
}

function constrainLeg(pose, side, bendDirection) {
  const hip = pose[`hip${side}`];
  const desired = pose[`ankle${side}`];
  const upperLength = 13.5;
  const lowerLength = 13.5;
  let dx = desired.x - hip.x;
  let dy = desired.y - hip.y;
  let distance = Math.hypot(dx, dy);
  const maxReach = upperLength + lowerLength - 0.1;
  const minReach = Math.abs(upperLength - lowerLength) + 0.1;
  const clampedDistance = clamp(distance, minReach, maxReach);
  if (distance < 0.001) {
    dx = 0;
    dy = 1;
    distance = 1;
  }
  const scale = clampedDistance / distance;
  const ankle = { x: hip.x + dx * scale, y: hip.y + dy * scale };
  const along = (upperLength ** 2 - lowerLength ** 2 + clampedDistance ** 2) / (2 * clampedDistance);
  const height = Math.sqrt(Math.max(0, upperLength ** 2 - along ** 2));
  const unitX = (ankle.x - hip.x) / clampedDistance;
  const unitY = (ankle.y - hip.y) / clampedDistance;
  pose[`knee${side}`] = {
    x: hip.x + unitX * along - unitY * height * bendDirection,
    y: hip.y + unitY * along + unitX * height * bendDirection,
  };
  pose[`ankle${side}`] = ankle;
  pose[`foot${side}`] = { x: ankle.x + (side === "Front" ? 3 : -2), y: ankle.y + 2 };
}

function constrainArm(pose, side, bendDirection) {
  const shoulder = pose[`shoulder${side}`];
  const desired = pose[`hand${side}`];
  const upperLength = 14;
  const lowerLength = 14;
  let dx = desired.x - shoulder.x;
  let dy = desired.y - shoulder.y;
  let distance = Math.hypot(dx, dy);
  if (distance < 0.001) {
    dx = 1;
    dy = 0;
    distance = 1;
  }
  const reach = clamp(distance, 0.2, upperLength + lowerLength - 0.1);
  const scale = reach / distance;
  const hand = { x: shoulder.x + dx * scale, y: shoulder.y + dy * scale };
  const along = reach / 2;
  const height = Math.sqrt(Math.max(0, upperLength ** 2 - along ** 2));
  const unitX = (hand.x - shoulder.x) / reach;
  const unitY = (hand.y - shoulder.y) / reach;
  pose[`elbow${side}`] = {
    x: shoulder.x + unitX * along - unitY * height * bendDirection,
    y: shoulder.y + unitY * along + unitX * height * bendDirection,
  };
  pose[`hand${side}`] = hand;
}

export function getFighterPose(fighter) {
  const wave = Math.sin((fighter.animationTime ?? 0) * (Math.abs(fighter.vx) > fighter.speed ? 15 : 5));
  const walking = fighter.grounded && !fighter.hitstun && !fighter.attack && Math.abs(fighter.vx) > 24;
  const crouching = fighter.crouching && fighter.grounded && !fighter.attack;
  const airborne = !fighter.grounded;
  const result = fighter.resultState;
  const pose = {
    state: fighter.hitstun > 0 ? "hurt" : result ?? (fighter.health <= 0 ? "defeat" : fighter.attack ?? (fighter.blocking ? "block" : crouching ? "crouch" : airborne ? "jump" : walking ? "walk" : "idle")),
    attackPart: "hand",
    phase: "idle",
    extension: 0,
    torsoTop: crouching ? 36 : 27,
    torsoBottom: crouching ? 68 : 59,
    head: { x: 22, y: crouching ? 22 : 14 },
    neck: { x: 22, y: crouching ? 31 : 25 },
    shoulderBack: { x: 14, y: crouching ? 43 : 34 },
    shoulderFront: { x: 30, y: crouching ? 43 : 34 },
    elbowBack: { x: 9, y: crouching ? 51 : 43 },
    elbowFront: { x: 36, y: crouching ? 50 : 43 },
    handBack: { x: 13, y: crouching ? 46 : 39 },
    handFront: { x: 32, y: crouching ? 44 : 39 },
    hipBack: { x: 17, y: crouching ? 68 : 59 },
    hipFront: { x: 28, y: crouching ? 68 : 59 },
    kneeBack: { x: 14, y: crouching ? 78 : 72 },
    kneeFront: { x: 31, y: crouching ? 78 : 72 },
    ankleBack: { x: 10, y: 84 },
    ankleFront: { x: 34, y: 84 },
    footBack: { x: 8, y: 86 },
    footFront: { x: 37, y: 86 },
  };

  if (walking) {
    const stride = wave * 5;
    pose.kneeBack.x -= stride;
    pose.kneeBack.y -= Math.max(0, stride) * 0.35;
    pose.ankleBack.x -= stride * 1.4;
    pose.ankleBack.y -= Math.max(0, stride) * 0.6;
    pose.footBack.x -= stride * 1.4;
    pose.footBack.y = 85 - Math.max(0, stride) * 0.6;
    pose.kneeFront.x += stride;
    pose.kneeFront.y -= Math.max(0, -stride) * 0.35;
    pose.ankleFront.x += stride * 1.4;
    pose.ankleFront.y -= Math.max(0, -stride) * 0.6;
    pose.footFront.x += stride * 1.4;
    pose.footFront.y = 85 - Math.max(0, -stride) * 0.6;
    pose.handBack.y += stride * 0.25;
    pose.handFront.y -= stride * 0.25;
  } else if (airborne) {
    pose.shoulderBack.y -= 3;
    pose.shoulderFront.y -= 3;
    pose.elbowBack.y -= 4;
    pose.elbowFront.y -= 4;
    pose.handBack.y -= 7;
    pose.handFront.y -= 7;
    pose.kneeBack = { x: 14, y: 64 };
    pose.kneeFront = { x: 31, y: 62 };
    pose.ankleBack = { x: 10, y: 72 };
    pose.ankleFront = { x: 35, y: 72 };
    pose.footBack = { x: 7, y: 74 };
    pose.footFront = { x: 39, y: 74 };
  }

  if (fighter.landingTimer > 0 && !fighter.attack) {
    pose.torsoTop += 3;
    pose.torsoBottom += 3;
    pose.head.y += 3;
    pose.kneeBack.y += 4;
    pose.kneeFront.y += 4;
  }
  if (fighter.hitstun > 0) {
    pose.head.x -= 5;
    pose.shoulderBack.x -= 3;
    pose.shoulderFront.x -= 3;
    pose.handBack.y += 5;
    pose.handFront.y += 4;
  }

  if (fighter.blocking && !fighter.attack && fighter.hitstun <= 0) {
    pose.handBack = { x: 21, y: 29 };
    pose.elbowBack = { x: 16, y: 39 };
    pose.handFront = { x: 35, y: 27 };
    pose.elbowFront = { x: 38, y: 37 };
  }
  if (fighter.crouching && fighter.grounded && !fighter.attack) {
    pose.handBack.y -= 4;
    pose.handFront.y -= 5;
  }

  if (fighter.attack) {
    const spec = ATTACKS[fighter.attack];
    const extend = attackExtension(fighter, spec);
    const t = fighter.attackElapsed;
    switch (fighter.attack) {
      case "lightPunch":
      case "fastPunch":
        pose.shoulderFront.x += 2 * extend;
        pose.elbowFront = { x: 39 + 5 * extend, y: 34 };
        pose.handFront = { x: 34 + (fighter.attack === "fastPunch" ? 22 : 28) * extend, y: 37 };
        pose.handBack = { x: 20, y: 35 };
        break;
      case "heavyPunch":
        pose.shoulderFront.x += 3 * extend;
        pose.elbowFront = { x: 41 + 8 * extend, y: 29 };
        pose.handFront = { x: 39 + 17 * extend, y: 31 - 5 * Math.sin(extend * Math.PI) };
        pose.handBack = { x: 19, y: 35 };
        break;
      case "hook":
        pose.shoulderFront.x += 3 * extend;
        pose.elbowFront = { x: 39 + 3 * extend, y: 27 - 4 * extend };
        pose.handFront = { x: 43 + 3 * extend, y: 35 + 5 * extend };
        pose.handBack = { x: 19, y: 35 };
        break;
      case "uppercut":
      case "skyBreaker":
        pose.shoulderFront.x += 2 * extend;
        pose.elbowFront = { x: 37 + 4 * extend, y: 39 - 20 * extend };
        pose.handFront = { x: 34 + 6 * extend, y: 39 - 37 * extend };
        pose.handBack = { x: 19, y: 34 };
        pose.head.y -= 2 * extend;
        break;
      case "dashAttack":
        pose.shoulderFront.x += 5 * extend;
        pose.elbowFront = { x: 40 + 4 * extend, y: 36 };
        pose.handFront = { x: 37 + 28 * extend, y: 39 };
        pose.handBack = { x: 18, y: 36 };
        break;
      case "ultimate":
        pose.shoulderFront.x += 3 * extend;
        pose.elbowFront = { x: 36 + 7 * extend, y: 43 - 14 * extend };
        pose.handFront = { x: 34 + 7 * extend, y: 45 - 29 * extend };
        pose.handBack = { x: 18, y: 37 };
        pose.head.y -= 3 * extend;
        break;
      case "kick":
      case "dragonStrike":
        pose.attackPart = "foot";
        pose.hipFront.x += 2 * extend;
        pose.kneeFront = { x: 31 + 4 * extend, y: 66 - 12 * extend };
        pose.ankleFront = { x: 35 + 18 * extend, y: 82 - 13 * extend };
        pose.footFront = { x: 38 + 21 * extend, y: 84 - 13 * extend };
        pose.kneeBack.y = 74;
        pose.handBack = { x: 20, y: 34 };
        pose.handFront = { x: 34, y: 33 };
        break;
      case "heavyKick":
      case "lightningKick":
        pose.attackPart = "foot";
        pose.hipFront.x += 4 * extend;
        pose.hipBack.x -= 2 * extend;
        pose.kneeFront = { x: 31 + 16 * extend, y: 63 - 13 * extend };
        pose.ankleFront = { x: 37 + 20 * extend, y: 70 - 17 * extend };
        pose.footFront = { x: 42 + 29 * extend, y: 72 - 17 * extend };
        pose.kneeBack = { x: 13, y: 75 };
        pose.handBack = { x: 19, y: 33 };
        pose.handFront = { x: 34, y: 30 };
        break;
      case "shadowRush":
        pose.attackPart = "foot";
        pose.hipFront.x += 3 * extend;
        pose.kneeFront = { x: 31 + 12 * extend, y: 69 - 6 * extend };
        pose.ankleFront = { x: 35 + 19 * extend, y: 78 - 8 * extend };
        pose.footFront = { x: 38 + 22 * extend, y: 80 - 8 * extend };
        pose.shoulderFront.x += 3 * Math.sin(t * 11);
        pose.handBack = { x: 18, y: 32 };
        pose.handFront = { x: 34, y: 30 };
        break;
      case "sweep":
        pose.attackPart = "foot";
        pose.torsoTop += 7 * extend;
        pose.torsoBottom += 8 * extend;
        pose.head.y += 7 * extend;
        pose.hipBack.y += 8 * extend;
        pose.hipFront.y += 8 * extend;
        pose.kneeFront = { x: 31 + 5 * extend, y: 78 };
        pose.ankleFront = { x: 38 + 27 * extend, y: 83 };
        pose.footFront = { x: 41 + 29 * extend, y: 85 };
        pose.kneeBack = { x: 14, y: 79 };
        pose.handBack = { x: 19, y: 38 };
        pose.handFront = { x: 34, y: 37 };
        break;
      case "jumpAttack":
        pose.attackPart = "foot";
        pose.kneeFront = { x: 31 + 5 * extend, y: 58 - 7 * extend };
        pose.ankleFront = { x: 38 + 23 * extend, y: 61 - 8 * extend };
        pose.footFront = { x: 41 + 26 * extend, y: 63 - 8 * extend };
        pose.kneeBack = { x: 13, y: 66 };
        pose.ankleBack = { x: 9, y: 74 };
        pose.footBack = { x: 7, y: 77 };
        pose.handBack = { x: 18, y: 32 };
        pose.handFront = { x: 33, y: 30 };
        break;
      case "special":
        if (fighter.characterId === "titan") {
          pose.attackPart = "ground";
          pose.torsoTop += 3 * extend;
          pose.head.y += 3 * extend;
          pose.handBack = { x: 9 - 5 * extend, y: 38 + 19 * extend };
          pose.elbowBack = { x: 12 - 4 * extend, y: 29 + 15 * extend };
          pose.handFront = { x: 36 + 6 * extend, y: 38 + 19 * extend };
          pose.elbowFront = { x: 35 + 4 * extend, y: 29 + 15 * extend };
          pose.kneeBack.y = 77;
          pose.kneeFront.y = 77;
        } else if (fighter.characterId === "viper") {
          pose.attackPart = "foot";
          pose.torsoTop += 3 * extend;
          pose.torsoBottom += 2 * extend;
          pose.kneeFront = { x: 30 + 8 * extend, y: 76 };
          pose.ankleFront = { x: 37 + 22 * extend, y: 81 };
          pose.footFront = { x: 40 + 25 * extend, y: 83 };
          pose.handBack = { x: 18, y: 37 };
          pose.handFront = { x: 32, y: 36 };
        } else if (fighter.characterId === "ryuen") {
          pose.attackPart = "hand";
          pose.shoulderFront.x += 3 * extend;
          pose.elbowFront = { x: 39 + 5 * extend, y: 25 - 8 * extend };
          pose.handFront = { x: 36 + 16 * extend, y: 31 - 17 * extend };
          pose.handBack = { x: 18, y: 36 };
        } else {
          pose.shoulderFront.x += 5 * extend;
          pose.elbowFront = { x: 41 + 7 * extend, y: 32 };
          pose.handFront = { x: 37 + (fighter.characterId === "blaze" ? 38 : 28) * extend, y: 35 };
          pose.handBack = { x: 19, y: 34 };
          if (fighter.characterId === "shadow") pose.torsoTop -= 2 * extend;
        }
        break;
      case "spiritBlast":
        pose.attackPart = "hand";
        if (t < spec.startup) {
          pose.handBack = { x: 19 + 6 * extend, y: 37 };
          pose.handFront = { x: 25 + 6 * extend, y: 37 };
          pose.elbowBack = { x: 11 + 12 * extend, y: 39 };
          pose.elbowFront = { x: 35 - 4 * extend, y: 39 };
        } else {
          pose.handBack = { x: 20 + 20 * extend, y: 36 };
          pose.handFront = { x: 34 + 25 * extend, y: 36 };
          pose.elbowBack = { x: 16 + 5 * extend, y: 35 };
          pose.elbowFront = { x: 39 + 4 * extend, y: 35 };
        }
        break;
    }

    if (fighter.attack === "special" && fighter.characterId === "titan") pose.attackPart = "ground";
    if (fighter.attack === "special" && fighter.characterId === "shadow") pose.attackPart = "hand";
    if (fighter.attack === "special" && fighter.characterId === "blaze") pose.attackPart = "hand";
    pose.extension = extend;
    pose.phase = t < spec.startup ? "startup" : t < spec.startup + spec.active ? "active" : "recovery";
  } else {
    pose.extension = 0;
    pose.phase = "idle";
  }

  if (pose.state === "victory") {
    pose.handBack = { x: 12, y: 15 };
    pose.handFront = { x: 35, y: 12 };
    pose.elbowBack = { x: 10, y: 25 };
    pose.elbowFront = { x: 37, y: 24 };
  } else if (pose.state === "defeat") {
    pose.head = { x: 39, y: 76 };
    pose.neck = { x: 33, y: 72 };
    pose.shoulderBack = { x: 26, y: 69 };
    pose.shoulderFront = { x: 36, y: 72 };
    pose.hipBack = { x: 16, y: 78 };
    pose.hipFront = { x: 26, y: 79 };
    pose.kneeBack = { x: 12, y: 84 };
    pose.kneeFront = { x: 37, y: 83 };
    pose.ankleBack = { x: 7, y: 85 };
    pose.ankleFront = { x: 43, y: 85 };
    pose.footBack = { x: 4, y: 86 };
    pose.footFront = { x: 45, y: 86 };
  }
  constrainArm(pose, "Back", -1);
  constrainArm(pose, "Front", 1);
  constrainLeg(pose, "Back", -1);
  constrainLeg(pose, "Front", 1);
  return pose;
}

export function getAttackPoint(fighter) {
  const pose = getFighterPose(fighter);
  if (pose.attackPart === "foot") return pose.footFront;
  if (pose.attackPart === "ground") return { x: fighter.facing > 0 ? fighter.width + 58 : -14, y: 82 };
  return pose.handFront;
}

export function getAttackHitbox(fighter) {
  if (!attackIsActive(fighter) || fighter.attackHit) return null;
  if (fighter.attack === "spiritBlast") return null;
  const pose = getFighterPose(fighter);
  if (fighter.attack === "special" && fighter.characterId === "titan") {
    return {
      x: fighter.facing > 0 ? fighter.x + fighter.width - 4 : fighter.x - 68,
      y: fighter.y + 74,
      width: 72,
      height: 16,
    };
  }
  if (fighter.attack === "special" && fighter.characterId === "viper") {
    return {
      x: fighter.facing > 0 ? fighter.x + fighter.width - 6 : fighter.x - 56,
      y: fighter.y + 61,
      width: 62,
      height: 22,
    };
  }
  if (fighter.attack === "special" && fighter.characterId === "ryuen") {
    return {
      x: fighter.facing > 0 ? fighter.x + fighter.width - 3 : fighter.x - 45,
      y: fighter.y + 16,
      width: 48,
      height: 64,
    };
  }
  const point = getAttackPoint(fighter);
  const worldX = fighter.x + (fighter.facing > 0 ? point.x : fighter.width - point.x);
  const width = pose.attackPart === "foot" ? 22 : 18;
  const height = pose.attackPart === "foot" ? 14 : 16;
  return {
    x: worldX - width / 2,
    y: fighter.y + point.y - height / 2,
    width,
    height,
  };
}

export function getPushbox(fighter) {
  return {
    x: fighter.x + 4,
    y: fighter.y + 8,
    width: fighter.width - 8,
    height: fighter.height - 8,
  };
}

export function getHurtbox(fighter) {
  const top = fighter.crouching && fighter.grounded ? 22 : 8;
  return {
    x: fighter.x + 5,
    y: fighter.y + top,
    width: fighter.width - 10,
    height: fighter.height - top - 7,
  };
}

function overlaps(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function resolvePushboxes(first, second, worldWidth) {
  if (first.health <= 0 || second.health <= 0) return;
  const firstIsLeft = first.x + first.width / 2 <= second.x + second.width / 2;
  const left = firstIsLeft ? first : second;
  const right = firstIsLeft ? second : first;
  const leftBox = getPushbox(left);
  const rightBox = getPushbox(right);
  if (!overlaps(leftBox, rightBox)) return;
  const overlap = Math.min(leftBox.x + leftBox.width, rightBox.x + rightBox.width) - Math.max(leftBox.x, rightBox.x);
  if (overlap <= 0) return;

  const leftX = left.x - overlap / 2;
  const rightX = right.x + overlap / 2;
  if (leftX < 0) {
    left.x = 0;
    right.x = left.width - 8;
  } else if (rightX + right.width > worldWidth) {
    right.x = worldWidth - right.width;
    left.x = right.x - left.width + 8;
  } else {
    left.x = leftX;
    right.x = rightX;
  }
  if (left.vx > 0) left.vx = 0;
  if (right.vx < 0) right.vx = 0;
  left.facing = 1;
  right.facing = -1;
}

function getHitIntent(attacker, target, match) {
  if (attacker.health <= 0 || target.health <= 0 || target.spawnProtection > 0) return null;
  if (!match.friendlyFire && attacker.team === target.team) return null;
  const box = getAttackHitbox(attacker);
  if (!box || !overlaps(box, getHurtbox(target))) return null;
  const kind = attacker.attack;
  const spec = ATTACKS[kind];
  const point = getAttackPoint(attacker);
  return {
    attacker,
    target,
    kind,
    spec,
    point: {
      x: attacker.x + (attacker.facing > 0 ? point.x : attacker.width - point.x),
      y: attacker.y + point.y,
    },
    targetBlocking: target.blocking,
    targetFacing: target.facing,
  };
}

function applyHit(intent, match) {
  const { attacker, target, kind, spec, point, targetBlocking, targetFacing } = intent;
  const comboScale = Math.max(0.55, 1 - Math.max(0, attacker.comboHits - 1) * 0.08);
  let damage = Math.max(1, Math.round((spec.damage + attacker.damageBonus) * comboScale));
  const blocked = targetBlocking && targetFacing === -attacker.facing;
  if (blocked) {
    damage = Math.max(1, Math.floor(damage / 4));
    target.vx = attacker.facing * 65;
  } else {
    damage = Math.max(1, Math.round(damage * (1 - target.damageReduction)));
    target.vx = attacker.facing * spec.knockback;
    target.hitstun = kind === "special" && attacker.characterId === "viper" ? 0.3 : 0.24;
    target.blocking = false;
    if (kind === "special" && attacker.characterId === "ryuen") {
      target.vy = -185;
      target.grounded = false;
      target.currentPlatformId = null;
    }
  }
  const wasAlive = target.health > 0;
  target.health = Math.max(0, target.health - damage);
  target.lastDamage = {
    attackerSeat: attacker.seat,
    attack: kind,
    point,
  };
  setEnergy(attacker, getEnergy(attacker) + Math.max(8, damage * 2));
  if (wasAlive && target.health <= 0 && match.matchMode === "team-deathmatch") {
    target.respawnTimer = match.respawnDelay;
    match.teamScores[attacker.team] += 1;
  }
  attacker.attackHit = true;
  attacker.hitSerial += 1;
  attacker.lastHit = {
    attack: kind,
    point,
  };
  recordAudioEvent(match, blocked ? "block" : "hit", attacker.seat, point.x, point.y, {
    attack: kind,
    targetSeat: target.seat,
    damage,
  });
  target.attack = null;
  attacker.comboHits += 1;
  attacker.comboTimer = 1.1;
  if (wasAlive && target.health <= 0) {
    recordAudioEvent(match, "knockout", attacker.seat, target.x + target.width / 2, target.y + target.height / 2, {
      targetSeat: target.seat,
    });
  }
}

function launchProjectiles(match) {
  let pool = projectilePools.get(match);
  if (!pool) {
    pool = [];
    projectilePools.set(match, pool);
  }
  for (const fighter of match.fighters) {
    const spec = ATTACKS.spiritBlast;
    if (fighter.health <= 0 || fighter.attack !== "spiritBlast" ||
        fighter.projectileLaunched || fighter.attackElapsed < spec.startup) continue;
    fighter.projectileLaunched = true;
    const point = getAttackPoint(fighter);
    const worldX = fighter.x + (fighter.facing > 0 ? point.x : fighter.width - point.x);
    const projectile = pool.pop() ?? {};
    Object.assign(projectile, {
      id: `${match.roundId}:${fighter.seat}:${fighter.attackSerial}`,
      owner: fighter.seat,
      x: worldX + fighter.facing * 9,
      y: fighter.y + point.y,
      vx: fighter.facing * 460,
      radius: 11,
      damage: spec.damage,
      knockback: spec.knockback,
      life: 1.8,
    });
    match.projectiles.push(projectile);
    recordAudioEvent(match, "projectile-launch", fighter.seat, worldX, fighter.y + point.y, {
      attack: "spiritBlast",
    });
  }
}

function updateProjectiles(match, dt) {
  launchProjectiles(match);
  let pool = projectilePools.get(match);
  if (!pool) {
    pool = [];
    projectilePools.set(match, pool);
  }
  const projectiles = match.projectiles ?? [];
  let activeCount = 0;
  for (let index = 0; index < projectiles.length; index += 1) {
    const projectile = projectiles[index];
    projectile.life -= dt;
    projectile.x += projectile.vx * dt;
    const world = match.world ?? WORLD;
    if (projectile.life <= 0 || projectile.x < -projectile.radius || projectile.x > world.width + projectile.radius) {
      if (pool.length < 64) pool.push(projectile);
      continue;
    }
    const attacker = match.fighters.find((fighter) => fighter.seat === projectile.owner);
    if (!attacker) {
      if (pool.length < 64) pool.push(projectile);
      continue;
    }
    const target = match.fighters.find((fighter) => {
      if (fighter.health <= 0 || fighter.spawnProtection > 0 || fighter.playerId === attacker.playerId) return false;
      if (!match.friendlyFire && fighter.team === attacker.team) return false;
      const hurtbox = getHurtbox(fighter);
      const closestX = clamp(projectile.x, hurtbox.x, hurtbox.x + hurtbox.width);
      const closestY = clamp(projectile.y, hurtbox.y, hurtbox.y + hurtbox.height);
      return (projectile.x - closestX) ** 2 + (projectile.y - closestY) ** 2 <= projectile.radius ** 2;
    });
    if (target) {
      applyHit({
        attacker,
        target,
        kind: "spiritBlast",
        spec: { ...ATTACKS.spiritBlast, damage: projectile.damage, knockback: projectile.knockback },
        point: { x: projectile.x, y: projectile.y },
        targetBlocking: target.blocking,
        targetFacing: target.facing,
      }, match);
      recordAudioEvent(match, "projectile-impact", projectile.owner, projectile.x, projectile.y, {
        targetSeat: target.seat,
      });
      if (pool.length < 64) pool.push(projectile);
      continue;
    }
    projectiles[activeCount] = projectile;
    activeCount += 1;
  }
  projectiles.length = activeCount;
  match.projectiles = projectiles;
}

const projectilePools = new WeakMap();
const matchWorkspaces = new WeakMap();

export function chooseAiInput(fighter, opponent, difficulty = "NORMAL") {
  const distance = Math.abs((opponent.x + opponent.width / 2) - (fighter.x + fighter.width / 2));
  const input = {};
  const towards = opponent.x < fighter.x ? "left" : "right";
  if (distance > 84) input[towards] = true;
  if (distance < 45 && Math.random() < (difficulty === "HARD" ? 0.33 : 0.15)) input.block = true;
  if (distance < 104 && !fighter.attack && fighter.attackCooldown <= 0) {
    const attacks = difficulty === "HARD" ? ["lightPunch", "kick", "heavyPunch", "special"] : ["lightPunch", "kick", "heavyPunch"];
    if (fighter.ultimateEnergy >= 40 && difficulty === "HARD") attacks.push("spiritBlast");
    if (fighter.ultimateEnergy >= 100 && difficulty === "HARD") attacks.push("ultimate");
    const selected = attacks[Math.floor(Math.random() * attacks.length)];
    input[selected] = true;
  }
  return input;
}

function updateRespawns(match, dt, world) {
  if (match.matchMode !== "team-deathmatch") return;
  for (const fighter of match.fighters) {
    if (fighter.health > 0) continue;
    fighter.respawnTimer = Math.max(0, fighter.respawnTimer - dt);
    if (fighter.respawnTimer > 0) continue;
    fighter.health = 100;
    fighter.energy = Math.max(getEnergy(fighter), 50);
    fighter.ultimateEnergy = fighter.energy;
    fighter.x = fighter.spawnX;
    fighter.y = world.ground - fighter.height;
    fighter.vx = 0;
    fighter.vy = 0;
    fighter.grounded = true;
    fighter.currentPlatformId = null;
    fighter.dropThroughPlatformId = null;
    fighter.attack = null;
    fighter.hitstun = 0;
    fighter.spawnProtection = 1.5;
    fighter.resultState = null;
  }
}

function getTeamHealth(match, team) {
  return match.fighters
    .filter((fighter) => fighter.team === team)
    .reduce((total, fighter) => total + fighter.health, 0);
}

export function stepMatch(match, inputA = {}, inputB = {}, dt = 1 / 60) {
  if (!match || match.status !== "fight" || !Array.isArray(match.fighters)) return match;
  const world = match.world ?? WORLD;
  const inputs = Array.isArray(inputA) ? inputA : null;
  match.audioEvents ??= [];
  match.audioStepTimers ??= {};
  let workspace = matchWorkspaces.get(match);
  if (!workspace) {
    workspace = { previousFighters: [], hits: [] };
    matchWorkspaces.set(match, workspace);
  }
  const { previousFighters, hits } = workspace;
  previousFighters.length = match.fighters.length;
  hits.length = 0;
  for (let index = 0; index < match.fighters.length; index += 1) {
    const fighter = match.fighters[index];
    const previous = previousFighters[index] ?? (previousFighters[index] = {});
    previous.x = fighter.x;
    previous.y = fighter.y;
    previous.attackSerial = fighter.attackSerial;
    previous.grounded = fighter.grounded;
    previous.dashTimer = fighter.dashTimer;
  }
  for (let index = 0; index < match.fighters.length; index += 1) {
    const fighter = match.fighters[index];
    const input = inputs ? inputs[index] ?? {} : index === 0 ? inputA : inputB;
    updateFighter(fighter, findNearestOpponent(fighter, match.fighters, match.friendlyFire), input, dt, world, match.platforms ?? []);
    const previous = previousFighters[index];
    if (fighter.attackSerial > previous.attackSerial && fighter.attack) {
      recordAudioEvent(match, "attack", fighter.seat, fighter.x + fighter.width / 2, fighter.y + fighter.height / 2, {
        attack: fighter.attack,
      });
    }
    if (previous.grounded && !fighter.grounded && fighter.vy < 0) {
      recordAudioEvent(match, "jump", fighter.seat, fighter.x + fighter.width / 2, fighter.y + fighter.height, {});
    } else if (!previous.grounded && fighter.grounded) {
      recordAudioEvent(match, "land", fighter.seat, fighter.x + fighter.width / 2, fighter.y + fighter.height, {});
    }
    if (!fighter.attack && fighter.dashTimer > previous.dashTimer) {
      recordAudioEvent(match, "dash", fighter.seat, fighter.x + fighter.width / 2, fighter.y + fighter.height / 2, {});
    }
    if (fighter.health > 0 && fighter.grounded && !fighter.attack &&
        Math.abs(fighter.x - previous.x) > 1) {
      const stepTimer = (match.audioStepTimers[fighter.seat] ?? 0) - dt;
      if (stepTimer <= 0) {
        recordAudioEvent(match, "footstep", fighter.seat, fighter.x + fighter.width / 2, fighter.y + fighter.height, {});
        match.audioStepTimers[fighter.seat] = 0.34;
      } else {
        match.audioStepTimers[fighter.seat] = stepTimer;
      }
    } else {
      match.audioStepTimers[fighter.seat] = 0;
    }
  }
  for (let first = 0; first < match.fighters.length; first += 1) {
    for (let second = first + 1; second < match.fighters.length; second += 1) {
      resolvePushboxes(match.fighters[first], match.fighters[second], world.width);
    }
  }
  for (const attacker of match.fighters) {
    if (attacker.health <= 0) continue;
    let nearestIntent = null;
    let nearestDistance = Infinity;
    for (const target of match.fighters) {
      if (target === attacker || (!match.friendlyFire && target.team === attacker.team)) continue;
      const intent = getHitIntent(attacker, target, match);
      const distance = Math.abs(target.x - attacker.x);
      if (intent && distance < nearestDistance) {
        nearestIntent = intent;
        nearestDistance = distance;
      }
    }
    if (nearestIntent) hits.push(nearestIntent);
  }
  for (const hit of hits) applyHit(hit, match);
  updateRespawns(match, dt, world);
  updateProjectiles(match, dt);
  match.elapsed += dt;
  match.revision += 1;
  match.timer = Math.max(0, match.timer - dt);
  const livingTeams = [...new Set(match.fighters.filter((fighter) => fighter.health > 0).map((fighter) => fighter.team))];
  const roundComplete = match.matchMode === "team-deathmatch"
    ? match.timer <= 0
    : livingTeams.length <= 1 || match.timer <= 0;
  if (roundComplete) {
    let winnerTeam = livingTeams.length === 1 ? livingTeams[0] : null;
    if (winnerTeam === null) {
      const redScore = match.teamScores.red;
      const blueScore = match.teamScores.blue;
      if (redScore !== blueScore) winnerTeam = redScore > blueScore ? "red" : "blue";
      else {
        const redHealth = getTeamHealth(match, "red");
        const blueHealth = getTeamHealth(match, "blue");
        winnerTeam = redHealth === blueHealth ? null : redHealth > blueHealth ? "red" : "blue";
      }
    }
    match.status = "finished";
    match.winnerTeam = winnerTeam;
    match.winner = winnerTeam === null ? null : match.fighters.find((fighter) => fighter.team === winnerTeam)?.seat ?? null;
    for (const fighter of match.fighters) fighter.resultState = fighter.team === winnerTeam ? "victory" : "defeat";
    match.projectiles = [];
    recordAudioEvent(match, "match-end", match.winner ?? match.fighters[0]?.seat ?? 0, world.width / 2, world.ground, {
      winnerTeam,
    });
  }
  return match;
}
