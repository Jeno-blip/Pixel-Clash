import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { RoomManager } from "./RoomManager.js";

const port = Number(process.env.PORT ?? 3001);
const configuredOrigins = (process.env.ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const developmentOrigins = ["http://localhost:5173", "http://127.0.0.1:5173"];
const allowedOrigins = new Set(configuredOrigins.length ? configuredOrigins : developmentOrigins);

function originAllowed(origin) {
  return !origin || allowedOrigins.has(origin);
}

const app = express();
app.disable("x-powered-by");
app.get("/health", (_request, response) => {
  response.json({ status: "ok", service: "pixel-clash-realtime" });
});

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
const rooms = new RoomManager(io);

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

io.on("connection", (socket) => {
  const token = socket.handshake.auth?.playerToken;
  if (typeof token === "string") rooms.resume(socket, token);

  socket.on("room:create", (payload, callback) => {
    if (!limited(socket, "room:create", 3, 10_000)) return acknowledge(callback, { ok: false, error: "Please wait before creating another room." });
    acknowledge(callback, rooms.create(socket, validPayload(payload) ? payload : {}));
  });

  socket.on("room:join", (payload, callback) => {
    if (!limited(socket, "room:join", 8, 10_000)) return acknowledge(callback, { ok: false, error: "Too many join attempts. Please wait a moment." });
    acknowledge(callback, rooms.join(socket, validPayload(payload) ? payload : {}));
  });

  socket.on("room:quick-match", (payload, callback) => {
    if (!limited(socket, "room:quick-match", 3, 10_000)) return acknowledge(callback, { ok: false, error: "Please wait before searching again." });
    acknowledge(callback, rooms.quickMatch(socket, validPayload(payload) ? payload : {}));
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

  socket.on("disconnect", () => rooms.disconnect(socket));
});

const tickTimer = setInterval(() => rooms.tick(), 1000 / 30);
tickTimer.unref();

httpServer.listen(port, "0.0.0.0", () => {
  console.log(`Pixel Clash multiplayer server listening on ${port}`);
});

function shutdown() {
  clearInterval(tickTimer);
  io.close(() => {
    httpServer.close(() => process.exit(0));
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
