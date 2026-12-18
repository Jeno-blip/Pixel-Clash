import { randomInt, randomUUID, scryptSync, randomBytes, timingSafeEqual } from "node:crypto";
import { matchResult as matchResultForRoom } from "./SupabaseService.js";
import {
  advanceImposterRound,
  advanceReactionTurn,
  applyReactionMove,
  beginImposterVoting,
  castImposterDiscussionSkip,
  castImposterVotingSkip,
  castImposterVote,
  createImposterGame,
  createReactionGame,
  publicImposterState,
  resolveImposterVote,
  submitImposterClue,
  applyTankInput,
  createTankGame,
  shootTank,
  tickTankGame,
  WORD_CATEGORIES,
} from "./ArcadeGameRules.js";

const TOKEN_PATTERN = /^[a-zA-Z0-9._-]{16,80}$/;
const NICKNAME_PATTERN = /^[a-zA-Z0-9 _.-]{3,16}$/;
const GAME_TYPES = new Set(["reaction", "imposter", "tank"]);
const REACTION_BOARD_SIZES = new Set(["auto", "small", "medium", "large"]);
const WORD_CATEGORIES_SET = new Set(WORD_CATEGORIES);
const PROFANITY_PATTERN = /\b(?:asshole|bastard|bitch|fuck|shit)\b/gi;

function validNickname(name) {
  return typeof name === "string" && NICKNAME_PATTERN.test(name.trim());
}

function createPassword(password) {
  if (password === undefined || password === "") return null;
  if (typeof password !== "string" || password.length > 64) return undefined;
  const salt = randomBytes(16);
  return { salt, hash: scryptSync(password, salt, 32) };
}

function verifyPassword(credentials, password) {
  if (!credentials) return !password;
  if (typeof password !== "string" || password.length > 64) return false;
  return timingSafeEqual(credentials.hash, scryptSync(password, credentials.salt, 32));
}

function normalizeSettings(gameType, settings = {}) {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) settings = {};
  const minimum = gameType === "imposter" ? 4 : 2;
  const maxPlayers = Number.isInteger(settings.maxPlayers)
    ? Math.max(minimum, Math.min(12, settings.maxPlayers))
    : gameType === "reaction" ? 12 : gameType === "tank" ? 12 : 10;
  if (gameType === "reaction") {
    return {
      maxPlayers,
      boardSize: REACTION_BOARD_SIZES.has(settings.boardSize) ? settings.boardSize : "auto",
      turnSeconds: [30, 45, 60, 90].includes(settings.turnSeconds) ? settings.turnSeconds : 60,
    };
  }
  if (gameType === "tank") {
    return {
      maxPlayers,
      mode: ["free", "team", "practice"].includes(settings.mode) ? settings.mode : "free",
      mapId: ["desert", "neon", "forest", "snow", "volcanic"].includes(settings.mapId) ? settings.mapId : "desert",
      matchSeconds: [60, 120, 180, 300].includes(settings.matchSeconds) ? settings.matchSeconds : 180,
      friendlyFire: settings.friendlyFire === true,
      respawn: settings.respawn === true,
      respawnSeconds: [2, 3, 5, 8].includes(settings.respawnSeconds) ? settings.respawnSeconds : 3,
    };
  }
  const maxImposters = maxPlayers >= 7 ? 2 : 1;
  return {
    maxPlayers,
    imposters: Number.isInteger(settings.imposters) ? Math.max(1, Math.min(maxImposters, settings.imposters)) : maxImposters,
    clueSeconds: [15, 20, 30, 45].includes(settings.clueSeconds) ? settings.clueSeconds : 30,
    votingSeconds: [15, 30, 45, 60].includes(settings.votingSeconds) ? settings.votingSeconds : 30,
    rounds: Number.isInteger(settings.rounds) ? Math.max(2, Math.min(10, settings.rounds)) : 5,
    category: WORD_CATEGORIES_SET.has(settings.category) ? settings.category : "",
    filterProfanity: settings.filterProfanity !== false,
  };
}

function safeRoomName(value, gameType) {
  const fallback = gameType === "reaction" ? "Pixel Reaction Room"
    : gameType === "tank" ? "Pixel Tank Arena" : "Pixel Imposter Room";
  if (typeof value !== "string") return fallback;
  return value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 32) || fallback;
}

