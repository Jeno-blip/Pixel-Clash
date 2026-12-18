import { randomInt } from "node:crypto";

export const REACTION_PALETTE = [
  { color: "#f45b69", symbol: "▲" },
  { color: "#42c8e8", symbol: "●" },
  { color: "#ffd166", symbol: "■" },
  { color: "#9b7dea", symbol: "◆" },
  { color: "#55d69e", symbol: "✚" },
  { color: "#ff914d", symbol: "★" },
  { color: "#f06bc2", symbol: "✿" },
  { color: "#8bd450", symbol: "⬟" },
  { color: "#6d8cff", symbol: "⬢" },
  { color: "#d6a86a", symbol: "☾" },
  { color: "#e7edf5", symbol: "✦" },
  { color: "#d977ef", symbol: "⬡" },
];

export const WORD_PAIRS = [
  { category: "Food", words: ["Apple", "Pear"] },
  { category: "Food", words: ["Coffee", "Tea"] },
  { category: "Food", words: ["Pizza", "Burger"] },
  { category: "Food", words: ["Pancake", "Waffle"] },
  { category: "Food", words: ["Lemon", "Lime"] },
  { category: "Food", words: ["Cereal", "Granola"] },
  { category: "Food", words: ["Noodles", "Spaghetti"] },
  { category: "Food", words: ["Chocolate", "Candy"] },
  { category: "Animals", words: ["Cat", "Dog"] },
  { category: "Animals", words: ["Dolphin", "Shark"] },
  { category: "Animals", words: ["Owl", "Eagle"] },
  { category: "Animals", words: ["Turtle", "Tortoise"] },
  { category: "Animals", words: ["Rabbit", "Hare"] },
  { category: "Animals", words: ["Frog", "Toad"] },
  { category: "Animals", words: ["Seal", "Sea Lion"] },
  { category: "Technology", words: ["Laptop", "Desktop"] },
  { category: "Technology", words: ["Headphones", "Speakers"] },
  { category: "Technology", words: ["Camera", "Camcorder"] },
  { category: "Technology", words: ["Tablet", "E-reader"] },
  { category: "Technology", words: ["Smartphone", "Landline"] },
  { category: "Technology", words: ["Printer", "Scanner"] },
  { category: "Places", words: ["Beach", "Swimming Pool"] },
  { category: "Places", words: ["School", "University"] },
  { category: "Places", words: ["Library", "Bookstore"] },
  { category: "Places", words: ["Hotel", "Resort"] },
  { category: "Places", words: ["Museum", "Art Gallery"] },
  { category: "Places", words: ["Farm", "Ranch"] },
  { category: "Nature", words: ["Rain", "Snow"] },
  { category: "Nature", words: ["Mountain", "Volcano"] },
  { category: "Nature", words: ["River", "Lake"] },
  { category: "Nature", words: ["Thunder", "Lightning"] },
  { category: "Nature", words: ["Forest", "Jungle"] },
  { category: "Nature", words: ["Desert", "Savanna"] },
  { category: "Entertainment", words: ["Movie", "TV Show"] },
  { category: "Entertainment", words: ["Guitar", "Piano"] },
  { category: "Entertainment", words: ["Podcast", "Radio Show"] },
  { category: "Entertainment", words: ["Cartoon", "Anime"] },
  { category: "Entertainment", words: ["Board Game", "Card Game"] },
  { category: "Everyday Objects", words: ["Pillow", "Blanket"] },
  { category: "Everyday Objects", words: ["Spoon", "Fork"] },
  { category: "Everyday Objects", words: ["Watch", "Clock"] },
  { category: "Everyday Objects", words: ["Umbrella", "Raincoat"] },
  { category: "Everyday Objects", words: ["Suitcase", "Backpack"] },
  { category: "Everyday Objects", words: ["Mug", "Glass"] },
  { category: "Everyday Objects", words: ["Broom", "Mop"] },
];

export const WORD_CATEGORIES = ["Food", "Animals", "Technology", "Places", "Nature", "Entertainment", "Everyday Objects"];

function secureShuffle(values) {
  const shuffled = [...values];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swap = randomInt(index + 1);
    [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
  }
  return shuffled;
}

export function getReactionBoardDimensions(playerCount, mode = "auto") {
  const automatic = playerCount <= 2 ? [6, 8]
    : playerCount <= 4 ? [8, 10]
      : playerCount <= 6 ? [10, 12]
        : playerCount <= 8 ? [12, 14]
          : playerCount <= 10 ? [14, 16] : [16, 18];
  const dimensions = {
    small: [6, 8],
    medium: [10, 12],
    large: [16, 18],
  };
  const [rows, columns] = mode === "auto" ? automatic : dimensions[mode] ?? automatic;
  return { rows, columns };
}

function reactionNeighbors(row, column, rows, columns) {
  const neighbors = [];
  if (row > 0) neighbors.push((row - 1) * columns + column);
  if (row < rows - 1) neighbors.push((row + 1) * columns + column);
  if (column > 0) neighbors.push(row * columns + column - 1);
  if (column < columns - 1) neighbors.push(row * columns + column + 1);
  return neighbors;
}

