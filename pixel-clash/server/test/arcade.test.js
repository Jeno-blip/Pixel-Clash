import test from "node:test";
import assert from "node:assert/strict";
import { ArcadeRoomManager } from "../src/ArcadeRoomManager.js";
import {
  applyReactionMove,
  createImposterGame,
  createReactionGame,
  getReactionBoardDimensions,
  publicImposterState,
  advanceImposterRound,
  resolveImposterVote,
  createTankGame,
  shootTank,
  tickTankGame,
} from "../src/ArcadeGameRules.js";

class FakeIo {
  constructor() {
    this.events = [];
    this.sockets = { sockets: new Map() };
  }

  to(room) {
    return { emit: (event, payload) => this.events.push({ room, event, payload }) };
  }
}

function makeSocket(io, id) {
  const socket = {
    id,
    events: [],
    join() {},
    leave() {},
    emit(event, payload) {
      this.events.push({ event, payload });
    },
  };
  io.sockets.sockets.set(id, socket);
  return socket;
}

function makePlayers(count) {
  return Array.from({ length: count }, (_, seat) => ({
    playerId: `player-${seat}`,
    name: `Player ${seat}`,
    connected: true,
  }));
}

test("reaction board sizes scale with players and all twelve player colors are unique", () => {
  assert.deepEqual(getReactionBoardDimensions(2), { rows: 6, columns: 8 });
  assert.deepEqual(getReactionBoardDimensions(4), { rows: 8, columns: 10 });
  assert.deepEqual(getReactionBoardDimensions(8), { rows: 12, columns: 14 });
  assert.deepEqual(getReactionBoardDimensions(12), { rows: 16, columns: 18 });

  const game = createReactionGame(makePlayers(12));
  assert.equal(new Set(game.players.map((player) => player.color)).size, 12);
  assert.equal(new Set(game.players.map((player) => player.symbol)).size, 12);
  assert.equal(game.cells.length, 16 * 18);
});

test("reaction server validates turns and cell ownership, then resolves corner explosions", () => {
  const game = createReactionGame(makePlayers(2), "small");
  const currentId = game.turnPlayerId;
  const opponentId = game.turnOrder.find((id) => id !== currentId);
  assert.equal(applyReactionMove(game, opponentId, 0, 0).error, "It is not your turn.");

  game.cells[1] = { ownerId: opponentId, orbs: 1 };
  assert.equal(applyReactionMove(game, currentId, 0, 1).ok, false);
  game.cells[1] = { ownerId: null, orbs: 0 };

  const first = applyReactionMove(game, currentId, 0, 0, 1000);
  assert.equal(first.ok, true);
  const secondId = first.game.turnPlayerId;
  const second = applyReactionMove(first.game, secondId, 5, 7, 2000);
  assert.equal(second.ok, true);
  assert.equal(second.game.firstPlacementComplete, true);

  const cornerGame = createReactionGame(makePlayers(2), "small");
  const cornerPlayerId = cornerGame.turnPlayerId;
  cornerGame.cells[0] = { ownerId: cornerPlayerId, orbs: 1 };
  const burst = applyReactionMove(cornerGame, cornerPlayerId, 0, 0, 3000);
  assert.equal(burst.ok, true);
  assert.deepEqual(burst.game.cells[0], { ownerId: null, orbs: 0 });
  assert.deepEqual(burst.game.cells[1], { ownerId: cornerPlayerId, orbs: 1 });
  assert.deepEqual(burst.game.cells[8], { ownerId: cornerPlayerId, orbs: 1 });

  const chainGame = createReactionGame(makePlayers(2), "small");
  const chainPlayerId = chainGame.turnPlayerId;
  chainGame.cells[0] = { ownerId: chainPlayerId, orbs: 1 };
  chainGame.cells[1] = { ownerId: chainPlayerId, orbs: 2 };
  const chain = applyReactionMove(chainGame, chainPlayerId, 0, 0, 4000);
  assert.equal(chain.ok, true);
  assert.deepEqual(chain.game.cells[0], { ownerId: chainPlayerId, orbs: 1 });
  assert.deepEqual(chain.game.cells[1], { ownerId: null, orbs: 0 });
  assert.deepEqual(chain.game.cells[2], { ownerId: chainPlayerId, orbs: 1 });
  assert.deepEqual(chain.game.cells[9], { ownerId: chainPlayerId, orbs: 1 });
});

