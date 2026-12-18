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

  assert.deepEqual(manager.create(first, { token: "player-token-0001", characterId: "blaze", name: "Player One" }), {
    ok: true, roomCode: "PX-72841", seat: 0,
  });
  assert.equal(manager.join(second, {
    token: "player-token-0002", characterId: "shadow", name: "Player Two", roomCode: "PX-72841",
  }).ok, true);
  assert.equal(manager.join(third, {
    token: "player-token-0003", name: "Player Three", roomCode: "PX-72841",
  }).ok, false);
  assert.equal(manager.snapshot(manager.rooms.get("PX-72841")).players.length, 2);
});

test("new fighters and validated cosmetic layers are synchronized through room data", () => {
  const manager = new RoomManager(new FakeIo(), { codeGenerator: () => "PX-73737" });
  const host = fakeSocket("custom-host");
  assert.equal(manager.create(host, {
    token: "custom-player-token-01",
    name: "Custom Player",
    characterId: "volt",
    cosmetics: {
      primary: "#abcdef",
      pants: "#123456",
      shoes: "#654321",
      outfitStyle: "armor",
      pantsStyle: "shorts",
      mask: true,
      gloves: true,
      skin: "not-a-color",
    },
  }).ok, true);

  const player = manager.rooms.get("PX-73737").players[0];
  assert.equal(player.characterId, "volt");
  assert.equal(player.cosmetics.primary, "#abcdef");
  assert.equal(player.cosmetics.pants, "#123456");
  assert.equal(player.cosmetics.outfitStyle, "armor");
  assert.equal(player.cosmetics.pantsStyle, "shorts");
  assert.equal(player.cosmetics.mask, true);
  assert.equal(player.cosmetics.skin, "#e4b993");
});

test("six-versus-six rooms balance twelve players and enforce capacity", () => {
  let now = 1_000;
  const manager = new RoomManager(new FakeIo(), { now: () => now, codeGenerator: () => "PX-81818" });
  const sockets = Array.from({ length: 13 }, (_, index) => fakeSocket(`arena-${index}`));
  assert.equal(manager.create(sockets[0], {
    token: "arena-player-token-0000",
    name: "Same Name",
    settings: { roomName: "Jeno's Arena", format: 6 },
  }).ok, true);

  for (let index = 1; index < 12; index += 1) {
    const result = manager.join(sockets[index], {
      token: `arena-player-token-${String(index).padStart(4, "0")}`,
      name: "Same Name",
      roomCode: "PX-81818",
    });
    assert.equal(result.ok, true);
    assert.equal(result.seat, index);
  }
  assert.equal(manager.join(sockets[12], {
    token: "arena-player-token-0012",
    name: "Thirteenth",
    roomCode: "PX-81818",
  }).ok, false);

  const room = manager.rooms.get("PX-81818");
  assert.equal(room.players.length, 12);
  assert.equal(new Set(room.players.map((player) => player.playerId)).size, 12);
  assert.deepEqual(room.players.reduce((counts, player) => {
    counts[player.team] += 1;
    return counts;
  }, { red: 0, blue: 0 }), { red: 6, blue: 6 });
  assert.equal(manager.setSettings(sockets[0], { format: 5 }).ok, false);
  for (const socket of sockets.slice(0, 12)) manager.setReady(socket, true);
  now += 3_100;
  manager.tick();
  assert.equal(room.match.fighters.length, 12);
  assert.equal(room.match.world.width, 4_800);
  assert.equal(room.match.fighters.filter((fighter) => fighter.team === "red").length, 6);
  assert.equal(manager.setSettings(sockets[0], { friendlyFire: true }).ok, false);
  const firstX = room.match.fighters[0].x;
  const lastX = room.match.fighters[11].x;
  assert.equal(manager.setInput(sockets[0], { right: true }).ok, true);
  assert.equal(manager.setInput(sockets[11], { left: true }).ok, true);
  now += 34;
  manager.tick();
  assert.ok(room.match.fighters[0].x > firstX);
  assert.ok(room.match.fighters[11].x < lastX);
});

