import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { io as connectSocket } from "socket.io-client";

async function unusedPort() {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const { port } = probe.address();
  await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForHealth(url, process) {
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    if (process.exitCode !== null) throw new Error(`Realtime server exited with code ${process.exitCode}`);
    try {
      const response = await fetch(`${url}/health`);
      if (response.ok && (await response.json()).status === "ok") return;
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Realtime server did not become healthy");
}

function connect(url, token) {
  const socket = connectSocket(url, {
    auth: { playerToken: token },
    timeout: 5_000,
    transports: ["websocket", "polling"],
    tryAllTransports: true,
  });
  return new Promise((resolve, reject) => {
    socket.once("connect", () => resolve(socket));
    socket.once("connect_error", reject);
  });
}

function request(socket, event, payload) {
  return new Promise((resolve, reject) => {
    socket.timeout(5_000).emit(event, payload, (error, result) => {
      if (error) reject(error);
      else resolve(result);
    });
  });
}

function clientInput(overrides = {}) {
  return {
    left: false, right: false, jump: false, crouch: false, block: false, dash: false,
    lightPunch: false, heavyPunch: false, kick: false, heavyKick: false, sweep: false,
    jumpAttack: false, dashAttack: false, special: false, secondarySpecial: false,
    ultimate: false, spiritBlast: false, shadowRush: false, skyBreaker: false,
    ...overrides,
  };
}

function waitForMatch(socket, predicate) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off("match:state", listener);
      reject(new Error("Timed out waiting for synchronized match state"));
    }, 8_000);
    const listener = (state) => {
      if (!predicate(state)) return;
      clearTimeout(timer);
      socket.off("match:state", listener);
      resolve(state);
    };
    socket.on("match:state", listener);
  });
}

function waitForArcadeState(socket, predicate) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off("arcade:state", listener);
      reject(new Error("Timed out waiting for synchronized arcade state"));
    }, 8_000);
    const listener = (state) => {
      if (!predicate(state)) return;
      clearTimeout(timer);
      socket.off("arcade:state", listener);
      resolve(state);
    };
    socket.on("arcade:state", listener);
  });
}