test("reaction captured cells explode repeatedly and three-stage chains resolve", () => {
  const game = createReactionGame(makePlayers(2), "small");
  const attacker = game.turnPlayerId;
  const defender = game.turnOrder.find((id) => id !== attacker);
  game.cells[0] = { ownerId: attacker, orbs: 1 };
  game.cells[1] = { ownerId: defender, orbs: 2 };
  game.cells[2] = { ownerId: defender, orbs: 2 };
  const totalBefore = game.cells.reduce((sum, cell) => sum + cell.orbs, 0) + 1;
  const result = applyReactionMove(game, attacker, 0, 0, 4500);
  assert.equal(result.ok, true);
  const explosions = result.game.reactionEvents.filter((event) => event.type === "explode");
  assert.equal(explosions.length >= 3, true);
  assert.equal(result.game.initialCells.length, game.cells.length);
  assert.equal(result.game.reactionEvents.filter((event) => event.type === "capture").every((event) => Number.isInteger(event.sourceIndex)), true);
  const totalAfter = result.game.cells.reduce((sum, cell) => sum + cell.orbs, 0);
  assert.equal(totalAfter, totalBefore);
  assert.equal(result.game.cells.every((cell, index) => {
    const row = Math.floor(index / result.game.columns);
    const column = index % result.game.columns;
    return cell.orbs < getReactionCapacityForTest(result.game, index);
  }), true);
});

test("one reaction cell can explode more than once in a single move", () => {
  const game = createReactionGame(makePlayers(2), "small");
  const playerId = game.turnPlayerId;
  game.cells[0] = { ownerId: playerId, orbs: 3 };
  const result = applyReactionMove(game, playerId, 0, 0, 4550);
  assert.equal(result.ok, true);
  const repeated = result.game.reactionEvents.filter((event) => event.type === "explode" && event.index === 0);
  assert.equal(repeated.length >= 2, true);
});

test("reaction move logs multi-stage captures and conserves orbs", () => {
  const game = createReactionGame(makePlayers(2), "small");
  const attacker = game.turnPlayerId;
  const defender = game.turnOrder.find((id) => id !== attacker);
  game.cells[0] = { ownerId: attacker, orbs: 1 };
  game.cells[1] = { ownerId: defender, orbs: 1 };
  game.cells[8] = { ownerId: defender, orbs: 1 };
  const totalBefore = game.cells.reduce((sum, cell) => sum + cell.orbs, 0) + 1;
  const result = applyReactionMove(game, attacker, 0, 0, 5000);
  assert.equal(result.ok, true);
  assert.equal(result.game.reactionEvents.some((event) => event.type === "explode"), true);
  assert.equal(result.game.reactionEvents.some((event) => event.type === "capture" && event.previousOwnerId === defender), true);
  assert.equal(result.game.cells[0].orbs + result.game.cells[1].orbs + result.game.cells[8].orbs + result.game.cells.reduce((sum, cell, index) => [0, 1, 8].includes(index) ? 0 : sum + cell.orbs, 0), totalBefore);
  const stable = result.game.cells.every((cell, index) => cell.orbs < getReactionCapacityForTest(game, index));
  assert.equal(stable, true);
});

function getReactionCapacityForTest(game, index) {
  const row = Math.floor(index / game.columns);
  const column = index % game.columns;
  const neighbors = (row > 0 ? 1 : 0) + (row < game.rows - 1 ? 1 : 0) + (column > 0 ? 1 : 0) + (column < game.columns - 1 ? 1 : 0);
  return neighbors;
}

test("reaction room start requires all players ready and supports a twelve-seat match", () => {
  let now = 1000;
  const io = new FakeIo();
  const manager = new ArcadeRoomManager(io, { now: () => now, codeGenerator: () => "PR-12345" });
  const sockets = Array.from({ length: 12 }, (_, index) => makeSocket(io, `reaction-${index}`));
  assert.equal(manager.create(sockets[0], {
    gameType: "reaction",
    token: "reaction-player-token-00",
    name: "Player 0",
    settings: { maxPlayers: 12, boardSize: "auto" },
  }).ok, true);
  for (let index = 1; index < sockets.length; index += 1) {
    assert.equal(manager.join(sockets[index], {
      token: `reaction-player-token-${String(index).padStart(2, "0")}`,
      name: `Player ${index}`,
      roomCode: "PR-12345",
    }).ok, true);
  }
  assert.equal(manager.start(sockets[0]).ok, false);
  for (const socket of sockets) assert.equal(manager.setReady(socket, true).ok, true);
  assert.equal(manager.start(sockets[0]).ok, true);
  const room = manager.rooms.get("PR-12345");
  assert.equal(room.game.cells.length, 16 * 18);
  assert.equal(new Set(room.game.players.map((player) => player.color)).size, 12);
  now += 1;
});

