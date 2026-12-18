import { randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { CHARACTERS, PRESET_COSMETICS, createMatch, stepMatch } from "../../shared/combat.js";
import { matchResult as matchResultForRoom } from "./SupabaseService.js";

const TOKEN_PATTERN = /^[a-zA-Z0-9._-]{16,80}$/;
const CHARACTER_IDS = new Set(CHARACTERS.map((character) => character.id));
const MATCH_FORMATS = new Set([1, 2, 3, 4, 5, 6]);
const MAP_IDS = new Set(["neon-city", "ancient-temple", "volcanic-battleground", "frozen-kingdom", "shadow-fortress"]);
const MATCH_MODES = new Set(["elimination", "team-deathmatch"]);
const SIMULATION_STEP = 1 / 60;
const MAX_SIMULATION_STEPS_PER_TICK = 6;
const INPUT_FIELDS = new Set([
  "left", "right", "jump", "crouch", "block", "dash", "lightPunch", "heavyPunch",
  "kick", "heavyKick", "sweep", "jumpAttack", "dashAttack", "special", "secondarySpecial",
  "ultimate", "spiritBlast", "shadowRush", "skyBreaker", "dropDown",
]);
const EDGE_INPUTS = new Set([
  "jump", "crouch", "dash", "lightPunch", "heavyPunch", "kick", "heavyKick", "sweep",
  "jumpAttack", "dashAttack", "special", "secondarySpecial", "ultimate", "spiritBlast",
  "shadowRush", "skyBreaker", "dropDown",
]);

function validToken(token) {
  return typeof token === "string" && TOKEN_PATTERN.test(token);
}

function validCharacter(characterId) {
  return typeof characterId === "string" && CHARACTER_IDS.has(characterId);
}

function validNickname(value) {
  return typeof value === "string" && value.trim().length >= 3 && value.trim().length <= 16 &&
    /^[a-zA-Z0-9 _.-]+$/.test(value.trim());
}

function cleanRoomName(value) {
  if (typeof value !== "string") return "Pixel Clash Arena";
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 32);
  return cleaned || "Pixel Clash Arena";
}

function makePassword(password) {
  if (password === undefined || password === "") return null;
  if (typeof password !== "string") return undefined;
  if (password.length > 64) return undefined;
  const salt = randomBytes(16);
  return { salt, hash: scryptSync(password, salt, 32) };
}

function passwordMatches(credentials, password) {
  if (!credentials) return !password;
  if (typeof password !== "string" || password.length > 64) return false;
  const candidate = scryptSync(password, credentials.salt, 32);
  return timingSafeEqual(credentials.hash, candidate);
}

function normalizeSettings(value = {}) {
  if (!value || typeof value !== "object" || Array.isArray(value)) value = {};
  const format = MATCH_FORMATS.has(value.format) ? value.format : 1;
  return {
    roomName: cleanRoomName(value.roomName),
    format,
    maxPlayers: format * 2,
    mapId: MAP_IDS.has(value.mapId) ? value.mapId : "neon-city",
    durationSeconds: Number.isInteger(value.durationSeconds) && value.durationSeconds >= 60 && value.durationSeconds <= 600
      ? value.durationSeconds
      : 180,
    friendlyFire: Boolean(value.friendlyFire),
    allowSpectators: value.allowSpectators !== false,
    mode: MATCH_MODES.has(value.mode) ? value.mode : "elimination",
    respawnDelay: Number.isInteger(value.respawnDelay) && value.respawnDelay >= 1 && value.respawnDelay <= 15
      ? value.respawnDelay
      : 5,
  };
}

function sanitizeCosmetics(value = {}, characterId = "blaze") {
  if (!value || typeof value !== "object") value = {};
  const isColor = (color) => typeof color === "string" && /^#[\da-fA-F]{6}$/.test(color);
  const character = CHARACTERS.find((item) => item.id === characterId) ?? CHARACTERS[0];
  const defaults = PRESET_COSMETICS[character.id] ?? PRESET_COSMETICS.blaze;
  return {
    primary: isColor(value.primary) ? value.primary : character.color,
    accent: isColor(value.accent) ? value.accent : character.accent,
    skin: isColor(value.skin) ? value.skin : defaults.skin,
    hair: isColor(value.hair) ? value.hair : defaults.hair,
    hairStyle: ["short", "spiky", "long"].includes(value.hairStyle) ? value.hairStyle : defaults.hairStyle,
    headband: value.headband === true,
    height: [0.9, 1, 1.1].includes(value.height) ? value.height : defaults.height,
    pants: isColor(value.pants) ? value.pants : defaults.pants,
    shoes: isColor(value.shoes) ? value.shoes : defaults.shoes,
    outfitStyle: ["classic", "jacket", "armor"].includes(value.outfitStyle) ? value.outfitStyle : defaults.outfitStyle,
    pantsStyle: ["trousers", "shorts"].includes(value.pantsStyle) ? value.pantsStyle : defaults.pantsStyle,
    mask: value.mask === true,
    gloves: value.gloves === true,
  };
}