export class ArcadeRoomManager {
  constructor(io, { now = Date.now, codeGenerator, metrics, persistence } = {}) {
    this.io = io;
    this.now = now;
    this.codeGenerator = codeGenerator ?? ((gameType) => `${gameType === "reaction" ? "PR" : gameType === "tank" ? "TK" : "PI"}-${randomInt(10000, 100000)}`);
    this.metrics = metrics;
    this.persistence = persistence;
    this.rooms = new Map();
    this.socketRooms = new Map();
    this.chatRate = new Map();
    this.recentPairs = new Map();
  }

  create(socket, { gameType, token, name, settings = {}, roomName, password } = {}) {
    if (!GAME_TYPES.has(gameType)) return { ok: false, error: "Choose a supported game." };
    const validation = this.validSession(socket, token, name);
    if (validation !== true) return validation;
    const options = normalizeSettings(gameType, settings);
    const gamePassword = createPassword(password);
    if (gamePassword === undefined) return { ok: false, error: "Room passwords must be 64 characters or fewer." };
    let code = null;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const candidate = this.codeGenerator(gameType);
      if (typeof candidate === "string" && !this.rooms.has(candidate)) {
        code = candidate;
        break;
      }
    }
    if (!code) return { ok: false, error: "Could not create a room. Please try again." };
    const player = this.makePlayer(socket, token, name);
    const now = this.now();
    const room = {
      code,
      gameType,
      roomName: safeRoomName(roomName, gameType),
      hostPlayerId: player.playerId,
      players: [player],
      settings: options,
      password: gamePassword,
      status: "lobby",
      game: null,
      matchId: null,
      matchStartedAt: 0,
      matchEndedAt: 0,
      persistedMatchId: null,
      createdAt: now,
      expiresAt: now + 30 * 60_000,
      recentPairIds: this.recentPairs.get(gameType) ?? [],
    };
    this.rooms.set(code, room);
    this.attach(socket, room);
    this.broadcastRoom(room);
    return { ok: true, roomCode: code, playerId: player.playerId, gameType };
  }

  join(socket, { gameType, token, name, roomCode, password = "" } = {}) {
    const validation = this.validSession(socket, token, name);
    if (validation !== true) return validation;
    if (typeof roomCode !== "string" || !/^(PR|PI|TK)-\d{5}$/.test(roomCode.trim().toUpperCase())) {
      return { ok: false, error: "Enter a valid game room code." };
    }
    const room = this.rooms.get(roomCode.trim().toUpperCase());
    if (!room || this.now() >= room.expiresAt) return { ok: false, error: "Room not found or expired." };
    if (gameType && room.gameType !== gameType) return { ok: false, error: "That room belongs to a different game." };
    if (room.status !== "lobby" || room.players.length >= room.settings.maxPlayers) {
      return { ok: false, error: "This room is full or the match has started." };
    }
    if (!verifyPassword(room.password, password)) return { ok: false, error: "Incorrect room password." };
    const player = this.makePlayer(socket, token, name);
    player.seat = room.players.length;
    room.players.push(player);
    room.expiresAt = this.now() + 30 * 60_000;
    this.attach(socket, room);
    this.broadcastRoom(room);
    return { ok: true, roomCode: room.code, playerId: player.playerId, gameType: room.gameType };
  }

  updateSettings(socket, patch) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || !player) return { ok: false, error: "You are not in a game room." };
    if (player.playerId !== room.hostPlayerId) return { ok: false, error: "Only the host can change room settings." };
    if (room.status !== "lobby" || !patch || typeof patch !== "object" || Array.isArray(patch)) {
      return { ok: false, error: "Room settings cannot be changed now." };
    }
    const settings = normalizeSettings(room.gameType, { ...room.settings, ...patch });
    if (room.players.length > settings.maxPlayers) return { ok: false, error: "The player limit is below the current room size." };
    if (Object.prototype.hasOwnProperty.call(patch, "password")) {
      const password = createPassword(patch.password);
      if (password === undefined) return { ok: false, error: "Room passwords must be 64 characters or fewer." };
      room.password = password;
    }
    room.settings = settings;
    for (const entry of room.players) entry.ready = false;
    this.broadcastRoom(room);
    return { ok: true };
  }

  setReady(socket, ready) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || !player || room.status !== "lobby") return { ok: false, error: "You are not in a game lobby." };
    if (typeof ready !== "boolean") return { ok: false, error: "Ready status must be true or false." };
    player.ready = ready;
    this.broadcastRoom(room);
    return { ok: true };
  }

  start(socket) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || !player) return { ok: false, error: "You are not in a game room." };
    if (player.playerId !== room.hostPlayerId) return { ok: false, error: "Only the host can start the match." };
    const minimum = room.gameType === "imposter" ? 4 : 2;
    if (room.status !== "lobby" || room.players.length < minimum) {
      return { ok: false, error: `This game needs at least ${minimum} players.` };
    }
    if (!room.players.every((entry) => entry.ready && entry.connected)) {
      return { ok: false, error: "Every connected player must be ready." };
    }
    if (room.gameType === "reaction") {
      room.game = createReactionGame(room.players, room.settings.boardSize, room.settings.turnSeconds, this.now());
    } else if (room.gameType === "tank") {
      room.game = createTankGame(room.players, room.settings, this.now());
    } else {
      room.settings.imposters = Math.min(room.settings.imposters, room.players.length >= 7 ? 2 : 1);
      room.game = createImposterGame(room.players, room.settings, room.recentPairIds, this.now());
      const history = [...room.recentPairIds, room.game.pairId].slice(-8);
      room.recentPairIds = history;
      this.recentPairs.set(room.gameType, history);
    }
    room.status = "playing";
    room.matchId = randomUUID();
    room.matchStartedAt = this.now();
    room.matchEndedAt = 0;
    room.persistedMatchId = null;
    room.expiresAt = this.now() + 60 * 60_000;
    this.broadcastRoom(room);
    this.broadcastState(room);
    return { ok: true };
  }

  restart(socket) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || !player || room.status !== "finished") return { ok: false, error: "The match is not finished." };
    if (player.playerId !== room.hostPlayerId) return { ok: false, error: "Only the host can return the room to its lobby." };
    room.status = "lobby";
    room.game = null;
    room.matchId = null;
    room.matchStartedAt = 0;
    room.matchEndedAt = 0;
    room.expiresAt = this.now() + 30 * 60_000;
    for (const entry of room.players) {
      entry.ready = false;
      entry.eliminated = false;
    }
    this.broadcastRoom(room);
    return { ok: true };
  }

  playReaction(socket, { row, column } = {}) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || room.gameType !== "reaction" || room.status !== "playing") return { ok: false, error: "No active Pixel Reaction match." };
    if (room.game.turnDeadline <= this.now()) {
      this.tick();
      return { ok: false, error: "Your turn expired. The next player is up." };
    }
    const result = applyReactionMove(room.game, player.playerId, row, column, this.now());
    if (!result.ok) return result;
    room.game = result.game;
    this.syncEliminated(room);
    if (room.game.status === "finished") room.status = "finished";
    this.broadcastState(room);
    this.broadcastRoom(room);
    return { ok: true, revision: room.game.revision };
  }

  setTankInput(socket, input) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || room.gameType !== "tank" || room.status !== "playing") return { ok: false, error: "No active Pixel Tank Battle match." };
    return applyTankInput(room.game, player?.playerId, input);
  }

  shootTank(socket, { aimAngle, weapon } = {}) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || room.gameType !== "tank" || room.status !== "playing") return { ok: false, error: "No active Pixel Tank Battle match." };
    return shootTank(room.game, player?.playerId, aimAngle, weapon, this.now());
  }

  submitClue(socket, { text } = {}) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || room.gameType !== "imposter" || room.status !== "playing") return { ok: false, error: "No active Pixel Imposter match." };
    if (room.game.phase === "clues" && room.game.phaseDeadline <= this.now()) {
      this.tick();
      return { ok: false, error: "The clue timer expired. The next player is up." };
    }
    const result = submitImposterClue(room.game, player.playerId, text, this.now());
    if (!result.ok) return result;
    room.game = result.game;
    this.broadcastState(room);
    return { ok: true, revision: room.game.revision };
  }

  castVote(socket, { targetPlayerId } = {}) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || room.gameType !== "imposter" || room.status !== "playing") return { ok: false, error: "No active Pixel Imposter match." };
    if (room.game.phase === "voting" && room.game.phaseDeadline <= this.now()) {
      this.tick();
      return { ok: false, error: "The voting timer expired. Results are being revealed." };
    }
    const result = castImposterVote(room.game, player.playerId, targetPlayerId);
    if (!result.ok) return result;
    room.game = result.game;
    this.syncEliminated(room);
    this.maybeResolveVote(room);
    this.syncEliminated(room);
    this.broadcastState(room);
    if (room.game.winner) room.status = "finished";
    this.broadcastRoom(room);
    return { ok: true, revision: room.game.revision };
  }

  skipDiscussion(socket) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || room.gameType !== "imposter" || room.status !== "playing") return { ok: false, error: "No active Pixel Imposter match." };
    const result = castImposterDiscussionSkip(room.game, player?.playerId);
    if (!result.ok) return result;
    room.game = result.game;
    if (this.allActiveImposterDiscussionSkipsIn(room.game)) {
      room.game = room.game.round <= 2
        ? advanceImposterRound(room.game, this.now())
        : beginImposterVoting(room.game, this.now());
    }
    if (room.game.winner) room.status = "finished";
    this.syncEliminated(room);
    this.broadcastState(room);
    if (room.status === "finished") this.broadcastRoom(room);
    return { ok: true, revision: room.game.revision };
  }

  skipVoting(socket) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || room.gameType !== "imposter" || room.status !== "playing") return { ok: false, error: "No active Pixel Imposter match." };
    const result = castImposterVotingSkip(room.game, player?.playerId);
    if (!result.ok) return result;
    room.game = result.game;
    if (this.allActiveImposterVotingSkipsIn(room.game)) {
      room.game = resolveImposterVote({ ...room.game, votes: {}, voteSkipped: true }, this.now());
    }
    this.syncEliminated(room);
    if (room.game.winner) room.status = "finished";
    this.broadcastState(room);
    if (room.status === "finished") this.broadcastRoom(room);
    return { ok: true, revision: room.game.revision };
  }

  sendChat(socket, { text } = {}) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || room.gameType !== "imposter" || room.status !== "playing" || room.game.phase !== "discussion") {
      return { ok: false, error: "Chat is only available during discussion." };
    }
    if (player.eliminated) return { ok: false, error: "Spectators cannot send messages to active players." };
    const currentTime = this.now();
    const rate = this.chatRate.get(socket.id) ?? { start: currentTime, count: 0 };
    if (currentTime - rate.start >= 5_000) {
      rate.start = currentTime;
      rate.count = 0;
    }
    rate.count += 1;
    this.chatRate.set(socket.id, rate);
    if (rate.count > 6) return { ok: false, error: "Slow down before sending another message." };
    if (typeof text !== "string") return { ok: false, error: "Enter a message." };
    let message = text.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 240);
    if (!message) return { ok: false, error: "Message cannot be empty." };
    if (room.settings.filterProfanity) message = message.replace(PROFANITY_PATTERN, (word) => "*".repeat(word.length));
    room.game.chat.push({
      messageId: randomUUID(),
      playerId: player.playerId,
      name: player.name,
      text: message,
      createdAt: currentTime,
      round: room.game.round,
    });
    if (room.game.chat.length > 100) room.game.chat.splice(0, room.game.chat.length - 100);
    room.game.revision += 1;
    this.broadcastState(room);
    return { ok: true };
  }

  reportPlayer(socket, { targetPlayerId, reason } = {}) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || !player || !room.players.some((entry) => entry.playerId === targetPlayerId) || player.playerId === targetPlayerId) {
      return { ok: false, error: "Choose a valid player to report." };
    }
    const safeReason = typeof reason === "string" ? reason.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 120) : "";
    console.warn("Arcade player report", { gameType: room.gameType, roomCode: room.code, reporterId: player.playerId, targetPlayerId, reason: safeReason });
    return { ok: true };
  }

  leave(socket) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || !player) return { ok: true };
    if (player.playerId === room.hostPlayerId) {
      this.io.to(room.code).emit("arcade:ended", { message: "The room host closed the game room." });
      this.destroy(room);
      return { ok: true };
    }

    this.socketRooms.delete(socket.id);
    socket.leave(room.code);
    room.players = room.players.filter((entry) => entry.playerId !== player.playerId);
    room.players.forEach((entry, seat) => { entry.seat = seat; });
    if (room.game) {
      const statePlayer = room.game.players.find((entry) => entry.playerId === player.playerId);
      if (statePlayer) {
        statePlayer.connected = false;
        statePlayer.eliminated = true;
      }
      delete room.game.discussionSkipVotesByPlayerId?.[player.playerId];
      delete room.game.votingSkipVotesByPlayerId?.[player.playerId];
      if (room.gameType === "reaction") {
        const remaining = room.game.players.filter((entry) => !entry.eliminated);
        room.game.firstPlacementComplete ||= remaining.every((entry) => entry.hasPlaced);
        if (room.game.firstPlacementComplete) {
          for (const entry of remaining) {
            if (!room.game.cells.some((cell) => cell.ownerId === entry.playerId && cell.orbs > 0)) entry.eliminated = true;
          }
        }
        const survivors = room.game.players.filter((entry) => !entry.eliminated);
        if (room.game.firstPlacementComplete && survivors.length <= 1) {
          room.game.status = "finished";
          room.game.winnerPlayerId = survivors[0]?.playerId ?? null;
          room.game.turnPlayerId = null;
          room.game.turnDeadline = 0;
        } else if (room.game.turnPlayerId === player.playerId) {
          room.game = advanceReactionTurn(room.game, this.now());
        }
      } else if (room.gameType === "tank") {
        const tank = room.game.tanks.find((entry) => entry.playerId === player.playerId);
        if (tank) tank.alive = false;
        if (!room.game.respawn) {
          const alive = room.game.tanks.filter((entry) => entry.alive);
          if (room.game.mode !== "team" && alive.length <= 1) {
            room.game.status = "finished";
            room.game.winnerPlayerId = alive[0]?.playerId ?? null;
            room.game.winnerName = alive[0]?.name ?? null;
          }
        }
      } else {
        const imposters = room.game.players.filter((entry) => !entry.eliminated && entry.isImposter).length;
        const normals = room.game.players.filter((entry) => !entry.eliminated && !entry.isImposter).length;
        delete room.game.votes[player.playerId];
        if (imposters === 0 || imposters >= normals) {
          room.game.winner = imposters === 0 ? "normal" : "imposter";
          room.game.phase = "finished";
          room.game.phaseDeadline = 0;
          room.status = "finished";
        } else if (room.game.phase === "clues" && room.game.clueOrder[room.game.clueIndex] === player.playerId) {
          room.game.phaseDeadline = this.now();
        } else if (room.game.phase === "voting" && this.allActiveImposterVotesIn(room.game)) {
          room.game = resolveImposterVote(room.game, this.now());
        } else if (room.game.phase === "voting" && this.allActiveImposterVotingSkipsIn(room.game)) {
          room.game = resolveImposterVote({ ...room.game, votes: {}, voteSkipped: true }, this.now());
        } else if (room.game.phase === "discussion" && this.allActiveImposterDiscussionSkipsIn(room.game)) {
          room.game = room.game.round <= 2
            ? advanceImposterRound(room.game, this.now())
            : beginImposterVoting(room.game, this.now());
        }
        if (room.game.winner) room.status = "finished";
      }
      this.syncEliminated(room);
      room.game.revision += 1;
      if (room.game.status === "finished" || room.game.phase === "finished" || room.game.winner) room.status = "finished";
      this.broadcastState(room);
    }
    this.broadcastRoom(room);
    return { ok: true };
  }

  resume(socket, token) {
    if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return null;
    const found = this.findPlayerByToken(token);
    if (!found || this.now() >= found.room.expiresAt) return null;
    const { room, player } = found;
    if (player.userId && player.userId !== socket.data?.authUser?.id) return null;
    if (!player.userId && socket.data?.authUser?.id && room.status === "lobby") {
      player.userId = socket.data.authUser.id;
    }
    if (player.socketId && player.socketId !== socket.id) {
      this.socketRooms.delete(player.socketId);
      this.io.sockets.sockets.get(player.socketId)?.disconnect(true);
    }
    player.socketId = socket.id;
    player.connected = true;
    player.disconnectedAt = 0;
    if (room.gameType === "imposter" && room.game) {
      const statePlayer = room.game.players.find((entry) => entry.playerId === player.playerId);
      if (statePlayer) statePlayer.connected = true;
    }
    this.attach(socket, room);
    socket.emit("arcade:resumed", { roomCode: room.code, gameType: room.gameType, playerId: player.playerId });
    this.broadcastRoom(room);
    if (room.game) {
      if (room.gameType === "imposter") this.broadcastState(room);
      else this.sendStateToPlayer(room, player);
    }
    return { roomCode: room.code };
  }

  disconnect(socket) {
    const code = this.socketRooms.get(socket.id);
    this.socketRooms.delete(socket.id);
    this.chatRate.delete(socket.id);
    const room = this.rooms.get(code);
    if (!room) return;
    const player = room.players.find((entry) => entry.socketId === socket.id);
    if (!player) return;
    player.connected = false;
    player.socketId = null;
    player.disconnectedAt = this.now();
    player.ready = false;
    if (player.playerId === room.hostPlayerId) {
      room.hostPlayerId = room.players.find((entry) => entry.connected)?.playerId ?? player.playerId;
    }
    if (room.gameType === "reaction" && room.game) {
      room.game.players.find((entry) => entry.playerId === player.playerId).connected = false;
      if (room.game.turnPlayerId === player.playerId) room.game.turnDeadline = Math.min(room.game.turnDeadline, this.now() + 3_000);
    }
    if (room.gameType === "tank" && room.game) {
      const tank = room.game.tanks.find((entry) => entry.playerId === player.playerId);
      if (tank) tank.input.forward = 0;
    }
    if (room.gameType === "imposter" && room.game) {
      const statePlayer = room.game.players.find((entry) => entry.playerId === player.playerId);
      if (statePlayer) statePlayer.connected = false;
      delete room.game.votes[player.playerId];
      delete room.game.discussionSkipVotesByPlayerId?.[player.playerId];
      delete room.game.votingSkipVotesByPlayerId?.[player.playerId];
      if (room.game.phase === "clues" && room.game.clueOrder[room.game.clueIndex] === player.playerId) {
        room.game.phaseDeadline = Math.min(room.game.phaseDeadline, this.now() + 1_000);
      } else if (room.game.phase === "discussion" && this.allActiveImposterDiscussionSkipsIn(room.game)) {
        room.game = room.game.round <= 2
          ? advanceImposterRound(room.game, this.now())
          : beginImposterVoting(room.game, this.now());
      } else if (room.game.phase === "voting" && this.allActiveImposterVotesIn(room.game)) {
        room.game = resolveImposterVote(room.game, this.now());
      } else if (room.game.phase === "voting" && this.allActiveImposterVotingSkipsIn(room.game)) {
        room.game = resolveImposterVote({ ...room.game, votes: {}, voteSkipped: true }, this.now());
      }
      if (room.game.winner) room.status = "finished";
    }
    this.broadcastRoom(room);
    if (room.game) this.broadcastState(room);
  }

  tick() {
    const now = this.now();
    for (const room of this.rooms.values()) {
      if (now >= room.expiresAt) {
        this.io.to(room.code).emit("arcade:ended", { message: "The game room expired." });
        this.destroy(room);
        continue;
      }
      if (room.status !== "playing" || !room.game) continue;
      let changed = false;
      for (const player of room.players) {
        if (player.connected || !player.disconnectedAt || now - player.disconnectedAt < 20_000) continue;
        player.disconnectedAt = 0;
        player.eliminated = true;
        if (room.gameType === "reaction") {
          const gamePlayer = room.game.players.find((entry) => entry.playerId === player.playerId);
          if (gamePlayer) gamePlayer.eliminated = true;
        } else {
          const gamePlayer = room.game.players.find((entry) => entry.playerId === player.playerId);
          if (gamePlayer) gamePlayer.eliminated = true;
        }
        changed = true;
      }
      if (room.gameType === "reaction") {
        const remaining = room.game.players.filter((entry) => !entry.eliminated);
        room.game.firstPlacementComplete ||= remaining.every((entry) => entry.hasPlaced);
        if (room.game.firstPlacementComplete && remaining.length <= 1) {
          room.game.status = "finished";
          room.game.winnerPlayerId = remaining[0]?.playerId ?? null;
          room.game.turnPlayerId = null;
          room.game.turnDeadline = 0;
          changed = true;
        } else if (room.game.turnDeadline <= now) {
          room.game = advanceReactionTurn(room.game, now);
          changed = true;
        }
        if (room.game.status === "finished") room.status = "finished";
      } else if (room.gameType === "tank") {
        room.game = tickTankGame(room.game, 1 / 30, now);
        changed = true;
        if (room.game.status === "finished") room.status = "finished";
      } else {
        const game = room.game;
        const activeImposters = game.players.filter((entry) => !entry.eliminated && entry.isImposter).length;
        const activeNormals = game.players.filter((entry) => !entry.eliminated && !entry.isImposter).length;
        if (!game.winner && (activeImposters === 0 || activeImposters >= activeNormals)) {
          game.winner = activeImposters === 0 ? "normal" : "imposter";
          game.phase = "finished";
          game.phaseDeadline = 0;
          room.status = "finished";
          changed = true;
        }
        if (game.phase === "reveal" && game.phaseDeadline <= now) {
          game.phase = "clues";
          game.clueOrder = this.activeImposterIds(game);
          game.clueIndex = 0;
          game.phaseDeadline = now + game.clueSeconds * 1000;
          game.revision += 1;
          changed = true;
        } else if (game.phase === "clues" && game.phaseDeadline <= now) {
          const activeOrder = game.clueOrder.filter((id) => {
            const entry = game.players.find((candidate) => candidate.playerId === id);
            return entry && !entry.eliminated && entry.connected;
          });
          const nextOrder = activeOrder.filter((id) => !game.players.find((entry) => entry.playerId === id).clues.some((clue) => clue.round === game.round));
          if (nextOrder.length) {
            const timedOutId = game.clueOrder[game.clueIndex];
            const timedOut = game.players.find((entry) => entry.playerId === timedOutId);
            if (timedOut && !timedOut.eliminated && timedOut.connected) {
              timedOut.clues.push({ text: "(no clue)", round: game.round });
              game.clues.push({ playerId: timedOut.playerId, name: timedOut.name, text: "(no clue)", round: game.round });
            }
            const currentPosition = game.clueOrder.indexOf(timedOutId);
            game.clueIndex = currentPosition + 1;
            while (game.clueIndex < game.clueOrder.length) {
              const candidate = game.players.find((entry) => entry.playerId === game.clueOrder[game.clueIndex]);
              if (candidate && !candidate.eliminated && candidate.connected && !candidate.clues.some((clue) => clue.round === game.round)) break;
              game.clueIndex += 1;
            }
            if (game.clueIndex >= game.clueOrder.length) {
              game.phase = "discussion";
              game.phaseDeadline = 0;
              game.discussionSkipVotesByPlayerId = {};
            } else {
              game.phaseDeadline = now + game.clueSeconds * 1000;
            }
          } else {
            game.phase = "discussion";
            game.phaseDeadline = 0;
            game.discussionSkipVotesByPlayerId = {};
          }
          game.revision += 1;
          changed = true;
        } else if (game.phase === "discussion" && this.allActiveImposterDiscussionSkipsIn(game)) {
          room.game = game.round <= 2
            ? advanceImposterRound(game, now)
            : beginImposterVoting(game, now);
          changed = true;
        } else if (game.phase === "voting" && this.allActiveImposterVotingSkipsIn(game)) {
          room.game = resolveImposterVote({ ...game, votes: {}, voteSkipped: true }, now);
          changed = true;
        } else if (game.phase === "voting" && game.phaseDeadline <= now) {
          room.game = resolveImposterVote(game, now);
          changed = true;
        } else if (game.phase === "results" && game.winner) {
          game.phase = "finished";
          game.revision += 1;
          room.status = "finished";
          changed = true;
        } else if (game.phase === "results" && game.phaseDeadline <= now) {
          room.game = advanceImposterRound(game, now);
          if (room.game.winner) room.status = "finished";
          changed = true;
        }
        if (game.phase === "clues" && game.clueIndex >= game.clueOrder.length) {
          game.phase = "discussion";
          game.phaseDeadline = 0;
          game.discussionSkipVotesByPlayerId = {};
          game.revision += 1;
          changed = true;
        }
        if (room.game === game && game.phase === "voting" && this.allActiveImposterVotesIn(game)) {
          room.game = resolveImposterVote(game, now);
          changed = true;
        }
        if (room.game.winner && room.game.phase === "finished") room.status = "finished";
      }
      if (changed) {
        this.syncEliminated(room);
        this.broadcastRoom(room);
        this.broadcastState(room);
      }
    }
  }

  validSession(socket, token, name) {
    if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return { ok: false, error: "Invalid player session. Refresh and try again." };
    if (!validNickname(name)) return { ok: false, error: "Nickname must be 3-16 characters using letters, numbers, spaces, dots, underscores, or hyphens." };
    if (this.findPlayerByToken(token)) return { ok: false, error: "This player session is already in a room." };
    const otherRoom = this.getPlayer(socket.id).room;
    if (otherRoom) return { ok: false, error: "Leave your current room before joining another." };
    return true;
  }

  makePlayer(socket, token, name) {
    return {
      token,
      userId: socket.data?.authUser?.id ?? null,
      playerId: randomUUID(),
      name: name.trim(),
      socketId: socket.id,
      seat: 0,
      connected: true,
      disconnectedAt: 0,
      ready: false,
      eliminated: false,
    };
  }

  snapshot(room) {
    return {
      roomCode: room.code,
      roomName: room.roomName,
      gameType: room.gameType,
      hostPlayerId: room.hostPlayerId,
      maxPlayers: room.settings.maxPlayers,
      settings: room.settings,
      hasPassword: Boolean(room.password),
      status: room.status,
      players: room.players.map((player) => ({
        seat: player.seat,
        playerId: player.playerId,
        name: player.name,
        isHost: player.playerId === room.hostPlayerId,
        ready: player.ready,
        connected: player.connected,
        eliminated: player.eliminated,
      })),
    };
  }

  broadcastRoom(room) {
    this.io.to(room.code).emit("arcade:room", this.snapshot(room));
    this.publishLobbyRoom(room);
    if (room.status === "finished" && room.matchId && room.persistedMatchId !== room.matchId) {
      room.matchEndedAt ||= this.now();
      room.persistedMatchId = room.matchId;
      const matchResult = this.persistence?.recordMatch(matchResultForRoom(room, room.gameType));
      if (matchResult) void matchResult.catch((error) => console.error("Could not persist a completed arcade match", { roomCode: room.code, gameType: room.gameType, error }));
    }
  }

  syncOpenLobbies() {
    for (const room of this.rooms.values()) this.publishLobbyRoom(room);
  }

  publishLobbyRoom(room) {
    const result = this.persistence?.syncLobbyRoom({
      code: room.code,
      gameType: room.gameType,
      roomName: room.roomName,
      hostUserId: room.players.find((player) => player.playerId === room.hostPlayerId)?.userId ?? null,
      players: room.players,
      maxPlayers: room.settings.maxPlayers,
      status: room.status,
      hasPassword: Boolean(room.password),
    });
    if (result) void result.catch((error) => console.error("Could not update the public arcade lobby directory", { roomCode: room.code, error }));
  }

  broadcastState(room) {
    for (const player of room.players) {
      if (player.socketId && player.connected) this.sendStateToPlayer(room, player);
    }
  }

  sendStateToPlayer(room, player) {
    if (!player.socketId) return;
    const socket = this.io.sockets.sockets.get(player.socketId);
    if (!socket) return;
    const state = room.gameType === "imposter"
      ? publicImposterState(room.game, player.playerId)
      : { ...room.game, selfPlayerId: player.playerId };
    this.metrics?.recordSnapshot(state);
    socket.emit("arcade:state", state);
  }

  attach(socket, room) {
    socket.join(room.code);
    this.socketRooms.set(socket.id, room.code);
  }

  getPlayer(socketId) {
    const room = this.rooms.get(this.socketRooms.get(socketId));
    return { room, player: room?.players.find((entry) => entry.socketId === socketId) };
  }

  findPlayerByToken(token) {
    for (const room of this.rooms.values()) {
      const player = room.players.find((entry) => entry.token === token);
      if (player) return { room, player };
    }
    return null;
  }

  activeImposterIds(game) {
    return game.players.filter((player) => !player.eliminated && player.connected).map((player) => player.playerId);
  }

  allActiveImposterVotesIn(game) {
    const active = game.players.filter((player) => !player.eliminated && player.connected);
    return active.length > 0 && active.every((player) => Object.prototype.hasOwnProperty.call(game.votes, player.playerId));
  }

  allActiveImposterDiscussionSkipsIn(game) {
    const active = game.players.filter((player) => !player.eliminated && player.connected);
    return active.length > 0 && active.every((player) =>
      Object.prototype.hasOwnProperty.call(game.discussionSkipVotesByPlayerId ?? {}, player.playerId));
  }

  allActiveImposterVotingSkipsIn(game) {
    const active = game.players.filter((player) => !player.eliminated && player.connected);
    return active.length > 0 && active.every((player) =>
      Object.prototype.hasOwnProperty.call(game.votingSkipVotesByPlayerId ?? {}, player.playerId));
  }

  maybeResolveVote(room) {
    if (this.allActiveImposterVotesIn(room.game)) room.game = resolveImposterVote(room.game, this.now());
  }

  syncEliminated(room) {
    if (!room.game) return;
    for (const player of room.players) {
      const statePlayer = room.game.players.find((entry) => entry.playerId === player.playerId);
      if (statePlayer) player.eliminated = statePlayer.eliminated;
    }
  }

  destroy(room) {
    this.rooms.delete(room.code);
    const removed = this.persistence?.removeLobbyRoom(room.code);
    if (removed) void removed.catch((error) => console.error("Could not remove a public arcade lobby", { roomCode: room.code, error }));
    for (const player of room.players) {
      if (player.socketId) {
        this.socketRooms.delete(player.socketId);
        this.io.sockets.sockets.get(player.socketId)?.leave(room.code);
      }
    }
  }
}
