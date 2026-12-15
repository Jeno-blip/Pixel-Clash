import { performance } from "node:perf_hooks";
import { io as connectSocket } from "socket.io-client";
import { randomUUID } from "node:crypto";

const ALLOWED_PLAYER_COUNTS = new Set([2, 5, 10, 12, 20]);

function parseArguments(argv) {
  const args = { url: "http://localhost:3001", players: 5, duration: 30 };
  for (let index = 0; index < argv.length; index += 1) {
    const option = argv[index];
    const value = argv[index + 1];
    if (option === "--url" && value) args.url = value;
    else if (option === "--players" && value) args.players = Number(value);
    else if (option === "--duration" && value) args.duration = Number(value);
    else throw new Error(`Unknown or incomplete option: ${option}`);
    index += 1;
  }
  if (!ALLOWED_PLAYER_COUNTS.has(args.players)) throw new Error("--players must be 2, 5, 10, 12, or 20.");
  if (!Number.isInteger(args.duration) || args.duration < 5 || args.duration > 600) {
    throw new Error("--duration must be an integer from 5 to 600 seconds.");
  }
  const target = new URL(args.url);
  if (!["http:", "https:"].includes(target.protocol)) throw new Error("--url must use HTTP or HTTPS.");
  const isLocal = ["localhost", "127.0.0.1", "::1"].includes(target.hostname);
  const allowedOrigins = (process.env.LOAD_TEST_ALLOWED_ORIGINS ?? "")
    .split(",").map((origin) => origin.trim()).filter(Boolean);
  if (!isLocal && !allowedOrigins.includes(target.origin)) {
    throw new Error(`Remote target ${target.origin} is not allowlisted. Set LOAD_TEST_ALLOWED_ORIGINS to an explicitly authorized origin.`);
  }
  return { ...args, url: target.origin };
}

function percentile(values, fraction) {
  if (!values.length) return 0;
  const sorted = [...values].sort((first, second) => first - second);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];
}

function request(socket, event, payload, timeoutMs = 5_000) {
  return new Promise((resolve, reject) => {
    socket.timeout(timeoutMs).emit(event, payload, (error, result) => {
      if (error) reject(error);
      else resolve(result);
    });
  });
}

function connect(url, token) {
  const socket = connectSocket(url, {
    auth: { playerToken: token },
    reconnection: false,
    timeout: 5_000,
    transports: ["websocket", "polling"],
    tryAllTransports: true,
  });
  return new Promise((resolve, reject) => {
    socket.once("connect", () => resolve(socket));
    socket.once("connect_error", reject);
  });
}

function waitForFight(socket, startedSockets) {
  if (startedSockets.has(socket)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off("match:state", onState);
      reject(new Error("Timed out waiting for the authoritative match to start."));
    }, 12_000);
    const onState = (state) => {
      if (state?.status !== "fight") return;
      clearTimeout(timeout);
      socket.off("match:state", onState);
      resolve();
    };
    socket.on("match:state", onState);
  });
}