export function reactionCapacity(row, column, rows, columns) {
  return reactionNeighbors(row, column, rows, columns).length;
}

export function createReactionGame(players, boardSize = "auto", turnSeconds = 60, now = Date.now()) {
  const { rows, columns } = getReactionBoardDimensions(players.length, boardSize);
  const colors = secureShuffle(REACTION_PALETTE).slice(0, players.length);
  const turnOrder = secureShuffle(players.map((player) => player.playerId));
  const gamePlayers = players.map((player) => {
    const palette = colors.pop();
    return {
      playerId: player.playerId,
      name: player.name,
      connected: player.connected,
      color: palette.color,
      symbol: palette.symbol,
      eliminated: false,
      hasPlaced: false,
    };
  });
  const playersById = new Map(gamePlayers.map((player) => [player.playerId, player]));
  const orderedIds = turnOrder.filter((id) => playersById.has(id));
  const cells = Array.from({ length: rows * columns }, () => ({ ownerId: null, orbs: 0 }));
  return {
    status: "playing",
    gameType: "reaction",
    rows,
    columns,
    cells,
    players: gamePlayers,
    turnOrder: orderedIds,
    turnIndex: 0,
    turnPlayerId: orderedIds[0],
    turnSeconds,
    turnDeadline: now + turnSeconds * 1000,
    firstPlacementComplete: false,
    moveNumber: 0,
    winnerPlayerId: null,
    revision: 1,
  };
}

export function applyReactionMove(game, playerId, row, column, now = Date.now()) {
  if (game.status !== "playing") return { ok: false, error: "This match is not active." };
  if (playerId !== game.turnPlayerId) return { ok: false, error: "It is not your turn." };
  if (!Number.isInteger(row) || !Number.isInteger(column) || row < 0 || column < 0 || row >= game.rows || column >= game.columns) {
    return { ok: false, error: "Choose a cell on the board." };
  }
  const player = game.players.find((entry) => entry.playerId === playerId);
  if (!player || player.eliminated || !player.connected) return { ok: false, error: "You are not an active player." };
  const cells = game.cells.map((cell) => ({ ...cell }));
  const initialCells = cells.map((cell) => ({ ...cell }));
  const index = row * game.columns + column;
  const selected = cells[index];
  if (selected.ownerId && selected.ownerId !== playerId) return { ok: false, error: "You cannot place an orb on an opponent's cell." };
  selected.ownerId = playerId;
  selected.orbs += 1;
  const reactionEvents = [{
    type: "place",
    byPlayerId: playerId,
    index,
    row,
    column,
  }];
  const queue = [index];
  const seenStateQueuePairs = new Set();
  let explosions = 0;
  while (queue.length) {
    const currentIndex = queue.shift();
    const currentRow = Math.floor(currentIndex / game.columns);
    const currentColumn = currentIndex % game.columns;
    const cell = cells[currentIndex];
    const capacity = reactionCapacity(currentRow, currentColumn, game.rows, game.columns);
    if (cell.orbs < capacity) continue;
    const stateSignature = cells.map((entry) => `${entry.ownerId ?? "-"}:${entry.orbs}`).join("|");
    const queueSignature = [...queue].sort((a, b) => a - b).join(",");
    const cycleKey = `${stateSignature}|${queueSignature}|${currentIndex}`;
    if (seenStateQueuePairs.has(cycleKey)) {
      return { ok: false, error: "The chain reaction entered a non-terminating configuration." };
    }
    seenStateQueuePairs.add(cycleKey);
    explosions += 1;
    const neighbors = reactionNeighbors(currentRow, currentColumn, game.rows, game.columns);
    const beforeOrbs = cell.orbs;
    cell.orbs -= capacity;
    if (cell.orbs === 0) cell.ownerId = null;
    else cell.ownerId = playerId;
    reactionEvents.push({
      type: "explode",
      byPlayerId: playerId,
      index: currentIndex,
      row: currentRow,
      column: currentColumn,
      beforeOrbs,
      remainingOrbs: cell.orbs,
      capacity,
    });
    for (const neighborIndex of neighbors) {
      const neighbor = cells[neighborIndex];
      const previousOwnerId = neighbor.ownerId;
      neighbor.ownerId = playerId;
      neighbor.orbs += 1;
      reactionEvents.push({
        type: "capture",
        byPlayerId: playerId,
        sourceIndex: currentIndex,
        index: neighborIndex,
        row: Math.floor(neighborIndex / game.columns),
        column: neighborIndex % game.columns,
        previousOwnerId,
        orbs: neighbor.orbs,
        capacity: reactionCapacity(
          Math.floor(neighborIndex / game.columns),
          neighborIndex % game.columns,
          game.rows,
          game.columns,
        ),
      });
      const neighborRow = Math.floor(neighborIndex / game.columns);
      const neighborColumn = neighborIndex % game.columns;
      if (neighbor.orbs >= reactionCapacity(neighborRow, neighborColumn, game.rows, game.columns)) {
        queue.push(neighborIndex);
      }
    }
    if (cell.orbs >= capacity) queue.push(currentIndex);
  }

  const players = game.players.map((entry) => ({ ...entry }));
  const movingPlayer = players.find((entry) => entry.playerId === playerId);
  movingPlayer.hasPlaced = true;
  const firstPlacementComplete = players.filter((entry) => !entry.eliminated).every((entry) => entry.hasPlaced);
  if (firstPlacementComplete) {
    for (const entry of players) {
      if (!entry.eliminated && !cells.some((cell) => cell.ownerId === entry.playerId && cell.orbs > 0)) entry.eliminated = true;
    }
  }
  const alive = players.filter((entry) => !entry.eliminated);
  const next = {
    ...game,
    cells,
    players,
    firstPlacementComplete,
    moveNumber: game.moveNumber + 1,
    revision: game.revision + 1,
    reactionEvents,
    initialCells,
    lastMove: { byPlayerId: playerId, row, column, explosions },
  };
  if (firstPlacementComplete && alive.length <= 1) {
    next.status = "finished";
    next.winnerPlayerId = alive[0]?.playerId ?? null;
    next.turnPlayerId = null;
    next.turnDeadline = 0;
    return { ok: true, game: next };
  }

  const orderLength = next.turnOrder.length;
  for (let offset = 1; offset <= orderLength; offset += 1) {
    const nextIndex = (game.turnIndex + offset) % orderLength;
    const nextId = next.turnOrder[nextIndex];
    const nextPlayer = players.find((entry) => entry.playerId === nextId);
    if (nextPlayer && !nextPlayer.eliminated && nextPlayer.connected) {
      next.turnIndex = nextIndex;
      next.turnPlayerId = nextId;
      next.turnDeadline = now + next.turnSeconds * 1000;
      return { ok: true, game: next };
    }
  }
  next.status = "finished";
  next.winnerPlayerId = null;
  next.turnPlayerId = null;
  next.turnDeadline = 0;
  return { ok: true, game: next };
}

