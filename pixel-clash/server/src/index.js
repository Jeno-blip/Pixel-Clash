import express from "express";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { RoomManager } from "./RoomManager.js";
import { ArcadeRoomManager } from "./ArcadeRoomManager.js";
import { PerformanceMonitor } from "./PerformanceMonitor.js";
import { SupabaseService } from "./SupabaseService.js";
import { accountApi } from "./accountApi.js";

const envPath = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(envPath)) process.loadEnvFile(envPath);

const port = Number(process.env.PORT ?? 3001);
const configuredOrigins = (process.env.ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const developmentOrigins = ["http://localhost:5173", "http://127.0.0.1:5173"];
const allowedOrigins = new Set(configuredOrigins.length ? configuredOrigins : developmentOrigins);

function originAllowed(origin) {
  if (!origin) return true;
  if (allowedOrigins.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    return ["localhost", "127.0.0.1"].includes(parsed.hostname) ||
      /\.vercel\.app$/i.test(parsed.hostname);
  } catch {
    return false;
  }
}

const app = express();
app.disable("x-powered-by");
app.get("/health", (_request, response) => {
  response.json({ status: "ok", service: "pixel-clash-realtime" });
});

const persistence = new SupabaseService();
app.use("/api", (request, response, next) => {
  const origin = request.headers.origin;
  if (origin && !originAllowed(origin)) {
    response.status(403).json({ error: "Origin is not allowed." });
    return;
  }
  if (origin) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Vary", "Origin");
  }
  response.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
  if (request.method === "OPTIONS") {
    response.sendStatus(204);
    return;
  }
  next();
});
app.use(express.json({ limit: "16kb" }));
app.use("/api", accountApi(persistence));

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin(origin, callback) {
      callback(originAllowed(origin) ? null : new Error("Origin is not allowed"), originAllowed(origin));
    },
    methods: ["GET", "POST"],
  },
  allowRequest(request, callback) {
    const origin = request.headers.origin;
    callback(null, originAllowed(origin));
  },
  maxHttpBufferSize: 8_192,
  pingInterval: 10_000,
  pingTimeout: 8_000,
});
const performanceMonitor = new PerformanceMonitor();
const performanceMonitoringEnabled = process.env.NODE_ENV !== "production";
const rooms = new RoomManager(io, { metrics: performanceMonitor, persistence });
const arcadeRooms = new ArcadeRoomManager(io, { metrics: performanceMonitor, persistence });

function validPayload(value) {
  return value && typeof value === "object" && !Array.isArray(value);
}

function limited(socket, event, maxCount, windowMs) {
  const now = Date.now();
  const rates = socket.data.rates ?? (socket.data.rates = new Map());
  const entry = rates.get(event) ?? { start: now, count: 0 };
  if (now - entry.start >= windowMs) {
    entry.start = now;
    entry.count = 0;
  }
  entry.count += 1;
  rates.set(event, entry);
  return entry.count <= maxCount;
}

function acknowledge(callback, result) {
  if (typeof callback === "function") callback(result);
}

function clashRoomConflict(socket, payload) {
  return Boolean(arcadeRooms.getPlayer(socket.id).room || arcadeRooms.findPlayerByToken(payload?.token));
}

function arcadeRoomConflict(socket, payload) {
  return Boolean(rooms.getPlayer(socket.id).room || rooms.findPlayerByToken(payload?.token));
}

io.use(async (socket, next) => {
  const accessToken = socket.handshake.auth?.accessToken;
  if (accessToken === undefined || accessToken === null || accessToken === "") {
    next();
    return;
  }
  if (typeof accessToken !== "string" || !persistence.enabled) {
    next(new Error("Account authentication is unavailable."));
    return;
  }
  try {
    socket.data.authUser = await persistence.verifyAccessToken(accessToken);
    next();
  } catch {
    next(new Error("Account session is invalid or expired."));
  }
});