test("room host controls settings and teams must be balanced before readying", () => {
  const manager = new RoomManager(new FakeIo(), { codeGenerator: () => "PX-82828" });
  const host = fakeSocket("settings-host");
  const guest = fakeSocket("settings-guest");
  manager.create(host, { token: "settings-player-token-01", name: "Host Player" });
  manager.join(guest, {
    token: "settings-player-token-02",
    name: "Guest Player",
    roomCode: "PX-82828",
  });

  assert.equal(manager.setSettings(guest, { format: 2 }).ok, false);
  assert.equal(manager.setSettings(host, {
    format: 2,
    mapId: "frozen-kingdom",
    durationSeconds: 120,
    mode: "team-deathmatch",
  }).ok, true);
  assert.equal(manager.setTeam(guest, "red").ok, true);
  assert.equal(manager.setReady(host, true).error, "Teams must be balanced before the match can start.");
  assert.equal(manager.setTeam(guest, "blue").ok, true);
  assert.equal(manager.setReady(host, true).ok, true);
  assert.equal(manager.setReady(guest, true).ok, true);
  assert.equal(manager.rooms.get("PX-82828").status, "countdown");
});

test("nickname validation and room passwords are enforced without using names as identity", () => {
  const manager = new RoomManager(new FakeIo(), { codeGenerator: () => "PX-91919" });
  const first = fakeSocket("name-host");
  const second = fakeSocket("name-guest");
  assert.equal(manager.create(first, { token: "name-player-token-001", name: "<script>" }).ok, false);
  assert.equal(manager.create(first, {
    token: "name-player-token-001",
    name: " Fighter  ",
    settings: { password: "arena-secret" },
  }).ok, true);
  assert.equal(manager.join(second, {
    token: "name-player-token-002",
    name: "Fighter",
    roomCode: "PX-91919",
    password: "wrong",
  }).ok, false);
  assert.equal(manager.join(second, {
    token: "name-player-token-002",
    name: "Fighter",
    roomCode: "PX-91919",
    password: "arena-secret",
  }).ok, true);
  const players = manager.rooms.get("PX-91919").players;
  assert.equal(players[0].name, players[1].name);
  assert.notEqual(players[0].playerId, players[1].playerId);
});

test("countdown starts only after both players are ready; inputs are validated", () => {
  let now = 1_000;
  const manager = new RoomManager(new FakeIo(), {
    now: () => now,
    codeGenerator: () => "PX-12345",
  });
  const first = fakeSocket("host");
  const second = fakeSocket("guest");
  manager.create(first, { token: "player-token-1001", name: "Player One" });
  manager.join(second, { token: "player-token-1002", name: "Player Two", roomCode: "PX-12345" });

  manager.setReady(first, true);
  assert.equal(manager.rooms.get("PX-12345").status, "lobby");
  manager.setReady(second, true);
  assert.equal(manager.rooms.get("PX-12345").status, "countdown");
  now += 3_100;
  manager.tick();
  assert.equal(manager.rooms.get("PX-12345").status, "fight");
  assert.equal(manager.setInput(first, { health: 0, damage: 999 }).ok, false);
  assert.equal(manager.setInput(first, { left: true, lightPunch: true }).ok, true);
  assert.equal(manager.setInput(first, { spiritBlast: true, shadowRush: true, skyBreaker: true }).ok, true);
  const completeClientInput = {
    left: false, right: true, jump: false, crouch: false, block: false, dash: false,
    lightPunch: false, heavyPunch: false, kick: false, heavyKick: false, sweep: false,
    jumpAttack: false, dashAttack: false, special: false, secondarySpecial: true,
    ultimate: false, spiritBlast: false, shadowRush: false, skyBreaker: false, dropDown: false,
  };
  assert.equal(manager.setInput(first, completeClientInput).ok, true);
  assert.equal(manager.rooms.get("PX-12345").players[0].pendingActions.has("secondarySpecial"), true);
  assert.equal(manager.setInput(first, { dropDown: true }).ok, true);
  assert.equal(manager.rooms.get("PX-12345").players[0].pendingActions.has("dropDown"), true);
});