export function advanceReactionTurn(game, now = Date.now()) {
  if (game.status !== "playing") return game;
  const orderLength = game.turnOrder.length;
  for (let offset = 1; offset <= orderLength; offset += 1) {
    const nextIndex = (game.turnIndex + offset) % orderLength;
    const player = game.players.find((entry) => entry.playerId === game.turnOrder[nextIndex]);
    if (player && !player.eliminated && player.connected) {
      return { ...game, turnIndex: nextIndex, turnPlayerId: player.playerId, turnDeadline: now + game.turnSeconds * 1000, revision: game.revision + 1 };
    }
  }
  return { ...game, status: "finished", turnPlayerId: null, turnDeadline: 0, winnerPlayerId: null, revision: game.revision + 1 };
}

export const TANK_WIDTH = 1200;
export const TANK_HEIGHT = 700;

export const TANK_WEAPONS = {
  cannon: { name: "Standard Cannon", damage: 20, cooldown: 800, speed: 520, radius: 4, lifetime: 1800 },
  rapid: { name: "Rapid Fire", damage: 8, cooldown: 200, speed: 610, radius: 3, lifetime: 1500 },
  heavy: { name: "Heavy Shell", damage: 40, cooldown: 2000, speed: 410, radius: 7, lifetime: 2200 },
  explosive: { name: "Explosive Shell", damage: 25, cooldown: 3000, speed: 360, radius: 9, lifetime: 2200, blastRadius: 82 },
};

const TANK_MAPS = {
  desert: [
    { x: 260, y: 230, width: 90, height: 42 }, { x: 850, y: 420, width: 110, height: 46 },
    { x: 520, y: 310, width: 70, height: 120 }, { x: 1050, y: 160, width: 65, height: 65 },
  ],
  neon: [
    { x: 220, y: 170, width: 180, height: 55 }, { x: 800, y: 170, width: 180, height: 55 },
    { x: 220, y: 475, width: 180, height: 55 }, { x: 800, y: 475, width: 180, height: 55 },
    { x: 530, y: 290, width: 140, height: 120 },
  ],
  forest: [
    { x: 190, y: 120, width: 70, height: 150 }, { x: 940, y: 430, width: 70, height: 150 },
    { x: 430, y: 420, width: 100, height: 70 }, { x: 700, y: 210, width: 100, height: 70 },
  ],
  snow: [
    { x: 300, y: 270, width: 90, height: 160 }, { x: 810, y: 270, width: 90, height: 160 },
    { x: 540, y: 130, width: 120, height: 70 }, { x: 540, y: 500, width: 120, height: 70 },
  ],
  volcanic: [
    { x: 180, y: 300, width: 150, height: 55 }, { x: 870, y: 300, width: 150, height: 55 },
    { x: 525, y: 170, width: 150, height: 55 }, { x: 525, y: 475, width: 150, height: 55 },
  ],
};

function tankPointInObstacle(x, y, radius, obstacles) {
  return obstacles.some((obstacle) =>
    x + radius > obstacle.x && x - radius < obstacle.x + obstacle.width &&
    y + radius > obstacle.y && y - radius < obstacle.y + obstacle.height);
}