function makePlayer(socket, token, characterId, seat, cosmetics, name, team) {
  return {
    token,
    userId: socket.data?.authUser?.id ?? null,
    playerId: randomUUID(),
    name,
    socketId: socket.id,
    connected: true,
    characterId: validCharacter(characterId) ? characterId : "blaze",
    ready: false,
    input: {},
    pendingActions: new Set(),
    seat,
    team,
    cosmetics: sanitizeCosmetics(cosmetics, characterId),
  };
}

export class RoomManager {
  constructor(io, { now = Date.now, codeGenerator = () => `PX-${randomInt(10000, 100000)}`, metrics, persistence } = {}) {
    this.io = io;
    this.now = now;
    this.codeGenerator = codeGenerator;
    this.metrics = metrics;
    this.persistence = persistence;
    this.rooms = new Map();
    this.socketRooms = new Map();
    this.quickMatchRoom = null;
  }

  create(socket, { token, characterId, cosmetics, name, settings = {} } = {}) {
    if (!validToken(token)) return { ok: false, error: "Invalid player session. Refresh and try again." };
    if (this.findPlayerByToken(token)) return { ok: false, error: "This player session is already in a room." };
    if (!validNickname(name)) return { ok: false, error: "Nickname must be 3-16 characters using letters, numbers, spaces, dots, underscores, or hyphens." };
    const roomSettings = settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {};
    const options = normalizeSettings(roomSettings);
    const password = makePassword(roomSettings.password);
    if (password === undefined) return { ok: false, error: "Room passwords must be 64 characters or fewer." };
    let code;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      code = this.codeGenerator();
      if (!this.rooms.has(code)) break;
      code = null;
    }
    if (!code) return { ok: false, error: "Could not create a room. Please try again." };
    const now = this.now();
    const room = {
      code,
      players: [makePlayer(socket, token, characterId, 0, cosmetics, name.trim(), "red")],
      hostPlayerId: null,
      settings: options,
      password,
      status: "waiting",
      createdAt: now,
      expiresAt: now + 15 * 60_000,
      countdownEndsAt: 0,
      matchRound: 0,
      pausedUntil: 0,
      pausedFrom: null,
      lastTickAt: now,
      lastBroadcastAt: now,
      simulationAccumulator: 0,
      match: null,
      matchId: null,
      matchStartedAt: 0,
      matchEndedAt: 0,
      persistedMatchId: null,
      rematchVotes: new Set(),
    };
    room.hostPlayerId = room.players[0].playerId;
    this.rooms.set(code, room);
    this.attach(socket, room);
    this.broadcastRoom(room);
    return { ok: true, roomCode: code, seat: 0 };
  }

  join(socket, { token, characterId, roomCode, cosmetics, name, password = "" } = {}) {
    if (!validToken(token)) return { ok: false, error: "Invalid player session. Refresh and try again." };
    if (this.findPlayerByToken(token)) return { ok: false, error: "This player session is already in a room." };
    if (!validNickname(name)) return { ok: false, error: "Nickname must be 3-16 characters using letters, numbers, spaces, dots, underscores, or hyphens." };
    if (typeof roomCode !== "string" || !/^PX-\d{5}$/.test(roomCode.trim().toUpperCase())) {
      return { ok: false, error: "Enter a valid room code, such as PX-72841." };
    }
    const room = this.rooms.get(roomCode.trim().toUpperCase());
    if (!room || this.now() >= room.expiresAt) return { ok: false, error: "Room not found or expired." };
    if (!["waiting", "lobby"].includes(room.status) || room.players.length >= room.settings.maxPlayers) {
      return { ok: false, error: "This room is full or the match has started." };
    }
    if (!passwordMatches(room.password, password)) return { ok: false, error: "Incorrect room password." };
    const redCount = room.players.filter((player) => player.team === "red").length;
    const blueCount = room.players.length - redCount;
    const team = redCount <= blueCount ? "red" : "blue";
    room.players.push(makePlayer(socket, token, characterId, room.players.length, cosmetics, name.trim(), team));
    room.status = "lobby";
    room.expiresAt = this.now() + 15 * 60_000;
    this.attach(socket, room);
    this.broadcastRoom(room);
    return { ok: true, roomCode: room.code, seat: room.players.length - 1 };
  }

  quickMatch(socket, { token, characterId, cosmetics, name } = {}) {
    const queued = this.quickMatchRoom && this.rooms.get(this.quickMatchRoom);
    if (queued && queued.status === "waiting" && queued.players.length === 1 && queued.players[0].connected) {
      const result = this.join(socket, { token, characterId, cosmetics, name, roomCode: queued.code });
      if (result.ok) this.quickMatchRoom = null;
      return result;
    }
    if (queued) this.destroy(queued);
    const result = this.create(socket, { token, characterId, cosmetics, name });
    if (result.ok) this.quickMatchRoom = result.roomCode;
    return result;
  }

  setCharacter(socket, characterId, cosmetics) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || !player) return { ok: false, error: "You are not in a room." };
    if (!validCharacter(characterId)) return { ok: false, error: "Unknown fighter." };
    if (!["waiting", "lobby"].includes(room.status)) return { ok: false, error: "Fighter selection is locked after the match starts." };
    player.characterId = characterId;
    player.cosmetics = sanitizeCosmetics(cosmetics, characterId);
    player.ready = false;
    if (room.status === "countdown") {
      room.status = "lobby";
      room.countdownEndsAt = 0;
    }
    this.broadcastRoom(room);
    return { ok: true };
  }

  setTeam(socket, team) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || !player) return { ok: false, error: "You are not in a room." };
    if (!["red", "blue"].includes(team)) return { ok: false, error: "Choose Team Red or Team Blue." };
    if (!["waiting", "lobby"].includes(room.status)) return { ok: false, error: "Teams are locked after the match starts." };
    player.team = team;
    player.ready = false;
    if (room.status === "countdown") {
      room.status = "lobby";
      room.countdownEndsAt = 0;
    }
    this.broadcastRoom(room);
    return { ok: true };
  }

  setSettings(socket, value) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || !player) return { ok: false, error: "You are not in a room." };
    if (player.playerId !== room.hostPlayerId) return { ok: false, error: "Only the room host can change settings." };
    if (!["waiting", "lobby"].includes(room.status)) return { ok: false, error: "Room settings are locked after the match starts." };
    if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, error: "Invalid room settings." };
    const settings = normalizeSettings({ ...room.settings, ...value });
    if (room.players.length > settings.maxPlayers) return { ok: false, error: "The selected format cannot hold the current players." };
    let password = room.password;
    if (Object.prototype.hasOwnProperty.call(value, "password")) {
      password = makePassword(value.password);
      if (password === undefined) return { ok: false, error: "Room passwords must be 64 characters or fewer." };
    }
    room.settings = settings;
    room.password = password;
    room.players.forEach((entry) => { entry.ready = false; });
    if (room.status === "countdown") {
      room.status = "lobby";
      room.countdownEndsAt = 0;
    }
    if (room.players.length === 1) room.status = "waiting";
    this.broadcastRoom(room);
    return { ok: true };
  }

  setReady(socket, ready) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || !player) return { ok: false, error: "You are not in a room." };
    if (room.players.length < 2 || !["lobby", "countdown"].includes(room.status)) {
      return { ok: false, error: "Waiting for another player to join." };
    }
    player.ready = Boolean(ready);
    if (player.ready) {
      const redCount = room.players.filter((entry) => entry.team === "red").length;
      const blueCount = room.players.length - redCount;
      if (redCount > room.settings.format || blueCount > room.settings.format || Math.abs(redCount - blueCount) > 1) {
        player.ready = false;
        this.broadcastRoom(room);
        return { ok: false, error: "Teams must be balanced before the match can start." };
      }
    }
    if (!player.ready && room.status === "countdown") {
      room.status = "lobby";
      room.countdownEndsAt = 0;
    } else if (room.players.every((entry) => entry.ready && entry.connected)) {
      room.status = "countdown";
      room.countdownEndsAt = this.now() + 3_000;
    }
    this.broadcastRoom(room);
    return { ok: true };
  }

  setInput(socket, input) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || !player || room.status !== "fight") return { ok: false, error: "No active match." };
    if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length > INPUT_FIELDS.size) {
      return { ok: false, error: "Invalid input packet." };
    }
    for (const [key, value] of Object.entries(input)) {
      if (!INPUT_FIELDS.has(key) || typeof value !== "boolean") return { ok: false, error: "Invalid input packet." };
    }
    for (const key of EDGE_INPUTS) {
      if (input[key] && !player.input[key]) player.pendingActions.add(key);
    }
    player.input = { ...input };
    return { ok: true };
  }

  voteRematch(socket, vote) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || !player || room.status !== "finished") return { ok: false, error: "The match is not finished." };
    if (!vote) {
      room.rematchVotes.delete(player.token);
    } else {
      room.rematchVotes.add(player.token);
    }
    if (room.players.every((entry) => room.rematchVotes.has(entry.token) && entry.connected)) {
      room.players.forEach((entry) => { entry.ready = true; });
      room.rematchVotes.clear();
      room.status = "countdown";
      room.countdownEndsAt = this.now() + 3_000;
    }
    this.broadcastRoom(room);
    return { ok: true };
  }

  leave(socket) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || !player) return { ok: true };
    this.io.to(room.code).emit("room:ended", { message: "A player left the room." });
    this.destroy(room);
    return { ok: true };
  }

  resume(socket, token) {
    if (!validToken(token)) return null;
    const found = this.findPlayerByToken(token);
    if (!found || this.now() >= found.room.expiresAt) return null;
    const { room, player } = found;
    if (player.userId && player.userId !== socket.data?.authUser?.id) return null;
    if (!player.userId && socket.data?.authUser?.id && ["waiting", "lobby"].includes(room.status)) {
      player.userId = socket.data.authUser.id;
    }
    const oldSocketId = player.socketId;
    if (oldSocketId && oldSocketId !== socket.id) {
      this.socketRooms.delete(oldSocketId);
      this.io.sockets.sockets.get(oldSocketId)?.disconnect(true);
    }
    player.socketId = socket.id;
    player.connected = true;
    player.reconnectExpiresAt = 0;
    this.attach(socket, room);
    if (room.status === "paused" && room.players.every((entry) => entry.connected)) {
      room.status = room.pausedFrom ?? "fight";
      room.pausedFrom = null;
      room.pausedUntil = 0;
      room.lastTickAt = this.now();
    }
    socket.emit("room:resumed", { roomCode: room.code, seat: player.seat });
    this.broadcastRoom(room);
    if (room.match) this.emitMatchState(room);
    return { roomCode: room.code };
  }

  disconnect(socket) {
    const code = this.socketRooms.get(socket.id);
    this.socketRooms.delete(socket.id);
    const room = this.rooms.get(code);
    if (!room) return;
    const player = room.players.find((entry) => entry.socketId === socket.id);
    if (!player) return;
    player.connected = false;
    player.socketId = null;
    player.reconnectExpiresAt = this.now() + 20_000;
    player.input = {};
    player.pendingActions.clear();
    if (room.hostPlayerId === player.playerId) {
      room.hostPlayerId = room.players.find((entry) => entry.connected)?.playerId ?? player.playerId;
    }
    if (["fight", "countdown"].includes(room.status)) {
      room.pausedFrom = room.status;
      room.status = "paused";
      room.pausedUntil = this.now() + 20_000;
    }
    this.broadcastRoom(room);
    this.io.to(room.code).emit("room:notice", { message: "Opponent disconnected. Waiting up to 20 seconds for reconnection." });
  }

  tick() {
    const now = this.now();
    for (const room of this.rooms.values()) {
      if (now >= room.expiresAt) {
        this.destroy(room);
        continue;
      }
      if (room.status === "paused") {
        if (now >= room.pausedUntil) {
          this.io.to(room.code).emit("room:ended", { message: "Opponent did not reconnect in time." });
          this.destroy(room);
        }
        continue;
      }
      if (room.status === "countdown" && now >= room.countdownEndsAt) {
        const redCount = room.players.filter((player) => player.team === "red").length;
        const blueCount = room.players.length - redCount;
        if (!room.players.every((player) => player.ready && player.connected) ||
            redCount > room.settings.format || blueCount > room.settings.format ||
            Math.abs(redCount - blueCount) > 1) {
          room.status = "lobby";
          room.countdownEndsAt = 0;
          this.broadcastRoom(room);
          continue;
        }
        room.status = "fight";
        room.matchId = randomUUID();
        room.matchStartedAt = now;
        room.matchEndedAt = 0;
        room.persistedMatchId = null;
        room.match = createMatch({
          mode: "online",
          players: room.players.map((player) => ({
            seat: player.seat,
            playerId: player.playerId,
            name: player.name,
            characterId: player.characterId,
            team: player.team,
            cosmetics: player.cosmetics,
          })),
          format: room.settings.format,
          mapId: room.settings.mapId,
          durationSeconds: room.settings.durationSeconds,
          friendlyFire: room.settings.friendlyFire,
          matchMode: room.settings.mode,
          respawnDelay: room.settings.respawnDelay,
        });
        room.match.roundId = ++room.matchRound;
        room.simulationAccumulator = 0;
        room.match.fighters.forEach((fighter, index) => {
          const cosmetics = room.players[index].cosmetics;
          fighter.cosmetics = cosmetics;
          fighter.color = cosmetics.primary;
          fighter.accent = cosmetics.accent;
        });
        room.lastTickAt = now;
        this.broadcastRoom(room);
        this.emitMatchState(room);
      } else if (room.status === "fight") {
        const dt = Math.min(0.1, Math.max(0, (now - room.lastTickAt) / 1000));
        room.lastTickAt = now;
        room.simulationAccumulator += dt;
        let simulationSteps = 0;
        while (room.simulationAccumulator >= SIMULATION_STEP &&
               simulationSteps < MAX_SIMULATION_STEPS_PER_TICK &&
               room.match.status === "fight") {
          const tickInputs = room.players.map((player) => {
            const input = { ...player.input };
            for (const action of player.pendingActions) input[action] = true;
            return input;
          });
          stepMatch(room.match, tickInputs, {}, SIMULATION_STEP);
          room.players.forEach((player) => player.pendingActions.clear());
          room.simulationAccumulator -= SIMULATION_STEP;
          simulationSteps += 1;
        }
        if (room.match.status !== "fight") room.simulationAccumulator = 0;
        if (now - room.lastBroadcastAt >= 33) {
          room.lastBroadcastAt = now;
          this.emitMatchState(room);
        }
        if (room.match.status === "finished") {
          room.status = "finished";
          room.matchEndedAt = now;
          room.expiresAt = now + 10 * 60_000;
          this.broadcastRoom(room);
          this.emitMatchState(room);
        }
      }
    }
  }

  snapshot(room) {
    return {
      roomCode: room.code,
      roomName: room.settings.roomName,
      hostPlayerId: room.hostPlayerId,
      format: room.settings.format,
      maxPlayers: room.settings.maxPlayers,
      mapId: room.settings.mapId,
      durationSeconds: room.settings.durationSeconds,
      friendlyFire: room.settings.friendlyFire,
      allowSpectators: room.settings.allowSpectators,
      mode: room.settings.mode,
      hasPassword: Boolean(room.password),
      status: room.status,
      countdownEndsAt: room.countdownEndsAt,
      players: room.players.map((player, index) => ({
        seat: index,
        playerId: player.playerId,
        name: player.name,
        team: player.team,
        isHost: player.playerId === room.hostPlayerId,
        characterId: player.characterId,
        cosmetics: player.cosmetics,
        ready: player.ready,
        connected: player.connected,
        rematchRequested: room.rematchVotes.has(player.token),
      })),
    };
  }

  broadcastRoom(room) {
    this.io.to(room.code).emit("room:update", this.snapshot(room));
    this.publishLobbyRoom(room);
    if (room.status === "finished" && room.matchId && room.persistedMatchId !== room.matchId) {
      room.matchEndedAt ||= this.now();
      room.persistedMatchId = room.matchId;
      const matchResult = this.persistence?.recordMatch(matchResultForRoom(room));
      if (matchResult) void matchResult.catch((error) => console.error("Could not persist a completed Pixel Clash match", { roomCode: room.code, error }));
    }
  }

  syncOpenLobbies() {
    for (const room of this.rooms.values()) this.publishLobbyRoom(room);
  }

  publishLobbyRoom(room) {
    const result = this.persistence?.syncLobbyRoom({
      code: room.code,
      gameType: "online",
      roomName: room.settings.roomName,
      hostUserId: room.players.find((player) => player.playerId === room.hostPlayerId)?.userId ?? null,
      players: room.players,
      maxPlayers: room.settings.maxPlayers,
      status: room.status,
      hasPassword: Boolean(room.password),
    });
    if (result) void result.catch((error) => console.error("Could not update the public lobby directory", { roomCode: room.code, error }));
  }

  emitMatchState(room) {
    this.metrics?.recordSnapshot(room.match, room.players.filter((player) => player.connected).length);
    this.io.to(room.code).emit("match:state", room.match);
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

  destroy(room) {
    this.rooms.delete(room.code);
    const removed = this.persistence?.removeLobbyRoom(room.code);
    if (removed) void removed.catch((error) => console.error("Could not remove a public Pixel Clash lobby", { roomCode: room.code, error }));
    if (this.quickMatchRoom === room.code) this.quickMatchRoom = null;
    for (const player of room.players) {
      if (player.socketId) {
        this.socketRooms.delete(player.socketId);
        this.io.sockets.sockets.get(player.socketId)?.leave(room.code);
      }
    }
  }
}