test("brief attack input pulses survive until the next authoritative tick", () => {
  let now = 5_000;
  const manager = new RoomManager(new FakeIo(), {
    now: () => now,
    codeGenerator: () => "PX-11111",
  });
  const first = fakeSocket("pulse-host");
  const second = fakeSocket("pulse-guest");
  manager.create(first, { token: "pulse-player-token-001", name: "Pulse One" });
  manager.join(second, { token: "pulse-player-token-002", name: "Pulse Two", roomCode: "PX-11111" });
  manager.setReady(first, true);
  manager.setReady(second, true);
  now += 3_100;
  manager.tick();

  const room = manager.rooms.get("PX-11111");
  manager.setInput(first, { lightPunch: true });
  manager.setInput(first, {});
  assert.equal(room.players[0].input.lightPunch, undefined);
  assert.equal(room.players[0].pendingActions.has("lightPunch"), true);

  now += 34;
  manager.tick();

  assert.equal(room.match.fighters[0].attack, "lightPunch");
  assert.equal(room.players[0].pendingActions.size, 0);
});

test("a brief S press is buffered and broadcast as an authoritative platform drop", () => {
  let now = 6_000;
  const io = new FakeIo();
  const manager = new RoomManager(io, {
    now: () => now,
    codeGenerator: () => "PX-22222",
  });
  const first = fakeSocket("drop-host");
  const second = fakeSocket("drop-guest");
  manager.create(first, { token: "drop-player-token-001", name: "Drop One" });
  manager.join(second, { token: "drop-player-token-002", name: "Drop Two", roomCode: "PX-22222" });
  manager.setReady(first, true);
  manager.setReady(second, true);
  now += 3_100;
  manager.tick();

  const room = manager.rooms.get("PX-22222");
  const fighter = room.match.fighters[0];
  const platform = room.match.platforms.find((entry) => entry.id === "top-left");
  fighter.x = platform.x + 24;
  fighter.y = platform.y - fighter.height;
  fighter.grounded = true;
  fighter.currentPlatformId = platform.id;
  manager.setInput(first, { crouch: true });
  manager.setInput(first, { crouch: false });
  assert.equal(room.players[0].pendingActions.has("crouch"), true);

  now += 34;
  manager.tick();

  assert.equal(fighter.grounded, false);
  assert.equal(fighter.dropThroughPlatformId, platform.id);
  const snapshots = io.events.filter((event) => event.event === "match:state");
  assert.equal(snapshots.at(-1).payload.fighters[0].dropThroughPlatformId, platform.id);
});

test("disconnected players can resume their seat during the grace period", () => {
  let now = 2_000;
  const manager = new RoomManager(new FakeIo(), {
    now: () => now,
    codeGenerator: () => "PX-54321",
  });
  const first = fakeSocket("old-host");
  const second = fakeSocket("guest");
  manager.create(first, { token: "player-token-2001", name: "Player One" });
  manager.join(second, { token: "player-token-2002", name: "Player Two", roomCode: "PX-54321" });
  manager.disconnect(first);
  const resumed = fakeSocket("new-host");
  assert.deepEqual(manager.resume(resumed, "player-token-2001"), { roomCode: "PX-54321" });
  const room = manager.rooms.get("PX-54321");
  assert.equal(room.players[0].connected, true);
  assert.equal(room.players[0].seat, 0);
});

test("authenticated room identities come from the verified socket and cannot be resumed by another account", () => {
  const manager = new RoomManager(new FakeIo(), { codeGenerator: () => "PX-54545" });
  const host = fakeSocket("verified-host");
  host.data = { authUser: { id: "verified-account-id" } };
  const created = manager.create(host, {
    token: "verified-player-token-001",
    name: "Verified Player",
  });
  assert.equal(created.ok, true);
  assert.equal(manager.rooms.get(created.roomCode).players[0].userId, "verified-account-id");

  const otherAccount = fakeSocket("other-account");
  otherAccount.data = { authUser: { id: "different-account-id" } };
  assert.equal(manager.resume(otherAccount, "verified-player-token-001"), null);

  const sameAccount = fakeSocket("same-account");
  sameAccount.data = { authUser: { id: "verified-account-id" } };
  assert.equal(manager.resume(sameAccount, "verified-player-token-001").roomCode, created.roomCode);
});

test("both players can request a rematch and start a fresh round", () => {
  let now = 3_000;
  const manager = new RoomManager(new FakeIo(), {
    now: () => now,
    codeGenerator: () => "PX-64219",
  });
  const first = fakeSocket("rematch-host");
  const second = fakeSocket("rematch-guest");
  manager.create(first, { token: "rematch-player-token-001", name: "Player One" });
  manager.join(second, { token: "rematch-player-token-002", name: "Player Two", roomCode: "PX-64219" });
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