function randomTankSpawn(obstacles, tanks, team, mode) {
  for (let attempt = 0; attempt < 500; attempt += 1) {
    let x;
    let y;
    if (mode === "team") {
      x = team === "red"
        ? 80 + randomInt(260)
        : 860 + randomInt(260);
      y = 80 + randomInt(TANK_HEIGHT - 160);
    } else {
      x = 60 + randomInt(TANK_WIDTH - 120);
      y = 60 + randomInt(TANK_HEIGHT - 120);
    }
    if (tankPointInObstacle(x, y, 25, obstacles)) continue;
    if (tanks.some((tank) => Math.hypot(tank.x - x, tank.y - y) < 170)) continue;
    return { x, y };
  }
  return { x: 60 + randomInt(TANK_WIDTH - 120), y: 60 + randomInt(TANK_HEIGHT - 120) };
}

export function createTankGame(players, settings = {}, now = Date.now()) {
  const mapId = TANK_MAPS[settings.mapId] ? settings.mapId : "desert";
  const mode = ["free", "team", "practice"].includes(settings.mode) ? settings.mode : "free";
  const obstacles = TANK_MAPS[mapId].map((obstacle) => ({ ...obstacle }));
  const tanks = [];
  const shuffled = secureShuffle(players.map((player) => player.playerId));
  for (let index = 0; index < shuffled.length; index += 1) {
    const playerId = shuffled[index];
    const player = players.find((entry) => entry.playerId === playerId);
    const team = mode === "team" ? (index % 2 === 0 ? "red" : "blue") : "none";
    const spawn = randomTankSpawn(obstacles, tanks, team, mode);
    tanks.push({
      playerId,
      name: player.name,
      team,
      x: spawn.x,
      y: spawn.y,
      angle: mode === "team" && team === "blue" ? Math.PI : 0,
      turretAngle: mode === "team" && team === "blue" ? Math.PI : 0,
      hp: 100,
      alive: true,
      respawnAt: 0,
      kills: 0,
      deaths: 0,
      damageDealt: 0,
      weapon: "cannon",
      lastShotAt: 0,
      input: { forward: 0, turn: 0, aimAngle: null, shoot: false, secondary: false, boost: false, seq: 0 },
    });
  }
  return {
    status: "playing",
    gameType: "tank",
    mode,
    mapId,
    friendlyFire: settings.friendlyFire === true,
    respawn: mode === "practice" ? true : settings.respawn === true,
    respawnSeconds: [2, 3, 5, 8].includes(settings.respawnSeconds) ? settings.respawnSeconds : 3,
    matchSeconds: [60, 120, 180, 300].includes(settings.matchSeconds) ? settings.matchSeconds : 180,
    startAt: now,
    endAt: now + ([60, 120, 180, 300].includes(settings.matchSeconds) ? settings.matchSeconds : 180) * 1000,
    obstacles,
    tanks,
    projectiles: [],
    effects: [],
    killFeed: [],
    teamScore: { red: 0, blue: 0 },
    winnerTeam: null,
    winnerPlayerId: null,
    winnerName: null,
    revision: 1,
  };
}

export function applyTankInput(game, playerId, input = {}) {
  if (game.status !== "playing") return { ok: false, error: "This match is not active." };
  const tank = game.tanks.find((entry) => entry.playerId === playerId);
  if (!tank || !tank.alive) return { ok: false, error: "Your tank is destroyed." };
  const seq = Number.isInteger(input.seq) ? input.seq : 0;
  if (seq < tank.input.seq) return { ok: false, error: "Stale tank input." };
  tank.input = {
    forward: typeof input.forward === "number" ? Math.max(-1, Math.min(1, input.forward)) : 0,
    turn: typeof input.turn === "number" ? Math.max(-1, Math.min(1, input.turn)) : 0,
    aimAngle: Number.isFinite(input.aimAngle) ? input.aimAngle : tank.turretAngle,
    shoot: input.shoot === true,
    secondary: input.secondary === true,
    boost: input.boost === true,
    seq,
  };
  return { ok: true };
}

export function shootTank(game, playerId, aimAngle, weapon, now = Date.now()) {
  if (game.status !== "playing") return { ok: false, error: "This match is not active." };
  const tank = game.tanks.find((entry) => entry.playerId === playerId);
  if (!tank || !tank.alive) return { ok: false, error: "Your tank is destroyed." };
  const selected = Object.prototype.hasOwnProperty.call(TANK_WEAPONS, weapon) ? weapon : "cannon";
  const config = TANK_WEAPONS[selected];
  if (now - tank.lastShotAt < config.cooldown) return { ok: false, error: "Weapon is cooling down." };
  const angle = Number.isFinite(aimAngle) ? aimAngle : tank.turretAngle;
  tank.turretAngle = angle;
  tank.weapon = selected;
  tank.lastShotAt = now;
  const muzzleDistance = 31;
  const id = `${tank.playerId}-${now}-${game.projectiles.length}-${randomInt(100000)}`;
  const x = tank.x + Math.cos(angle) * muzzleDistance;
  const y = tank.y + Math.sin(angle) * muzzleDistance;
  game.projectiles.push({
    id,
    ownerId: tank.playerId,
    team: tank.team,
    weapon: selected,
    x,
    y,
    vx: Math.cos(angle) * config.speed,
    vy: Math.sin(angle) * config.speed,
    radius: config.radius,
    damage: config.damage,
    blastRadius: config.blastRadius ?? 0,
    remaining: config.lifetime,
  });
  tank.input.shoot = false;
  game.effects.push({ type: "muzzle", x, y, angle, createdAt: now });
  game.revision += 1;
  return { ok: true };
}