test("tank battle creates valid spawns and server-authoritative projectiles", () => {
  const game = createTankGame(makePlayers(12), { mode: "free", mapId: "desert", friendlyFire: false, matchSeconds: 180 }, 1000);
  assert.equal(game.tanks.length, 12);
  assert.equal(game.projectiles.length, 0);
  for (const tank of game.tanks) {
    assert.equal(tank.x >= 24 && tank.x <= 1176, true);
    assert.equal(tank.y >= 24 && tank.y <= 676, true);
  }
  const shooter = game.tanks[0];
  const shot = shootTank(game, shooter.playerId, 0, "cannon", 2000);
  assert.equal(shot.ok, true);
  assert.equal(game.projectiles.length, 1);
  assert.equal(game.projectiles[0].x >= shooter.x + 30, true);
  assert.equal(shootTank(game, shooter.playerId, 0, "cannon", 2100).ok, false);
  const target = game.tanks[1];
  target.x = shooter.x + 50;
  target.y = shooter.y;
  target.team = "none";
  game.projectiles = [{
    id: "test-hit",
    ownerId: shooter.playerId,
    team: "none",
    weapon: "cannon",
    x: target.x,
    y: target.y,
    vx: 0,
    vy: 0,
    radius: 4,
    damage: 20,
    blastRadius: 0,
    remaining: 1000,
  }];
  tickTankGame(game, 1 / 30, 3000);
  assert.equal(target.hp, 80);
  assert.equal(shooter.damageDealt, 20);
});

test("tank repeated fire requests respect cooldown and never restart the match", () => {
  const game = createTankGame(makePlayers(2), { mode: "free", mapId: "desert", matchSeconds: 180 }, 1000);
  const shooter = game.tanks[0];
  const endAt = game.endAt;
  const aiPosition = game.tanks[1] ? { x: game.tanks[1].x, y: game.tanks[1].y } : null;
  const shooterPosition = { x: shooter.x, y: shooter.y };
  const health = shooter.hp;
  for (let index = 0; index < 20; index += 1) {
    shootTank(game, shooter.playerId, 0, "cannon", 2000 + index * 100);
  }
  assert.equal(game.status, "playing");
  assert.equal(game.projectiles.length, 3);
  assert.equal(game.tanks.length, 2);
  assert.equal(game.tanks.every((tank) => tank.hp === 100), true);
  assert.equal(game.endAt, endAt);
  assert.deepEqual({ x: shooter.x, y: shooter.y }, shooterPosition);
  assert.equal(shooter.hp, health);
  if (aiPosition) assert.deepEqual({ x: game.tanks[1].x, y: game.tanks[1].y }, aiPosition);
});

test("imposters receive only the category and each player's role stays private", () => {
  const players = makePlayers(10);
  const game = createImposterGame(players, { imposters: 2, rounds: 5, votingSeconds: 30 });
  const imposters = game.players.filter((player) => player.isImposter);
  const normals = game.players.filter((player) => !player.isImposter);
  assert.equal(imposters.length, 2);
  assert.equal(normals.length, 8);
  assert.equal(new Set(normals.map((player) => player.secretWord)).size, 1);
  assert.equal(imposters.every((player) => player.secretWord === null), true);
  for (const player of players) {
    const state = publicImposterState(game, player.playerId);
    assert.equal(state.secretWord, game.players.find((entry) => entry.playerId === player.playerId).secretWord);
    assert.equal(state.selfIsImposter, game.players.find((entry) => entry.playerId === player.playerId).isImposter);
    assert.equal(state.discussionSkipVotes, 0);
    assert.equal(state.discussionSkipRequired, 10);
    assert.equal("roles" in state, false);
    assert.equal("normalWord" in state, false);
    assert.equal("imposterWord" in state, false);
  }

  const eliminatedPlayer = game.players[0];
  eliminatedPlayer.eliminated = true;
  assert.equal(publicImposterState(game, eliminatedPlayer.playerId).secretWord, null);

  game.phase = "finished";
  game.winner = "normal";
  const finishedState = publicImposterState(game, players[0].playerId);
  assert.equal(finishedState.roles.filter((role) => role.isImposter).every((role) => role.word === "CATEGORY ONLY"), true);
  assert.equal("imposterWord" in finishedState, false);

  const nextRound = advanceImposterRound({
    ...game,
    phase: "results",
    winner: null,
    round: 1,
    phaseDeadline: 0,
    players: game.players.map((player) => ({ ...player, eliminated: false })),
  }, 1000);
  assert.equal(nextRound.phaseDeadline, 31_000);
  assert.deepEqual(nextRound.discussionSkipVotesByPlayerId, {});
});

