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

test("imposter words are assigned server-side and only each player's own word is sent", () => {
  const players = makePlayers(10);
  const game = createImposterGame(players, { imposters: 2, rounds: 5, discussionSeconds: 60, votingSeconds: 30, anonymousVotes: true });
  const imposters = game.players.filter((player) => player.isImposter);
  const normals = game.players.filter((player) => !player.isImposter);
  assert.equal(imposters.length, 2);
  assert.equal(normals.length, 8);
  assert.equal(new Set(normals.map((player) => player.secretWord)).size, 1);
  assert.equal(new Set(imposters.map((player) => player.secretWord)).size, 1);
  assert.notEqual(normals[0].secretWord, imposters[0].secretWord);
  for (const player of players) {
    const state = publicImposterState(game, player.playerId);
    assert.equal(state.secretWord, game.players.find((entry) => entry.playerId === player.playerId).secretWord);
    assert.equal("roles" in state, false);
    assert.equal("normalWord" in state, false);
    assert.equal("imposterWord" in state, false);
  }

  const eliminatedPlayer = game.players[0];
  eliminatedPlayer.eliminated = true;
  assert.equal(publicImposterState(game, eliminatedPlayer.playerId).secretWord, null);

  const nextRound = advanceImposterRound({
    ...game,
    phase: "results",
    winner: null,
    round: 1,
    phaseDeadline: 0,
    players: game.players.map((player) => ({ ...player, eliminated: false })),
  }, 1000);
  assert.equal(nextRound.phaseDeadline, 31_000);
});

test("twelve-player Imposter matches assign two imposters and distinct team words", () => {
  const game = createImposterGame(makePlayers(12), {
    imposters: 2,
    rounds: 5,
    clueSeconds: 30,
    discussionSeconds: 60,
    votingSeconds: 30,
    anonymousVotes: true,
  });
  assert.equal(game.players.filter((player) => player.isImposter).length, 2);
  assert.equal(game.players.filter((player) => !player.isImposter).length, 10);
  assert.equal(new Set(game.players.filter((player) => player.isImposter).map((player) => player.secretWord)).size, 1);
  assert.equal(new Set(game.players.filter((player) => !player.isImposter).map((player) => player.secretWord)).size, 1);
  assert.notEqual(game.normalWord, game.imposterWord);
});

test("imposter vote ties eliminate nobody", () => {
  const players = makePlayers(4);
  const game = createImposterGame(players, {
    imposters: 1,
    rounds: 5,
    clueSeconds: 30,
    discussionSeconds: 60,
    votingSeconds: 30,
    anonymousVotes: true,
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

test("imposter room runs clue, chat, hidden voting, elimination, and winner resolution", () => {
  let now = 5000;
  const io = new FakeIo();
  const manager = new ArcadeRoomManager(io, { now: () => now, codeGenerator: () => "PI-12345" });
  const sockets = Array.from({ length: 4 }, (_, index) => makeSocket(io, `imposter-${index}`));
  assert.equal(manager.create(sockets[0], {
    gameType: "imposter",
    token: "imposter-player-token-00",
    name: "Player 0",
    settings: { maxPlayers: 4, imposters: 1, rounds: 3 },
  }).ok, true);
  assert.equal(manager.updateSettings(sockets[0], { discussionSeconds: 45 }).ok, true);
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
  now += 15_001;
  manager.tick();
  assert.equal(room.game.phase, "clues");
  while (room.game.phase === "clues") {
    const cluePlayerId = room.game.clueOrder[room.game.clueIndex];
    const cluePlayer = room.players.find((player) => player.playerId === cluePlayerId);
    assert.equal(manager.submitClue(io.sockets.sockets.get(cluePlayer.socketId), { text: "A useful clue" }).ok, true);
  }
  assert.equal(room.game.phase, "discussion");
  assert.equal(manager.sendChat(sockets[0], { text: "<script>alert(1)</script>" }).ok, true);
  assert.equal(room.game.chat[0].text, "<script>alert(1)</script>");
  assert.equal(manager.sendChat(sockets[0], { text: "shit happens" }).ok, true);
  assert.equal(room.game.chat[1].text, "**** happens");

  room.game.phase = "voting";
  room.game.votes = {};
  for (const socket of sockets) {
    const player = room.players.find((entry) => entry.socketId === socket.id);
    const target = player.playerId === roleOwner.playerId
      ? room.game.players.find((entry) => !entry.isImposter).playerId
      : roleOwner.playerId;
    assert.equal(manager.castVote(socket, { targetPlayerId: target }).ok, true);
  }
  assert.equal(room.game.phase, "results");
  assert.equal(room.game.lastVotedOut, roleOwner.playerId);
  assert.equal(room.game.lastVotedWasImposter, true);
  assert.equal(room.game.winner, "normal");
  assert.equal(room.status, "finished");
  const resultState = sockets[0].events.filter((event) => event.event === "arcade:state").at(-1).payload;
  assert.equal(resultState.roles.length, 4);
});