function resolveTankExplosion(game, projectile, now) {
  if (!projectile.blastRadius) return;
  for (const target of game.tanks) {
    if (!target.alive) continue;
    if (target.team !== "none" && projectile.team !== "none" &&
        target.team === projectile.team && !game.friendlyFire) continue;
    const distance = Math.hypot(target.x - projectile.x, target.y - projectile.y);
    if (distance <= projectile.blastRadius + 20) {
      const falloff = 1 - (distance / (projectile.blastRadius + 20)) * 0.35;
      applyTankDamage(game, projectile.ownerId, target, Math.round(projectile.damage * falloff), now);
    }
  }
  game.effects.push({ type: "blast", x: projectile.x, y: projectile.y, radius: projectile.blastRadius, createdAt: now });
}

function applyTankDamage(game, attackerId, target, damage, now) {
  if (!target.alive || target.playerId === attackerId) return;
  const attacker = game.tanks.find((entry) => entry.playerId === attackerId);
  if (!attacker) return;
  if (target.team !== "none" && attacker.team !== "none" && target.team === attacker.team && !game.friendlyFire) return;
  target.hp = Math.max(0, target.hp - damage);
  attacker.damageDealt += damage;
  game.effects.push({ type: "damage", x: target.x, y: target.y, createdAt: now });
  if (target.hp === 0) {
    target.alive = false;
    target.deaths += 1;
    attacker.kills += 1;
    if (target.team !== "none") game.teamScore[target.team === "red" ? "blue" : "red"] += 1;
    target.respawnAt = game.respawn ? now + game.respawnSeconds * 1000 : 0;
    game.killFeed.unshift({ attackerId, attackerName: attacker.name, victimId: target.playerId, victimName: target.name, createdAt: now });
    game.killFeed = game.killFeed.slice(0, 8);
    game.effects.push({ type: "explosion", x: target.x, y: target.y, createdAt: now });
  }
}

export function tickTankGame(game, dtSeconds, now = Date.now()) {
  if (game.status !== "playing") return game;
  if (now >= game.endAt) {
    finishTankGame(game);
    return game;
  }
  for (const tank of game.tanks) {
    if (!tank.alive) {
      if (game.respawn && tank.respawnAt && now >= tank.respawnAt) {
        const spawn = randomTankSpawn(game.obstacles, game.tanks.filter((entry) => entry.alive), tank.team, game.mode);
        tank.x = spawn.x;
        tank.y = spawn.y;
        tank.hp = 100;
        tank.alive = true;
        tank.respawnAt = 0;
        tank.angle = 0;
        tank.turretAngle = 0;
        game.effects.push({ type: "respawn", x: tank.x, y: tank.y, createdAt: now });
      }
      continue;
    }
    const input = tank.input;
    tank.angle += input.turn * dtSeconds * 2.1;
    if (Number.isFinite(input.aimAngle)) tank.turretAngle = input.aimAngle;
    const forwardSpeed = input.boost ? 260 : 155;
    const vx = Math.cos(tank.angle) * input.forward * forwardSpeed;
    const vy = Math.sin(tank.angle) * input.forward * forwardSpeed;
    const nextX = Math.max(24, Math.min(TANK_WIDTH - 24, tank.x + vx * dtSeconds));
    const nextY = Math.max(24, Math.min(TANK_HEIGHT - 24, tank.y + vy * dtSeconds));
    if (!tankPointInObstacle(nextX, tank.y, 22, game.obstacles)) tank.x = nextX;
    if (!tankPointInObstacle(tank.x, nextY, 22, game.obstacles)) tank.y = nextY;
  }

  for (let index = game.projectiles.length - 1; index >= 0; index -= 1) {
    const projectile = game.projectiles[index];
    const stepX = projectile.vx * dtSeconds;
    const stepY = projectile.vy * dtSeconds;
    projectile.x += stepX;
    projectile.y += stepY;
    projectile.remaining -= dtSeconds * 1000;
    let remove = projectile.remaining <= 0 || projectile.x < 0 || projectile.x > TANK_WIDTH || projectile.y < 0 || projectile.y > TANK_HEIGHT;
    if (!remove && tankPointInObstacle(projectile.x, projectile.y, projectile.radius, game.obstacles)) {
      remove = true;
      game.effects.push({ type: "impact", x: projectile.x, y: projectile.y, createdAt: now });
      if (projectile.blastRadius) resolveTankExplosion(game, projectile, now);
    }
    if (!remove) {
      for (const tank of game.tanks) {
        if (!tank.alive || tank.playerId === projectile.ownerId) continue;
        if (tank.team !== "none" && projectile.team !== "none" && tank.team === projectile.team && !game.friendlyFire) continue;
        if (Math.hypot(tank.x - projectile.x, tank.y - projectile.y) <= 25 + projectile.radius) {
          remove = true;
          if (projectile.blastRadius) resolveTankExplosion(game, projectile, now);
          else applyTankDamage(game, projectile.ownerId, tank, projectile.damage, now);
          game.effects.push({ type: "impact", x: projectile.x, y: projectile.y, createdAt: now });
          break;
        }
      }
    }
    if (remove) game.projectiles.splice(index, 1);
  }
  game.effects = game.effects.filter((effect) => now - effect.createdAt < 900).slice(-100);
  game.revision += 1;

  if (game.mode === "free" || game.mode === "practice") {
    const alive = game.tanks.filter((tank) => tank.alive);
    if (!game.respawn && alive.length <= 1) {
      finishTankGame(game, alive[0] ?? null);
    }
  } else if (game.teamScore.red >= 20 || game.teamScore.blue >= 20) {
    finishTankGame(game);
  }
  return game;
}