test("twelve-player Imposter matches assign two imposters and no imposter word", () => {
  const game = createImposterGame(makePlayers(12), {
    imposters: 2,
    rounds: 5,
    clueSeconds: 30,
    votingSeconds: 30,
  });
  assert.equal(game.players.filter((player) => player.isImposter).length, 2);
  assert.equal(game.players.filter((player) => !player.isImposter).length, 10);
  assert.equal(game.players.filter((player) => player.isImposter).every((player) => player.secretWord === null), true);
  assert.equal(new Set(game.players.filter((player) => !player.isImposter).map((player) => player.secretWord)).size, 1);
  assert.equal("imposterWord" in game, false);
});

test("imposter vote ties eliminate nobody", () => {
  const players = makePlayers(4);
  const game = createImposterGame(players, {
    imposters: 1,
    rounds: 5,
    clueSeconds: 30,
    votingSeconds: 30,
  });
  game.phase = "voting";
  game.votes = {
    [players[0].playerId]: players[1].playerId,
    [players[1].playerId]: players[0].playerId,
    [players[2].playerId]: players[3].playerId,
    [players[3].playerId]: players[2].playerId,
  };
  const result = resolveImposterVote(game, 1000);
  assert.equal(result.phase, "results");
  assert.equal(result.lastVotedOut, null);
  assert.equal(result.players.every((player) => !player.eliminated), true);
});

