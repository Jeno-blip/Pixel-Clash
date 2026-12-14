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
  const index = row * game.columns + column;
  const selected = cells[index];
  if (selected.ownerId && selected.ownerId !== playerId) return { ok: false, error: "You cannot place an orb on an opponent's cell." };
  selected.ownerId = playerId;
  selected.orbs += 1;
  const queue = [index];
  let explosions = 0;
  while (queue.length) {
    const currentIndex = queue.shift();
    const currentRow = Math.floor(currentIndex / game.columns);
    const currentColumn = currentIndex % game.columns;
    const cell = cells[currentIndex];
    const capacity = reactionCapacity(currentRow, currentColumn, game.rows, game.columns);
    if (cell.orbs < capacity) continue;
    if (++explosions > 20_000) return { ok: false, error: "The chain reaction could not stabilize. Try another move." };
    const neighbors = reactionNeighbors(currentRow, currentColumn, game.rows, game.columns);
    cell.orbs -= capacity;
    if (cell.orbs === 0) cell.ownerId = null;
    else cell.ownerId = playerId;
    for (const neighborIndex of neighbors) {
      const neighbor = cells[neighborIndex];
      neighbor.ownerId = playerId;
      neighbor.orbs += 1;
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
  const next = { ...game, cells, players, firstPlacementComplete, moveNumber: game.moveNumber + 1, revision: game.revision + 1 };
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
  const imposterWord = pair.words[swappedWords ? 0 : 1];
  const clueOrder = secureShuffle(players.map((player) => player.playerId));
  return {
    status: "playing",
    gameType: "imposter",
    phase: "reveal",
    round: 1,
    maxRounds: settings.rounds,
    discussionSeconds: settings.discussionSeconds,
    clueSeconds: settings.clueSeconds ?? 30,
    votingSeconds: settings.votingSeconds,
    anonymousVotes: settings.anonymousVotes,
    category: pair.category,
    normalWord,
    imposterWord,
    pairId: pair.words.join("|"),
    players: players.map((player) => ({
      playerId: player.playerId,
      name: player.name,
      connected: player.connected,
      isImposter: imposterIds.has(player.playerId),
      secretWord: imposterIds.has(player.playerId) ? imposterWord : normalWord,
      eliminated: false,
      clues: [],
    })),
    clueOrder,
    clueIndex: 0,
    clues: [],
    chat: [],
    votes: {},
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
    next.phaseDeadline = now + next.discussionSeconds * 1000;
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
    phaseDeadline: now + game.votingSeconds * 1000,
    revision: game.revision + 1,
    eligibleVoters: active.map((player) => player.playerId),
  };
}

export function castImposterVote(game, voterId, targetId) {
  if (game.phase !== "voting") return { ok: false, error: "Voting is not open." };
  const voter = game.players.find((entry) => entry.playerId === voterId);
  const target = game.players.find((entry) => entry.playerId === targetId);
  if (!voter || voter.eliminated || !voter.connected) return { ok: false, error: "You are not an active voter." };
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
  const voteDetails = game.anonymousVotes ? null : Object.entries(game.votes).map(([voterId, targetPlayerId]) => ({
    voterId,
    targetPlayerId,
  }));
  const next = {
    ...game,
    players,
    phase: "results",
    votes: {},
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
  if (game.phase !== "results" || game.winner) return game;
  const activePlayers = game.players.filter((player) => !player.eliminated && player.connected);
  if (activePlayers.length < 3) {
    return { ...game, phase: "results", winner: "imposter", phaseDeadline: 0, revision: game.revision + 1 };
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
    clues: game.clues.filter((clue) => clue.round === game.round),
    chat: game.chat,
    clueTurnPlayerId: game.clueOrder[game.clueIndex] ?? null,
    phaseDeadline: game.phaseDeadline,
    lastVotedOut: game.lastVotedOut,
    lastVotedWasImposter: game.lastVotedWasImposter,
    winner: game.winner,
    revision: game.revision,
    secretWord: self && !self.eliminated ? self.secretWord : null,
    selfPlayerId: requestingPlayerId,
    selfIsImposter: isFinished ? self?.isImposter ?? null : null,
    voted: self ? Object.prototype.hasOwnProperty.call(game.votes, requestingPlayerId) : false,
  };
  if (game.phase === "results" || isFinished) {
    state.voteCounts = game.voteCounts ?? {};
    state.voteDetails = game.voteDetails;
  }
  if (isFinished) {
    state.roles = game.players.map((player) => ({
      playerId: player.playerId,
      isImposter: player.isImposter,
      word: player.secretWord,
    }));
    state.normalWord = game.normalWord;
    state.imposterWord = game.imposterWord;
  }
  return state;
}