function finishTankGame(game, survivingTank = null) {
  game.status = "finished";
  if (game.mode === "team") {
    game.winnerTeam = game.teamScore.red === game.teamScore.blue ? null : (game.teamScore.red > game.teamScore.blue ? "red" : "blue");
  } else if (survivingTank) {
    game.winnerPlayerId = survivingTank.playerId;
    game.winnerName = survivingTank.name;
  } else if (game.tanks.length) {
    const ranked = [...game.tanks].sort((a, b) => b.kills - a.kills || b.damageDealt - a.damageDealt);
    game.winnerPlayerId = ranked[0].playerId;
    game.winnerName = ranked[0].name;
  }
  game.revision += 1;
}

export function createImposterGame(players, settings, recentPairIds = [], now = Date.now()) {
  const maxImposters = players.length >= 7 ? 2 : 1;
  const imposterCount = Math.max(1, Math.min(settings.imposters, maxImposters));
  const pairOptions = WORD_PAIRS.filter((pair) => !settings.category || pair.category === settings.category);
  const nonRecentPairs = pairOptions.filter((pair) => !recentPairIds.includes(pair.words.join("|")));
  const pair = secureShuffle(nonRecentPairs.length ? nonRecentPairs : pairOptions)[0];
  if (!pair) throw new Error("No word pairs are configured for that category.");
  const shuffledPlayers = secureShuffle(players.map((player) => player.playerId));
  const imposterIds = new Set(shuffledPlayers.slice(0, imposterCount));
  const swappedWords = randomInt(2) === 1;
  const normalWord = pair.words[swappedWords ? 1 : 0];
  const clueOrder = secureShuffle(players.map((player) => player.playerId));
  return {
    status: "playing",
    gameType: "imposter",
    phase: "reveal",
    round: 1,
    maxRounds: settings.rounds,
    clueSeconds: settings.clueSeconds ?? 30,
    votingSeconds: settings.votingSeconds,
    category: pair.category,
    normalWord,
    pairId: pair.words.join("|"),
    players: players.map((player) => ({
      playerId: player.playerId,
      name: player.name,
      connected: player.connected,
      isImposter: imposterIds.has(player.playerId),
      secretWord: imposterIds.has(player.playerId) ? null : normalWord,
      eliminated: false,
      clues: [],
    })),
    clueOrder,
    clueIndex: 0,
    clues: [],
    chat: [],
    votes: {},
    discussionSkipVotesByPlayerId: {},
    votingSkipVotesByPlayerId: {},
    voteSkipped: false,
    phaseDeadline: now + 15_000,
    lastVotedOut: null,
    lastVotedWasImposter: null,
    winner: null,
    revision: 1,
  };
}

export function submitImposterClue(game, playerId, rawText, now = Date.now()) {
  if (game.phase !== "clues") return { ok: false, error: "Clues are not being accepted right now." };
  if (game.clueOrder[game.clueIndex] !== playerId) return { ok: false, error: "Wait for your turn to give a clue." };
  if (typeof rawText !== "string") return { ok: false, error: "Enter a clue." };
  const text = rawText.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 100);
  if (text.length < 2) return { ok: false, error: "Clues must be 2-100 characters." };
  const player = game.players.find((entry) => entry.playerId === playerId);
  if (!player || player.eliminated || player.clues.some((clue) => clue.round === game.round)) {
    return { ok: false, error: "You have already given a clue this round." };
  }
  const next = { ...game, players: game.players.map((entry) => ({ ...entry, clues: [...entry.clues] })), clues: [...game.clues], revision: game.revision + 1 };
  const clue = { playerId, name: player.name, text, round: game.round };
  next.clues.push(clue);
  next.players.find((entry) => entry.playerId === playerId).clues.push({ text, round: game.round });
  next.clueIndex += 1;
  const remaining = next.clueOrder.slice(next.clueIndex).some((id) => {
    const entry = next.players.find((candidate) => candidate.playerId === id);
    return entry && !entry.eliminated && entry.connected;
  });
  if (!remaining) {
    next.phase = "discussion";
    next.phaseDeadline = 0;
    next.discussionSkipVotesByPlayerId = {};
    next.clueIndex = next.clueOrder.length;
  } else {
    while (next.clueIndex < next.clueOrder.length) {
      const entry = next.players.find((candidate) => candidate.playerId === next.clueOrder[next.clueIndex]);
      if (entry && !entry.eliminated && entry.connected) break;
      next.clueIndex += 1;
    }
    next.phaseDeadline = now + next.clueSeconds * 1000;
  }
  return { ok: true, game: next };
}