io.on("connection", (socket) => {
  socket.onAny(() => performanceMonitor.recordSocketEvent());
  const token = socket.handshake.auth?.playerToken;
  if (typeof token === "string") {
    const resumedRoom = rooms.resume(socket, token) || arcadeRooms.resume(socket, token);
    if (resumedRoom) performanceMonitor.recordSuccessfulReconnection();
  }

  socket.on("performance:stats", (payload, callback) => {
    const respond = typeof payload === "function" ? payload : callback;
    if (!performanceMonitoringEnabled || !limited(socket, "performance:stats", 2, 1_000)) {
      return acknowledge(respond, { ok: false });
    }
    const connectedPlayers = [...rooms.rooms.values(), ...arcadeRooms.rooms.values()]
      .reduce((count, room) => count + room.players.filter((player) => player.connected).length, 0);
    acknowledge(respond, {
      ok: true,
      stats: performanceMonitor.getSnapshot({
        connectedPlayers,
        activeRooms: rooms.rooms.size + arcadeRooms.rooms.size,
      }),
    });
  });

  socket.on("performance:rtt", (payload) => {
    if (!performanceMonitoringEnabled || !limited(socket, "performance:rtt", 2, 1_000)) return;
    performanceMonitor.recordRtt(payload?.rttMs);
  });

  socket.on("performance:reconnect-attempts", (payload) => {
    if (!performanceMonitoringEnabled || !limited(socket, "performance:reconnect-attempts", 1, 5_000)) return;
    performanceMonitor.recordReconnectionAttempts(payload?.count);
  });

  socket.on("room:create", (payload, callback) => {
    if (!limited(socket, "room:create", 3, 10_000)) return acknowledge(callback, { ok: false, error: "Please wait before creating another room." });
    const data = validPayload(payload) ? payload : {};
    if (clashRoomConflict(socket, data)) return acknowledge(callback, { ok: false, error: "Leave your current game room before joining another." });
    acknowledge(callback, rooms.create(socket, data));
  });

  socket.on("room:join", (payload, callback) => {
    if (!limited(socket, "room:join", 8, 10_000)) return acknowledge(callback, { ok: false, error: "Too many join attempts. Please wait a moment." });
    const data = validPayload(payload) ? payload : {};
    if (clashRoomConflict(socket, data)) return acknowledge(callback, { ok: false, error: "Leave your current game room before joining another." });
    acknowledge(callback, rooms.join(socket, data));
  });

  socket.on("room:quick-match", (payload, callback) => {
    if (!limited(socket, "room:quick-match", 3, 10_000)) return acknowledge(callback, { ok: false, error: "Please wait before searching again." });
    const data = validPayload(payload) ? payload : {};
    if (clashRoomConflict(socket, data)) return acknowledge(callback, { ok: false, error: "Leave your current game room before joining another." });
    acknowledge(callback, rooms.quickMatch(socket, data));
  });

  socket.on("room:character", (payload, callback) => {
    if (!limited(socket, "room:character", 6, 2_000)) return acknowledge(callback, { ok: false, error: "Please slow down." });
    acknowledge(callback, rooms.setCharacter(socket, payload?.characterId, payload?.cosmetics));
  });

  socket.on("room:team", (payload, callback) => {
    if (!limited(socket, "room:team", 6, 2_000)) return acknowledge(callback, { ok: false, error: "Please slow down." });
    acknowledge(callback, rooms.setTeam(socket, payload?.team));
  });

  socket.on("room:settings", (payload, callback) => {
    if (!limited(socket, "room:settings", 4, 2_000)) return acknowledge(callback, { ok: false, error: "Please slow down." });
    acknowledge(callback, rooms.setSettings(socket, payload));
  });

  socket.on("room:ready", (payload, callback) => {
    if (!limited(socket, "room:ready", 5, 2_000)) return acknowledge(callback, { ok: false, error: "Please slow down." });
    acknowledge(callback, rooms.setReady(socket, payload?.ready));
  });

  socket.on("room:input", (payload) => {
    if (!limited(socket, "room:input", 45, 1_000)) return;
    if (!validPayload(payload)) return;
    rooms.setInput(socket, payload.input);
  });

  socket.on("room:ping", (payload, callback) => {
    if (!validPayload(payload)) return acknowledge(callback, { ok: false });
    if (!limited(socket, "room:ping", 2, 1_000)) return acknowledge(callback, { ok: false });
    acknowledge(callback, { ok: true });
  });

  socket.on("room:rematch", (payload, callback) => {
    if (!limited(socket, "room:rematch", 4, 2_000)) return acknowledge(callback, { ok: false, error: "Please slow down." });
    acknowledge(callback, rooms.voteRematch(socket, payload?.ready));
  });

  socket.on("room:leave", (callback) => {
    acknowledge(callback, rooms.leave(socket));
  });

  socket.on("arcade:create", (payload, callback) => {
    if (!limited(socket, "arcade:create", 3, 10_000)) return acknowledge(callback, { ok: false, error: "Please wait before creating another room." });
    const data = validPayload(payload) ? payload : {};
    if (arcadeRoomConflict(socket, data)) return acknowledge(callback, { ok: false, error: "Leave your current game room before joining another." });
    acknowledge(callback, arcadeRooms.create(socket, data));
  });

  socket.on("arcade:join", (payload, callback) => {
    if (!limited(socket, "arcade:join", 8, 10_000)) return acknowledge(callback, { ok: false, error: "Too many join attempts. Please wait a moment." });
    const data = validPayload(payload) ? payload : {};
    if (arcadeRoomConflict(socket, data)) return acknowledge(callback, { ok: false, error: "Leave your current game room before joining another." });
    acknowledge(callback, arcadeRooms.join(socket, data));
  });

  socket.on("arcade:settings", (payload, callback) => {
    if (!limited(socket, "arcade:settings", 4, 2_000)) return acknowledge(callback, { ok: false, error: "Please slow down." });
    acknowledge(callback, arcadeRooms.updateSettings(socket, payload));
  });

  socket.on("arcade:ready", (payload, callback) => {
    if (!limited(socket, "arcade:ready", 5, 2_000)) return acknowledge(callback, { ok: false, error: "Please slow down." });
    acknowledge(callback, arcadeRooms.setReady(socket, payload?.ready));
  });

  socket.on("arcade:start", (_payload, callback) => {
    if (!limited(socket, "arcade:start", 2, 5_000)) return acknowledge(callback, { ok: false, error: "Please wait before trying to start again." });
    acknowledge(callback, arcadeRooms.start(socket));
  });

  socket.on("arcade:restart", (_payload, callback) => {
    if (!limited(socket, "arcade:restart", 2, 5_000)) return acknowledge(callback, { ok: false, error: "Please wait before trying again." });
    acknowledge(callback, arcadeRooms.restart(socket));
  });

  socket.on("arcade:reaction:move", (payload, callback) => {
    if (!limited(socket, "arcade:reaction:move", 4, 1_000)) return acknowledge(callback, { ok: false, error: "Please slow down." });
    acknowledge(callback, arcadeRooms.playReaction(socket, validPayload(payload) ? payload : {}));
  });

  socket.on("arcade:tank:input", (payload) => {
    if (!limited(socket, "arcade:tank:input", 45, 1_000)) return;
    if (!validPayload(payload)) return;
    arcadeRooms.setTankInput(socket, payload);
  });

  socket.on("arcade:tank:shoot", (payload, callback) => {
    if (!limited(socket, "arcade:tank:shoot", 12, 1_000)) return acknowledge(callback, { ok: false, error: "Please slow down." });
    acknowledge(callback, arcadeRooms.shootTank(socket, validPayload(payload) ? payload : {}));
  });

  socket.on("arcade:imposter:clue", (payload, callback) => {
    if (!limited(socket, "arcade:imposter:clue", 3, 2_000)) return acknowledge(callback, { ok: false, error: "Please slow down." });
    acknowledge(callback, arcadeRooms.submitClue(socket, validPayload(payload) ? payload : {}));
  });

  socket.on("arcade:imposter:vote", (payload, callback) => {
    if (!limited(socket, "arcade:imposter:vote", 3, 2_000)) return acknowledge(callback, { ok: false, error: "Please slow down." });
    acknowledge(callback, arcadeRooms.castVote(socket, validPayload(payload) ? payload : {}));
  });

  socket.on("arcade:imposter:skip-voting", (payload, callback) => {
    if (!limited(socket, "arcade:imposter:skip-voting", 3, 2_000)) return acknowledge(callback, { ok: false, error: "Please slow down." });
    acknowledge(callback, arcadeRooms.skipVoting(socket));
  });

  socket.on("arcade:imposter:skip", (payload, callback) => {
    if (!limited(socket, "arcade:imposter:skip", 3, 2_000)) return acknowledge(callback, { ok: false, error: "Please slow down." });
    acknowledge(callback, arcadeRooms.skipDiscussion(socket));
  });

  socket.on("arcade:imposter:chat", (payload, callback) => {
    if (!limited(socket, "arcade:imposter:chat", 10, 5_000)) return acknowledge(callback, { ok: false, error: "Please slow down." });
    acknowledge(callback, arcadeRooms.sendChat(socket, validPayload(payload) ? payload : {}));
  });

  socket.on("arcade:imposter:report", (payload, callback) => {
    if (!limited(socket, "arcade:imposter:report", 3, 60_000)) return acknowledge(callback, { ok: false, error: "Please wait before submitting another report." });
    acknowledge(callback, arcadeRooms.reportPlayer(socket, validPayload(payload) ? payload : {}));
  });

  socket.on("arcade:leave", (callback) => {
    acknowledge(callback, arcadeRooms.leave(socket));
  });

  socket.on("disconnect", () => {
    performanceMonitor.recordDisconnect();
    rooms.disconnect(socket);
    arcadeRooms.disconnect(socket);
  });
});

const tickTimer = setInterval(() => {
  const startedAt = performance.now();
  try {
    rooms.tick();
    arcadeRooms.tick();
  } finally {
    performanceMonitor.recordTick(performance.now() - startedAt);
  }
}, 1000 / 30);
tickTimer.unref();
const lobbyHeartbeatTimer = setInterval(() => {
  rooms.syncOpenLobbies();
  arcadeRooms.syncOpenLobbies();
}, 60_000);
lobbyHeartbeatTimer.unref();

httpServer.listen(port, "0.0.0.0", () => {
  console.log(`Pixel Clash multiplayer server listening on ${port}`);
});

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(tickTimer);
  clearInterval(lobbyHeartbeatTimer);
  io.close((error) => {
    if (error) {
      console.error("Failed to close the multiplayer server cleanly", error);
      process.exitCode = 1;
    }
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
