import { randomInt } from "node:crypto";
import { CHARACTERS, createMatch, stepMatch } from "../../shared/combat.js";

const TOKEN_PATTERN = /^[a-zA-Z0-9._-]{16,80}$/;
const CHARACTER_IDS = new Set(["blaze", "shadow", "titan"]);

function validToken(token) {
  return typeof token === "string" && TOKEN_PATTERN.test(token);
}

function validCharacter(characterId) {
  return typeof characterId === "string" && CHARACTER_IDS.has(characterId);
}

function sanitizeCosmetics(value = {}, characterId = "blaze") {
  if (!value || typeof value !== "object") value = {};
  const isColor = (color) => typeof color === "string" && /^#[\da-fA-F]{6}$/.test(color);
  const character = CHARACTERS.find((item) => item.id === characterId) ?? CHARACTERS[0];
  return {
    primary: isColor(value.primary) ? value.primary : character.color,
    accent: isColor(value.accent) ? value.accent : character.accent,
    skin: isColor(value.skin) ? value.skin : "#e6b287",
    hair: isColor(value.hair) ? value.hair : "#292437",
    hairStyle: ["short", "spiky", "long"].includes(value.hairStyle) ? value.hairStyle : "spiky",
    headband: Boolean(value.headband),
    height: [0.9, 1, 1.1].includes(value.height) ? value.height : 1,
  };
}

function makePlayer(socket, token, characterId, seat, cosmetics) {
  return {
    token,
    socketId: socket.id,
    connected: true,
    characterId: validCharacter(characterId) ? characterId : "blaze",
    ready: false,
    input: {},
    seat,
    cosmetics: sanitizeCosmetics(cosmetics, characterId),
  };
}

export class RoomManager {
  constructor(io, { now = Date.now, codeGenerator = () => `PX-${randomInt(10000, 100000)}` } = {}) {
    this.io = io;
    this.now = now;
    this.codeGenerator = codeGenerator;
    this.rooms = new Map();
    this.socketRooms = new Map();
    this.quickMatchRoom = null;
  }

  create(socket, { token, characterId, cosmetics } = {}) {
    if (!validToken(token)) return { ok: false, error: "Invalid player session. Refresh and try again." };
    if (this.findPlayerByToken(token)) return { ok: false, error: "This player session is already in a room." };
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
      players: [makePlayer(socket, token, characterId, 0, cosmetics)],
      status: "waiting",
      createdAt: now,
      expiresAt: now + 15 * 60_000,
      countdownEndsAt: 0,
      matchRound: 0,
      pausedUntil: 0,
      pausedFrom: null,
      lastTickAt: now,
      lastBroadcastAt: now,
      match: null,
      rematchVotes: new Set(),
    };
    this.rooms.set(code, room);
    this.attach(socket, room);
    this.broadcastRoom(room);
    return { ok: true, roomCode: code, seat: 0 };
  }

  join(socket, { token, characterId, roomCode, cosmetics } = {}) {
    if (!validToken(token)) return { ok: false, error: "Invalid player session. Refresh and try again." };
    if (this.findPlayerByToken(token)) return { ok: false, error: "This player session is already in a room." };
    if (typeof roomCode !== "string" || !/^PX-\d{5}$/.test(roomCode.trim().toUpperCase())) {
      return { ok: false, error: "Enter a valid room code, such as PX-72841." };
    }
    const room = this.rooms.get(roomCode.trim().toUpperCase());
    if (!room || this.now() >= room.expiresAt) return { ok: false, error: "Room not found or expired." };
    if (!room.players[0]?.connected) return { ok: false, error: "Room host is reconnecting. Please try again shortly." };
    if (room.status !== "waiting" || room.players.length >= 2) return { ok: false, error: "This room is full or the match has started." };
    room.players.push(makePlayer(socket, token, characterId, 1, cosmetics));
    room.status = "lobby";
    room.expiresAt = this.now() + 15 * 60_000;
    this.attach(socket, room);
    this.broadcastRoom(room);
    return { ok: true, roomCode: room.code, seat: 1 };
  }

  quickMatch(socket, { token, characterId, cosmetics } = {}) {
    const queued = this.quickMatchRoom && this.rooms.get(this.quickMatchRoom);
    if (queued && queued.status === "waiting" && queued.players.length === 1 && queued.players[0].connected) {
      const result = this.join(socket, { token, characterId, cosmetics, roomCode: queued.code });
      if (result.ok) this.quickMatchRoom = null;
      return result;
    }
    if (queued) this.destroy(queued);
    const result = this.create(socket, { token, characterId, cosmetics });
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
    this.broadcastRoom(room);
    return { ok: true };
  }

  setReady(socket, ready) {
    const { room, player } = this.getPlayer(socket.id);
    if (!room || !player) return { ok: false, error: "You are not in a room." };
    if (room.players.length !== 2 || !["lobby", "countdown"].includes(room.status)) {
      return { ok: false, error: "Waiting for another player to join." };
    }
    player.ready = Boolean(ready);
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
    if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length > 16) {
      return { ok: false, error: "Invalid input packet." };
    }
    const allowed = new Set(["left", "right", "jump", "crouch", "block", "dash", "lightPunch", "heavyPunch", "kick", "heavyKick", "sweep", "jumpAttack", "dashAttack", "special", "ultimate"]);
    for (const [key, value] of Object.entries(input)) {
      if (!allowed.has(key) || typeof value !== "boolean") return { ok: false, error: "Invalid input packet." };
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
    if (room.match) socket.emit("match:state", room.match);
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
        room.status = "fight";
        room.match = createMatch({
          mode: "online",
          characterA: room.players[0].characterId,
          characterB: room.players[1].characterId,
          names: ["PLAYER 1", "PLAYER 2"],
        });
        room.match.roundId = ++room.matchRound;
        room.match.fighters.forEach((fighter, index) => {
          const cosmetics = room.players[index].cosmetics;
          fighter.cosmetics = cosmetics;
          fighter.color = cosmetics.primary;
          fighter.accent = cosmetics.accent;
        });
        room.lastTickAt = now;
        this.broadcastRoom(room);
        this.io.to(room.code).emit("match:state", room.match);
      } else if (room.status === "fight") {
        const dt = Math.min(0.05, Math.max(0, (now - room.lastTickAt) / 1000));
        room.lastTickAt = now;
        stepMatch(room.match, room.players[0].input, room.players[1].input, dt);
        if (now - room.lastBroadcastAt >= 33) {
          room.lastBroadcastAt = now;
          this.io.to(room.code).emit("match:state", room.match);
        }
        if (room.match.status === "finished") {
          room.status = "finished";
          room.expiresAt = now + 10 * 60_000;
          this.broadcastRoom(room);
          this.io.to(room.code).emit("match:state", room.match);
        }
      }
    }
  }

  snapshot(room) {
    return {
      roomCode: room.code,
      status: room.status,
      countdownEndsAt: room.countdownEndsAt,
      players: room.players.map((player, index) => ({
        seat: index,
        name: `PLAYER ${index + 1}`,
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
    if (this.quickMatchRoom === room.code) this.quickMatchRoom = null;
    for (const player of room.players) {
      if (player.socketId) {
        this.socketRooms.delete(player.socketId);
        this.io.sockets.sockets.get(player.socketId)?.leave(room.code);
      }
    }
  }
}
