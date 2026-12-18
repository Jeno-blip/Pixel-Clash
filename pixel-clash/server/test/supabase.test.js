import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import express from "express";
import { SupabaseService, matchResult } from "../src/SupabaseService.js";
import { accountApi } from "../src/accountApi.js";

test("Supabase match conversion records server-selected winners and authenticated identities", () => {
  const result = matchResult({
    code: "PX-12345",
    matchId: "67f6f7a4-4d51-4e51-98e9-858dc76fce10",
    matchStartedAt: 1_000,
    matchEndedAt: 4_000,
    players: [
      { playerId: "fighter-a", userId: "user-a", name: "Player A", seat: 0 },
      { playerId: "fighter-b", userId: null, name: "Player B", seat: 1 },
    ],
    match: {
      winner: 1,
      winnerTeam: "blue",
      fighters: [
        { playerId: "fighter-a", team: "red" },
        { playerId: "fighter-b", team: "blue" },
      ],
    },
  });

  assert.equal(result.gameMode, "pixel_clash");
  assert.equal(result.participants[0].user_id, "user-a");
  assert.equal(result.participants[0].outcome, "loss");
  assert.equal(result.participants[1].user_id, null);
  assert.equal(result.participants[1].outcome, "win");
});

test("arcade match conversion maps winners for Reaction, Tank, and Imposter", () => {
  const common = {
    code: "PR-12345",
    matchId: "8607141d-407d-4479-a5a2-f1e7a021a4fa",
    matchStartedAt: 1_000,
    matchEndedAt: 2_000,
    players: [
      { playerId: "one", userId: "user-one", name: "One" },
      { playerId: "two", userId: "user-two", name: "Two" },
    ],
  };
  const reaction = matchResult({ ...common, game: { winnerPlayerId: "two", players: [{ playerId: "one" }, { playerId: "two" }] } }, "reaction");
  assert.equal(reaction.gameMode, "pixel_reaction");
  assert.deepEqual(reaction.participants.map((player) => player.outcome), ["loss", "win"]);

  const tank = matchResult({
    ...common,
    game: {
      winnerTeam: "red",
      tanks: [
        { playerId: "one", team: "red", kills: 3, deaths: 1 },
        { playerId: "two", team: "blue", kills: 1, deaths: 3 },
      ],
    },
  }, "tank");
  assert.equal(tank.gameMode, "pixel_tank_battle");
  assert.deepEqual(tank.participants.map((player) => player.outcome), ["win", "loss"]);
  assert.equal(tank.participants[0].kills, 3);

  const imposter = matchResult({
    ...common,
    game: {
      winner: "normal",
      players: [{ playerId: "one", isImposter: true }, { playerId: "two", isImposter: false }],
    },
  }, "imposter");
  assert.equal(imposter.gameMode, "pixel_imposter");
  assert.deepEqual(imposter.participants.map((player) => player.outcome), ["loss", "win"]);
});

test("Supabase stays optional for guests but rejects incomplete server credentials", () => {
  assert.equal(new SupabaseService({}).enabled, false);
  assert.throws(() => new SupabaseService({ SUPABASE_URL: "https://example.supabase.co" }), /Set both SUPABASE_URL/);
});

test("account API exposes /api/me and requires a verified bearer token", async (t) => {
  const userId = "d116f4b4-c039-4fe0-9c2a-039391bdf0d2";
  const rows = {
    profiles: { id: userId, username: "test_player", display_name: "Test Player", character_id: "blaze", cosmetics: {} },
    player_settings: { settings: { cameraMode: "follow" } },
    player_progress: { xp: 120, level: 1 },
  };
  const service = {
    enabled: true,
    async verifyAccessToken(token) {
      if (token !== "verified-test-token") {
        const error = new Error("invalid token");
        error.status = 401;
        throw error;
      }
      return { id: userId };
    },
    client: {
      from(table) {
        const query = {
          select() { return query; },
          eq(_column, value) {
            assert.equal(value, userId);
            return query;
          },
          single() { return Promise.resolve({ data: rows.profiles, error: null }); },
          maybeSingle() { return Promise.resolve({ data: rows[table] ?? null, error: null }); },
          then(resolve, reject) {
            return Promise.resolve({ data: [], error: null }).then(resolve, reject);
          },
        };
        return query;
      },
    },
  };
  const app = express();
  app.use("/api", accountApi(service));
  const server = createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const address = server.address();
  const url = `http://127.0.0.1:${address.port}/api/me`;

  assert.equal((await fetch(url)).status, 401);
  assert.equal((await fetch(url, { headers: { Authorization: "Bearer invalid-test-token" } })).status, 401);
  const response = await fetch(url, { headers: { Authorization: "Bearer verified-test-token" } });
  assert.equal(response.status, 200);
  const account = await response.json();
  assert.equal(account.profile.id, userId);
  assert.deepEqual(account.progress, rows.player_progress);
  assert.deepEqual(account.settings, rows.player_settings.settings);
});