export function beginImposterVoting(game, now = Date.now()) {
  if (!["discussion", "clues"].includes(game.phase)) return game;
  const active = game.players.filter((player) => !player.eliminated && player.connected);
  return {
    ...game,
    phase: "voting",
    votes: {},
    discussionSkipVotesByPlayerId: {},
    votingSkipVotesByPlayerId: {},
    voteSkipped: false,
    voteCounts: undefined,
    voteDetails: undefined,
    phaseDeadline: now + game.votingSeconds * 1000,
    revision: game.revision + 1,
    eligibleVoters: active.map((player) => player.playerId),
  };
}

export function castImposterDiscussionSkip(game, playerId) {
  if (game.phase !== "discussion") return { ok: false, error: "Discussion is not open." };
  const player = game.players.find((entry) => entry.playerId === playerId);
  if (!player || player.eliminated || !player.connected) return { ok: false, error: "You are not an active player." };
  if (Object.prototype.hasOwnProperty.call(game.discussionSkipVotesByPlayerId ?? {}, playerId)) {
    return { ok: false, error: "You have already voted to skip discussion." };
  }
  return {
    ok: true,
    game: {
      ...game,
      discussionSkipVotesByPlayerId: { ...game.discussionSkipVotesByPlayerId, [playerId]: true },
      revision: game.revision + 1,
    },
  };
}

export function castImposterVotingSkip(game, playerId) {
  if (game.phase !== "voting") return { ok: false, error: "Voting is not open." };
  const player = game.players.find((entry) => entry.playerId === playerId);
  if (!player || player.eliminated || !player.connected) return { ok: false, error: "You are not an active voter." };
  if (Object.prototype.hasOwnProperty.call(game.votes, playerId)) {
    return { ok: false, error: "You have already cast your vote." };
  }
  if (Object.prototype.hasOwnProperty.call(game.votingSkipVotesByPlayerId ?? {}, playerId)) {
    return { ok: false, error: "You have already voted to skip voting." };
  }
  return {
    ok: true,
    game: {
      ...game,
      votingSkipVotesByPlayerId: { ...game.votingSkipVotesByPlayerId, [playerId]: true },
      revision: game.revision + 1,
    },
  };
}

export function castImposterVote(game, voterId, targetId) {
  if (game.phase !== "voting") return { ok: false, error: "Voting is not open." };
  const voter = game.players.find((entry) => entry.playerId === voterId);
  const target = game.players.find((entry) => entry.playerId === targetId);
  if (!voter || voter.eliminated || !voter.connected) return { ok: false, error: "You are not an active voter." };
  if (Object.prototype.hasOwnProperty.call(game.votingSkipVotesByPlayerId ?? {}, voterId)) {
    return { ok: false, error: "You have already voted to skip voting." };
  }
  if (!target || target.eliminated || target.playerId === voterId) return { ok: false, error: "Choose another active player." };
  if (Object.prototype.hasOwnProperty.call(game.votes, voterId)) return { ok: false, error: "Your vote has already been submitted." };
  return { ok: true, game: { ...game, votes: { ...game.votes, [voterId]: targetId }, revision: game.revision + 1 } };
}

export function resolveImposterVote(game, now = Date.now()) {
  if (game.phase !== "voting") return game;
  const counts = new Map();
  for (const targetId of Object.values(game.votes)) counts.set(targetId, (counts.get(targetId) ?? 0) + 1);
  const maxVotes = Math.max(0, ...counts.values());
  const leaders = maxVotes ? [...counts.entries()].filter(([, votes]) => votes === maxVotes).map(([id]) => id) : [];
  const eliminatedId = leaders.length === 1 ? leaders[0] : null;
  const players = game.players.map((player) => player.playerId === eliminatedId ? { ...player, eliminated: true } : { ...player });
  const eliminated = players.find((player) => player.playerId === eliminatedId);
  const imposters = players.filter((player) => !player.eliminated && player.isImposter).length;
  const normals = players.filter((player) => !player.eliminated && !player.isImposter).length;
  const winner = imposters === 0 ? "normal" : imposters >= normals ? "imposter" : null;
  const voteCounts = Object.fromEntries([...counts.entries()]);
  const voteDetails = Object.entries(game.votes).map(([voterId, targetPlayerId]) => ({
    voterId,
    targetPlayerId,
  }));
  const next = {
    ...game,
    players,
    phase: "results",
    votes: {},
    discussionSkipVotesByPlayerId: {},
    votingSkipVotesByPlayerId: {},
    voteSkipped: Boolean(game.voteSkipped),
    voteCounts,
    voteDetails,
    lastVotedOut: eliminatedId,
    lastVotedWasImposter: eliminated?.isImposter ?? null,
    winner,
    phaseDeadline: winner ? 0 : now + 7_000,
    revision: game.revision + 1,
  };
  if (!winner && game.round >= game.maxRounds) {
    next.winner = "imposter";
    next.phaseDeadline = 0;
  }
  return next;
}