test("two independent Socket.IO clients create a room and receive the same attack state", { timeout: 25_000 }, async (t) => {
  const port = await unusedPort();
  const url = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, [fileURLToPath(new URL("../src/index.js", import.meta.url))], {
    cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: "test", PORT: String(port), ALLOWED_ORIGINS: "http://localhost:5173" },
    stdio: "ignore",
  });

  test("arcade Socket.IO rooms synchronize Reaction moves and keep Imposter words private", { timeout: 30_000 }, async (t) => {
    const port = await unusedPort();
    const url = `http://127.0.0.1:${port}`;
    const server = spawn(process.execPath, [fileURLToPath(new URL("../src/index.js", import.meta.url))], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: "test", PORT: String(port), ALLOWED_ORIGINS: "http://localhost:5173" },
      stdio: "ignore",
    });
    const sockets = [];
    t.after(async () => {
      sockets.forEach((socket) => socket.disconnect());
      if (server.exitCode === null) {
        const exited = new Promise((resolve) => server.once("exit", resolve));
        server.kill();
        await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 2_000))]);
      }
    });

    await waitForHealth(url, server);
    const reactionPlayers = await Promise.all([
      connect(url, "arcade-reaction-player-001"),
      connect(url, "arcade-reaction-player-002"),
    ]);
    sockets.push(...reactionPlayers);
    const reactionRoom = await request(reactionPlayers[0], "arcade:create", {
      gameType: "reaction",
      token: "arcade-reaction-player-001",
      name: "Reaction One",
      settings: { maxPlayers: 2, turnSeconds: 60 },
    });
    assert.equal(reactionRoom.ok, true);
    assert.equal((await request(reactionPlayers[1], "arcade:join", {
      gameType: "reaction",
      token: "arcade-reaction-player-002",
      name: "Reaction Two",
      roomCode: reactionRoom.roomCode,
    })).ok, true);
    assert.equal((await request(reactionPlayers[0], "arcade:ready", { ready: true })).ok, true);
    assert.equal((await request(reactionPlayers[1], "arcade:ready", { ready: true })).ok, true);
    const reactionStates = reactionPlayers.map((socket) => waitForArcadeState(socket, (state) => state.gameType === "reaction"));
    assert.equal((await request(reactionPlayers[0], "arcade:start", {})).ok, true);
    const [reactionOne, reactionTwo] = await Promise.all(reactionStates);
    assert.equal(reactionOne.rows, 6);
    assert.equal(reactionOne.columns, 8);
    assert.equal(new Set(reactionOne.players.map((player) => player.color)).size, 2);
    assert.equal(reactionOne.turnPlayerId, reactionTwo.turnPlayerId);
    const activeSocket = reactionPlayers.find((socket) => {
      const state = socket === reactionPlayers[0] ? reactionOne : reactionTwo;
      return state.selfPlayerId === reactionOne.turnPlayerId;
    });
    const nextStates = reactionPlayers.map((socket) => waitForArcadeState(socket, (state) => state.gameType === "reaction" && state.revision > 1));
    assert.equal((await request(activeSocket, "arcade:reaction:move", { row: 0, column: 0 })).ok, true);
    const [movedOne, movedTwo] = await Promise.all(nextStates);
    assert.equal(movedOne.revision, movedTwo.revision);
    assert.equal(movedOne.cells[0].ownerId, reactionOne.turnPlayerId);

    const imposters = await Promise.all(Array.from({ length: 4 }, (_, index) =>
      connect(url, `arcade-imposter-player-00${index}`)));
    sockets.push(...imposters);
    const imposterRoom = await request(imposters[0], "arcade:create", {
      gameType: "imposter",
      token: "arcade-imposter-player-000",
      name: "Imposter 0",
      settings: { maxPlayers: 4, imposters: 1, rounds: 3 },
    });
    assert.equal(imposterRoom.ok, true);
    for (let index = 1; index < imposters.length; index += 1) {
      assert.equal((await request(imposters[index], "arcade:join", {
        gameType: "imposter",
        token: `arcade-imposter-player-00${index}`,
        name: `Imposter ${index}`,
        roomCode: imposterRoom.roomCode,
      })).ok, true);
    }
    for (const socket of imposters) assert.equal((await request(socket, "arcade:ready", { ready: true })).ok, true);
    const imposterStates = imposters.map((socket) => waitForArcadeState(socket, (state) => state.gameType === "imposter"));
    assert.equal((await request(imposters[0], "arcade:start", {})).ok, true);
    const privateStates = await Promise.all(imposterStates);
    assert.equal(new Set(privateStates.map((state) => state.secretWord)).size, 2);
    assert.equal(Math.max(...[...new Set(privateStates.map((state) => state.secretWord))]
      .map((word) => privateStates.filter((state) => state.secretWord === word).length)), 3);
    for (const state of privateStates) {
      assert.equal("roles" in state, false);
      assert.equal("normalWord" in state, false);
      assert.equal("imposterWord" in state, false);
      assert.equal(state.players.some((player) => "secretWord" in player || "isImposter" in player), false);
    }
  });
  const sockets = [];
  t.after(async () => {
    sockets.forEach((socket) => socket.disconnect());
    if (server.exitCode === null) {
      const exited = new Promise((resolve) => server.once("exit", resolve));
      server.kill();
      await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 2_000))]);
    }
  });

  await waitForHealth(url, server);
  const accountResponse = await fetch(`${url}/api/me`);
  assert.ok([401, 503].includes(accountResponse.status), "guest server remains healthy when account auth is optional");
  const first = await connect(url, "integration-player-token-001");
  sockets.push(first);
  const second = await connect(url, "integration-player-token-002");
  sockets.push(second);
  assert.equal((await request(first, "room:ping", {})).ok, true);

  const created = await request(first, "room:create", {
    token: "integration-player-token-001", characterId: "blaze", name: "Player One",
  });
  assert.equal(created.ok, true);
  const joined = await request(second, "room:join", {
    token: "integration-player-token-002",
    roomCode: created.roomCode,
    characterId: "shadow",
    name: "Player Two",
  });
  assert.equal(joined.ok, true);
  first.emit("performance:rtt", { rttMs: 42 });
  const performanceResponse = await request(first, "performance:stats");
  assert.equal(performanceResponse.ok, true);
  assert.equal(performanceResponse.stats.connectedPlayers, 2);
  assert.equal(performanceResponse.stats.activeRooms, 1);
  assert.equal(performanceResponse.stats.averageRttMs, 42);
  assert.equal((await request(first, "room:ready", { ready: true })).ok, true);

  const firstFight = waitForMatch(first, (state) => state.status === "fight");
  const secondFight = waitForMatch(second, (state) => state.status === "fight");
  assert.equal((await request(second, "room:ready", { ready: true })).ok, true);
  const [firstInitial, secondInitial] = await Promise.all([firstFight, secondFight]);
  assert.equal(firstInitial.roundId, secondInitial.roundId);
  assert.equal(firstInitial.world.width, 1_600);
  const red = firstInitial.fighters.find((fighter) => fighter.team === "red");
  const blue = firstInitial.fighters.find((fighter) => fighter.team === "blue");
  assert.ok(blue.x - (red.x + red.width) < 960, "both 1v1 fighters should fit inside the initial camera width");
  assert.deepEqual(firstInitial.fighters.map((fighter) => fighter.x), secondInitial.fighters.map((fighter) => fighter.x));

  const movedState = waitForMatch(first, (state) => state.fighters[0].x > red.x + 12);
  first.emit("room:input", { input: clientInput({ right: true }) });
  const movedSnapshot = await movedState;
  assert.ok(movedSnapshot.fighters[0].x > red.x + 12, "the complete browser input packet should move the local fighter");

  const attackState = (state) => state.fighters[0].attack === "secondarySpecial" && state.fighters[0].attackSerial > 0;
  const firstAttack = waitForMatch(first, attackState);
  const secondAttack = waitForMatch(second, attackState);
  first.emit("room:input", { input: clientInput({ secondarySpecial: true }) });
  const [firstSnapshot, secondSnapshot] = await Promise.all([firstAttack, secondAttack]);
  assert.equal(firstSnapshot.revision, secondSnapshot.revision);
  assert.equal(firstSnapshot.fighters[0].attack, "secondarySpecial");
  assert.equal(firstSnapshot.fighters[0].attackStartedAt, secondSnapshot.fighters[0].attackStartedAt);
  assert.ok(firstSnapshot.audioEvents.some((event) => event.type === "attack" && event.attack === "secondarySpecial"));
  assert.deepEqual(firstSnapshot.audioEvents, secondSnapshot.audioEvents);
});