async function createRooms(sockets, tokens, requestedPlayers, startedSockets) {
  const groups = [];
  for (let start = 0; start < requestedPlayers; start += 12) {
    groups.push(sockets.slice(start, Math.min(start + 12, requestedPlayers)));
  }
  for (const group of groups) {
    const hostIndex = sockets.indexOf(group[0]);
    const created = await request(group[0], "room:create", {
      token: tokens[hostIndex],
      name: `Load Host ${hostIndex}`,
      settings: { format: 6 },
    });
    if (!created?.ok) throw new Error(`Could not create test room: ${created?.error ?? "unknown error"}`);
    for (const socket of group.slice(1)) {
      const playerIndex = sockets.indexOf(socket);
      const joined = await request(socket, "room:join", {
        token: tokens[playerIndex],
        roomCode: created.roomCode,
        name: `Load Player ${playerIndex}`,
      });
      if (!joined?.ok) throw new Error(`Could not join test room: ${joined?.error ?? "unknown error"}`);
    }
    for (const socket of group) {
      const ready = await request(socket, "room:ready", { ready: true });
      if (!ready?.ok) throw new Error(`Could not ready test player: ${ready?.error ?? "unknown error"}`);
    }
  }
  await Promise.all(sockets.map((socket) => waitForFight(socket, startedSockets)));
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const sockets = [];
  const tokens = Array.from({ length: options.players }, () => randomUUID());
  const rtts = [];
  const serverSamples = [];
  const startedSockets = new WeakSet();
  let snapshotCount = 0;
  let snapshotBytes = 0;
  let snapshotSizeSampleCount = 0;
  let disconnects = 0;
  let measuring = false;
  let inputTimer;
  let pingTimer;
  let statsTimer;
  try {
    for (const token of tokens) sockets.push(await connect(options.url, token));
    for (const socket of sockets) {
      socket.on("disconnect", () => {
        if (measuring) disconnects += 1;
      });
      socket.on("match:state", (state) => {
        if (state?.status === "fight") startedSockets.add(socket);
        if (!measuring || state?.status !== "fight") return;
        snapshotCount += 1;
        if (snapshotCount % 10 === 0) {
          snapshotBytes += Buffer.byteLength(JSON.stringify(state), "utf8");
          snapshotSizeSampleCount += 1;
        }
      });
    }
    await createRooms(sockets, tokens, options.players, startedSockets);

    const statsSocket = sockets[0];
    statsSocket.emit("performance:stats", (response) => {
      if (!response?.ok) {
        console.error("Server metrics are unavailable. The server must run outside production mode for this load test.");
        process.exitCode = 1;
      }
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    measuring = true;
    const startedAt = performance.now();
    let inputPhase = 0;
    inputTimer = setInterval(() => {
      inputPhase += 1;
      sockets.forEach((socket, index) => {
        socket.emit("room:input", {
          input: { left: inputPhase % 2 === index % 2, right: inputPhase % 2 !== index % 2 },
        });
      });
    }, 50);
    pingTimer = setInterval(() => {
      for (const socket of sockets) {
        const sentAt = performance.now();
        socket.emit("room:ping", {}, (response) => {
          if (measuring && response?.ok) rtts.push(performance.now() - sentAt);
        });
      }
    }, 1_000);
    statsTimer = setInterval(() => {
      statsSocket.emit("performance:stats", (response) => {
        if (measuring && response?.ok && response.stats) serverSamples.push(response.stats);
      });
    }, 1_000);
    await new Promise((resolve) => setTimeout(resolve, options.duration * 1_000));
    measuring = false;
    const elapsedSeconds = (performance.now() - startedAt) / 1_000;
    const lastServerSample = serverSamples[serverSamples.length - 1];
    const averageServerTick = serverSamples.length
      ? serverSamples.reduce((sum, item) => sum + item.tickAverageMs, 0) / serverSamples.length
      : 0;
    const averageSampledBytes = snapshotSizeSampleCount ? snapshotBytes / snapshotSizeSampleCount : null;
    console.log(JSON.stringify({
      target: options.url,
      players: options.players,
      durationSeconds: Number(elapsedSeconds.toFixed(1)),
      averageRttMs: Number((rtts.reduce((sum, value) => sum + value, 0) / (rtts.length || 1)).toFixed(2)),
      p95RttMs: Number(percentile(rtts, 0.95).toFixed(2)),
      snapshotThroughputPerSecond: Number((snapshotCount / elapsedSeconds).toFixed(2)),
      serverSnapshotDeliveriesPerSecond: lastServerSample?.snapshotsPerSecond ?? null,
      averageSnapshotBytes: averageSampledBytes === null ? null : Number(averageSampledBytes.toFixed(0)),
      estimatedSnapshotBytesPerSecond: averageSampledBytes === null
        ? null
        : Number((snapshotCount / elapsedSeconds * averageSampledBytes).toFixed(0)),
      averageServerTickMs: Number(averageServerTick.toFixed(3)),
      p95ServerTickMs: lastServerSample?.tickP95Ms ?? null,
      serverCpuPercent: lastServerSample?.cpuPercent ?? null,
      serverMemoryBytes: lastServerSample?.memoryBytes ?? null,
      disconnects,
      disconnectsLastMinute: lastServerSample?.disconnectsPerMinute ?? null,
      rttSamples: rtts.length,
      serverMetricSamples: serverSamples.length,
    }, null, 2));
    if (!serverSamples.length) process.exitCode = 1;
  } catch (error) {
    console.error(`Load test failed: ${error.message}`);
    process.exitCode = 1;
  } finally {
    measuring = false;
    clearInterval(inputTimer);
    clearInterval(pingTimer);
    clearInterval(statsTimer);
    sockets.forEach((socket) => socket.disconnect());
  }
}

main();