export function advanceImposterRound(game, now = Date.now()) {
  const skippingOpeningVote = game.phase === "discussion" && game.round <= 2;
  if ((game.phase !== "results" && !skippingOpeningVote) || game.winner) return game;
  if (skippingOpeningVote && game.round >= game.maxRounds) {
    return {
      ...game,
      phase: "results",
      winner: "imposter",
      voteSkipped: true,
      votes: {},
      discussionSkipVotesByPlayerId: {},
      votingSkipVotesByPlayerId: {},
      voteCounts: {},
      voteDetails: [],
      lastVotedOut: null,
      lastVotedWasImposter: null,
      phaseDeadline: 0,
      revision: game.revision + 1,
    };
  }
  const activePlayers = game.players.filter((player) => !player.eliminated && player.connected);
  if (activePlayers.length < 3) {
    return {
      ...game,
      phase: "results",
      winner: "imposter",
      voteSkipped: skippingOpeningVote || Boolean(game.voteSkipped),
      votes: {},
      discussionSkipVotesByPlayerId: {},
      votingSkipVotesByPlayerId: {},
      phaseDeadline: 0,
      revision: game.revision + 1,
    };
  }
  const clueOrder = secureShuffle(activePlayers.map((player) => player.playerId));
  return {
    ...game,
    phase: "clues",
    round: game.round + 1,
    clueOrder,
    clueIndex: 0,
    clues: [...game.clues],
    votes: {},
    discussionSkipVotesByPlayerId: {},
    votingSkipVotesByPlayerId: {},
    voteSkipped: false,
    voteCounts: undefined,
    voteDetails: undefined,
    lastVotedOut: null,
    lastVotedWasImposter: null,
    phaseDeadline: now + game.clueSeconds * 1000,
    revision: game.revision + 1,
  };
}

export function publicImposterState(game, requestingPlayerId) {
  const self = game.players.find((player) => player.playerId === requestingPlayerId);
  const isFinished = Boolean(game.winner) || game.phase === "finished";
  const state = {
    status: isFinished ? "finished" : game.status,
    gameType: "imposter",
    phase: game.phase,
    round: game.round,
    maxRounds: game.maxRounds,
    category: game.category,
    players: game.players.map((player) => ({
      playerId: player.playerId,
      name: player.name,
      connected: player.connected,
      eliminated: player.eliminated,
      hasClue: player.clues.some((clue) => clue.round === game.round),
    })),
    clues: game.clues,
    chat: game.chat,
    clueTurnPlayerId: game.clueOrder[game.clueIndex] ?? null,
    phaseDeadline: game.phaseDeadline,
    lastVotedOut: game.lastVotedOut,
    lastVotedWasImposter: game.lastVotedWasImposter,
    winner: game.winner,
    revision: game.revision,
    secretWord: self && !self.eliminated ? self.secretWord : null,
    selfPlayerId: requestingPlayerId,
    selfIsImposter: self?.isImposter ?? null,
    voted: self ? Object.prototype.hasOwnProperty.call(game.votes, requestingPlayerId) : false,
    discussionSkipVotes: Object.keys(game.discussionSkipVotesByPlayerId ?? {}).filter((playerId) => {
      const player = game.players.find((entry) => entry.playerId === playerId);
      return player && !player.eliminated && player.connected;
    }).length,
    discussionSkipRequired: game.players.filter((player) => !player.eliminated && player.connected).length,
    selfSkippedDiscussion: Boolean(game.discussionSkipVotesByPlayerId?.[requestingPlayerId]),
    votingSkipVotes: Object.keys(game.votingSkipVotesByPlayerId ?? {}).filter((playerId) => {
      const player = game.players.find((entry) => entry.playerId === playerId);
      return player && !player.eliminated && player.connected;
    }).length,
    votingSkipRequired: game.players.filter((player) => !player.eliminated && player.connected).length,
    selfSkippedVoting: Boolean(game.votingSkipVotesByPlayerId?.[requestingPlayerId]),
    voteSkipped: Boolean(game.voteSkipped),
  };
  if (game.phase === "voting") {
    state.voteDetails = Object.entries(game.votes).map(([voterId, targetPlayerId]) => ({
      voterId,
      targetPlayerId,
    }));
  }
  if (game.phase === "results" || isFinished) {
    state.voteCounts = game.voteCounts ?? {};
    state.voteDetails = game.voteDetails ?? [];
  }
  if (isFinished) {
    state.roles = game.players.map((player) => ({
      playerId: player.playerId,
      isImposter: player.isImposter,
      word: player.isImposter ? "CATEGORY ONLY" : player.secretWord,
    }));
    state.normalWord = game.normalWord;
  }
  return state;
}