test("imposter room runs untimed discussion, opening rounds, visible voting, and unanimous skips", () => {
  let now = 5000;
  const io = new FakeIo();
  const manager = new ArcadeRoomManager(io, { now: () => now, codeGenerator: () => "PI-12345" });
  const sockets = Array.from({ length: 4 }, (_, index) => makeSocket(io, `imposter-${index}`));
  assert.equal(manager.create(sockets[0], {
    gameType: "imposter",
    token: "imposter-player-token-00",
    name: "Player 0",
    settings: { maxPlayers: 4, imposters: 1, rounds: 4 },
  }).ok, true);
  assert.equal("discussionSeconds" in manager.rooms.get("PI-12345").settings, false);
  assert.equal("anonymousVotes" in manager.rooms.get("PI-12345").settings, false);
  for (let index = 1; index < sockets.length; index += 1) {
    assert.equal(manager.join(sockets[index], {
      token: `imposter-player-token-${String(index).padStart(2, "0")}`,
      name: `Player ${index}`,
      roomCode: "PI-12345",
    }).ok, true);
  }
  for (const socket of sockets) manager.setReady(socket, true);
  assert.equal(manager.start(sockets[0]).ok, true);
  const room = manager.rooms.get("PI-12345");
  const roleOwner = room.game.players.find((player) => player.isImposter);
  assert.equal(sockets[0].events.filter((event) => event.event === "arcade:state").at(-1).payload.roles, undefined);
  const submitAllClues = () => {
    while (room.game.phase === "clues") {
      const cluePlayerId = room.game.clueOrder[room.game.clueIndex];
      const cluePlayer = room.players.find((player) => player.playerId === cluePlayerId);
      assert.equal(manager.submitClue(io.sockets.sockets.get(cluePlayer.socketId), { text: `Round ${room.game.round} clue` }).ok, true);
    }
  };
  const skipDiscussionUnanimously = () => {
    for (const socket of sockets.slice(0, -1)) assert.equal(manager.skipDiscussion(socket).ok, true);
    assert.equal(room.game.phase, "discussion");
    assert.equal(manager.skipDiscussion(sockets[0]).ok, false);
    assert.equal(manager.skipDiscussion(sockets[sockets.length - 1]).ok, true);
  };
  now += 15_001;
  manager.tick();
  assert.equal(room.game.phase, "clues");
  submitAllClues();
  assert.equal(room.game.phase, "discussion");
  assert.equal(room.game.phaseDeadline, 0);
  assert.equal(manager.castVote(sockets[0], { targetPlayerId: room.players[1].playerId }).ok, false);
  now += 120_000;
  manager.tick();
  assert.equal(room.game.phase, "discussion");
  assert.equal(manager.sendChat(sockets[0], { text: "<script>alert(1)</script>" }).ok, true);
  assert.equal(room.game.chat[0].text, "<script>alert(1)</script>");
  assert.equal(manager.sendChat(sockets[0], { text: "shit happens" }).ok, true);
  assert.equal(room.game.chat[1].text, "**** happens");

  skipDiscussionUnanimously();
  assert.equal(room.game.round, 2);
  assert.equal(room.game.phase, "clues");
  submitAllClues();
  assert.equal(room.game.phase, "discussion");
  skipDiscussionUnanimously();
  assert.equal(room.game.round, 3);
  assert.equal(room.game.phase, "clues");
  submitAllClues();
  assert.equal(room.game.phase, "discussion");
  skipDiscussionUnanimously();
  assert.equal(room.game.phase, "voting");

  const targetFor = (socket) => {
    const player = room.players.find((entry) => entry.socketId === socket.id);
    return player.playerId === roleOwner.playerId
      ? room.game.players.find((entry) => !entry.isImposter).playerId
      : roleOwner.playerId;
  };
  for (const socket of sockets.slice(0, -1)) assert.equal(manager.skipVoting(socket).ok, true);
  assert.equal(room.game.phase, "voting");
  assert.equal(publicImposterState(room.game, room.players[0].playerId).votingSkipVotes, 3);
  assert.equal(manager.castVote(sockets[0], { targetPlayerId: targetFor(sockets[0]) }).ok, false);
  assert.equal(manager.skipVoting(sockets[0]).ok, false);
  assert.equal(manager.skipVoting(sockets[sockets.length - 1]).ok, true);
  assert.equal(room.game.phase, "results");
  assert.equal(room.game.lastVotedOut, null);
  assert.equal(room.game.voteSkipped, true);
  assert.deepEqual(room.game.voteCounts, {});
  assert.deepEqual(room.game.voteDetails, []);

  now += 7_001;
  manager.tick();
  assert.equal(room.game.round, 4);
  assert.equal(room.game.phase, "clues");
  submitAllClues();
  assert.equal(room.game.phase, "discussion");
  skipDiscussionUnanimously();
  assert.equal(room.game.phase, "voting");
  assert.equal(publicImposterState(room.game, room.players[0].playerId).clues.some((clue) => clue.round === 1), true);
  assert.equal(publicImposterState(room.game, room.players[0].playerId).chat.some((entry) => entry.round === 1), true);

  assert.equal(manager.castVote(sockets[0], { targetPlayerId: targetFor(sockets[0]) }).ok, true);
  const liveVotes = sockets[1].events.filter((event) => event.event === "arcade:state").at(-1).payload.voteDetails;
  assert.deepEqual(liveVotes, [{
    voterId: room.players.find((player) => player.socketId === sockets[0].id).playerId,
    targetPlayerId: targetFor(sockets[0]),
  }]);
  assert.equal(manager.skipVoting(sockets[0]).ok, false);
  for (const socket of sockets.slice(1)) assert.equal(manager.castVote(socket, { targetPlayerId: targetFor(socket) }).ok, true);
  assert.equal(room.game.phase, "results");
  assert.equal(room.game.lastVotedOut, roleOwner.playerId);
  assert.equal(room.game.lastVotedWasImposter, true);
  assert.equal(room.game.winner, "normal");
  assert.equal(room.status, "finished");
  const resultState = sockets[0].events.filter((event) => event.event === "arcade:state").at(-1).payload;
  assert.equal(resultState.roles.length, 4);
});
