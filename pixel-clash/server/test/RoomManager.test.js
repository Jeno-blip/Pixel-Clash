import test from "node:test";
import assert from "node:assert/strict";
import { RoomManager } from "../src/RoomManager.js";

class FakeIo {
  constructor() {
    this.events = [];
    this.sockets = { sockets: new Map() };
  }

  to(room) {
    return {
      emit: (event, payload) => this.events.push({ room, event, payload }),
    };
  }
}

function fakeSocket(id) {
  return {
    id,
    events: [],
    join() {},
    emit(event, payload) {
      this.events.push({ event, payload });
    },
  };
}

test("private rooms admit two players and reject a third", () => {
  const io = new FakeIo();
  const manager = new RoomManager(io, { codeGenerator: () => "PX-72841" });
  const first = fakeSocket("first");
  const second = fakeSocket("second");
  const third = fakeSocket("third");

  assert.deepEqual(manager.create(first, { token: "player-token-0001", characterId: "blaze" }), {
    ok: true, roomCode: "PX-72841", seat: 0,
  });
  assert.equal(manager.join(second, {
    token: "player-token-0002", characterId: "shadow", roomCode: "PX-72841",
  }).ok, true);
  assert.equal(manager.join(third, {
    token: "player-token-0003", roomCode: "PX-72841",
  }).ok, false);
  assert.equal(manager.snapshot(manager.rooms.get("PX-72841")).players.length, 2);
});

test("countdown starts only after both players are ready; inputs are validated", () => {
  let now = 1_000;
  const manager = new RoomManager(new FakeIo(), {
    now: () => now,
    codeGenerator: () => "PX-12345",
  });
  const first = fakeSocket("host");
  const second = fakeSocket("guest");
  manager.create(first, { token: "player-token-1001" });
  manager.join(second, { token: "player-token-1002", roomCode: "PX-12345" });

  manager.setReady(first, true);
  assert.equal(manager.rooms.get("PX-12345").status, "lobby");
  manager.setReady(second, true);
  assert.equal(manager.rooms.get("PX-12345").status, "countdown");
  now += 3_100;
  manager.tick();
  assert.equal(manager.rooms.get("PX-12345").status, "fight");
  assert.equal(manager.setInput(first, { health: 0, damage: 999 }).ok, false);
  assert.equal(manager.setInput(first, { left: true, lightPunch: true }).ok, true);
});

test("disconnected players can resume their seat during the grace period", () => {
  let now = 2_000;
  const manager = new RoomManager(new FakeIo(), {
    now: () => now,
    codeGenerator: () => "PX-54321",
  });
  const first = fakeSocket("old-host");
  const second = fakeSocket("guest");
  manager.create(first, { token: "player-token-2001" });
  manager.join(second, { token: "player-token-2002", roomCode: "PX-54321" });
  manager.disconnect(first);
  const resumed = fakeSocket("new-host");
  assert.deepEqual(manager.resume(resumed, "player-token-2001"), { roomCode: "PX-54321" });
  const room = manager.rooms.get("PX-54321");
  assert.equal(room.players[0].connected, true);
  assert.equal(room.players[0].seat, 0);
});

test("both players can request a rematch and start a fresh round", () => {
  let now = 3_000;
  const manager = new RoomManager(new FakeIo(), {
    now: () => now,
    codeGenerator: () => "PX-64219",
  });
  const first = fakeSocket("rematch-host");
  const second = fakeSocket("rematch-guest");
  manager.create(first, { token: "rematch-player-token-001" });
  manager.join(second, { token: "rematch-player-token-002", roomCode: "PX-64219" });
  manager.setReady(first, true);
  manager.setReady(second, true);
  now += 3_100;
  manager.tick();
  const room = manager.rooms.get("PX-64219");
  assert.equal(room.match.roundId, 1);

  room.status = "finished";
  assert.equal(manager.voteRematch(first, true).ok, true);
  assert.equal(manager.voteRematch(second, true).ok, true);
  now += 3_100;
  manager.tick();

  assert.equal(room.match.roundId, 2);
  assert.equal(room.match.fighters.every((fighter) => fighter.health === 100), true);
});
