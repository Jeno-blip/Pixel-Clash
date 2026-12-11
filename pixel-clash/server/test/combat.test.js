import test from "node:test";
import assert from "node:assert/strict";
import { createMatch, startAttack, stepMatch } from "../../shared/combat.js";

test("shared combat waits for startup and applies each attack only once", () => {
  const match = createMatch();
  const [player, opponent] = match.fighters;
  player.x = 300;
  opponent.x = 344;
  player.facing = 1;
  opponent.facing = -1;
  assert.equal(startAttack(player, "lightPunch"), true);

  stepMatch(match, {}, {}, 0.05);
  assert.equal(opponent.health, 100);
  stepMatch(match, {}, {}, 0.05);
  assert.equal(opponent.health, 94);
  stepMatch(match, {}, {}, 0.05);
  assert.equal(opponent.health, 94);
});

test("blocking and ultimate charge are resolved by shared combat rules", () => {
  const match = createMatch();
  const [attacker, defender] = match.fighters;
  attacker.x = 300;
  defender.x = 344;
  attacker.facing = 1;
  defender.facing = -1;
  attacker.energy = 0;
  attacker.ultimateEnergy = 0;
  defender.blocking = true;
  startAttack(attacker, "lightPunch");
  stepMatch(match, {}, { block: true }, 0.1);
  assert.equal(defender.health, 99);
  assert.equal(attacker.ultimateEnergy, 8);
});

test("overlapping fighters are separated without crossing the stage walls", () => {
  const match = createMatch();
  const [left, right] = match.fighters;
  left.x = 0;
  right.x = 10;

  stepMatch(match, {}, {}, 0);

  assert.ok(left.x >= 0);
  assert.ok(right.x <= 960 - right.width);
  assert.ok(left.x + left.width - 8 <= right.x + 0.001);
});

test("simultaneous attacks trade instead of cancelling the second hit", () => {
  const match = createMatch();
  const [first, second] = match.fighters;
  first.x = 300;
  second.x = 344;
  assert.equal(startAttack(first, "lightPunch"), true);
  assert.equal(startAttack(second, "lightPunch"), true);

  stepMatch(match, {}, {}, 0.1);

  assert.equal(first.health, 95);
  assert.equal(second.health, 94);
});

test("Spirit Blast consumes energy and deals damage through a server-simulated projectile", () => {
  const match = createMatch();
  const [player, opponent] = match.fighters;
  player.x = 300;
  opponent.x = 450;
  player.energy = 40;
  player.ultimateEnergy = 40;

  for (let frame = 0; frame < 90; frame += 1) {
    stepMatch(match, { spiritBlast: frame === 0 }, {}, 1 / 60);
  }

  assert.ok(player.ultimateEnergy >= 50 && player.ultimateEnergy < 55);
  assert.equal(player.spiritBlastCooldown > 0, true);
  assert.equal(opponent.health, 75);
});

test("six-versus-six matches simulate twelve fighters in the configured world", () => {
  const players = Array.from({ length: 12 }, (_, seat) => ({
    seat,
    name: `Fighter ${seat + 1}`,
    team: seat < 6 ? "red" : "blue",
  }));
  const match = createMatch({
    players,
    format: 6,
    durationSeconds: 60,
    matchMode: "team-deathmatch",
  });

  assert.equal(match.fighters.length, 12);
  assert.equal(match.world.width, 4_800);
  assert.equal(match.world.height, 2_400);
  assert.equal(match.obstacles.length, 2);
  assert.equal(match.fighters.filter((fighter) => fighter.team === "red").length, 6);
  assert.equal(match.fighters.filter((fighter) => fighter.team === "blue").length, 6);
  for (let frame = 0; frame < 600; frame += 1) stepMatch(match, Array(12).fill({}), {}, 1 / 60);
  assert.equal(match.status, "fight");
  assert.ok(Math.abs(match.timer - 50) < 0.001);
});

test("team deathmatch scores eliminations and respawns fighters with protection", () => {
  const players = [
    { seat: 0, name: "Red", team: "red" },
    { seat: 1, name: "Blue", team: "blue" },
  ];
  const match = createMatch({ players, format: 1, matchMode: "team-deathmatch", respawnDelay: 1 });
  const [attacker, target] = match.fighters;
  attacker.x = 300;
  target.x = 344;
  target.health = 1;
  attacker.facing = 1;
  target.facing = -1;
  assert.equal(startAttack(attacker, "lightPunch"), true);
  stepMatch(match, [], {}, 0.1);
  assert.equal(target.health, 0);
  assert.equal(match.teamScores.red, 1);
  for (let frame = 0; frame < 70; frame += 1) stepMatch(match, [], {}, 1 / 60);
  assert.equal(target.health, 100);
  assert.ok(target.spawnProtection > 0);
});

test("team attacks ignore allies and arena barriers block fighters and absorb projectiles", () => {
  const players = [
    { seat: 0, name: "Red One", team: "red" },
    { seat: 1, name: "Red Two", team: "red" },
    { seat: 2, name: "Blue One", team: "blue" },
    { seat: 3, name: "Blue Two", team: "blue" },
  ];
  const match = createMatch({ players, format: 2 });
  const [attacker, ally, target] = match.fighters;
  attacker.x = 300;
  target.x = 344;
  ally.x = 1_000;
  assert.equal(startAttack(attacker, "lightPunch"), true);
  stepMatch(match, [], {}, 0.1);
  assert.equal(ally.health, 100);
  assert.ok(target.health < 100);

  const obstacle = match.obstacles[0];
  attacker.attack = null;
  attacker.attackCooldown = 0;
  attacker.x = obstacle.x - attacker.width - 1;
  attacker.y = obstacle.y;
  stepMatch(match, [{ right: true }, {}, {}, {}], {}, 0.05);
  assert.equal(attacker.x, obstacle.x - attacker.width);

  const previousHealth = obstacle.health;
  match.projectiles.push({
    id: "barrier-test",
    owner: attacker.seat,
    x: obstacle.x - 12,
    y: obstacle.y + 20,
    vx: 460,
    radius: 11,
    damage: 25,
    knockback: 100,
    life: 1,
  });
  stepMatch(match, [], {}, 1 / 30);
  assert.equal(obstacle.health, previousHealth - 25);
  assert.equal(match.projectiles.length, 0);
});

test("J, J, K queues Dragon Strike as a combo cancel", () => {
  const match = createMatch();
  const [player, opponent] = match.fighters;
  player.x = 300;
  opponent.x = 344;
  player.comboHits = 1;
  player.comboTimer = 1.1;
  const inputs = [
    { lightPunch: true },
    {},
    { lightPunch: true },
    {},
    { heavyPunch: true },
  ];

  for (const input of inputs) stepMatch(match, input, {}, 0.05);
  for (let frame = 0; frame < 9; frame += 1) stepMatch(match, {}, {}, 0.05);

  assert.equal(player.lastComboName, "dragonStrike");
});

test("K, K, U queues Lightning Kick as a combo cancel", () => {
  const match = createMatch();
  const [player, opponent] = match.fighters;
  player.x = 300;
  opponent.x = 344;
  player.comboHits = 1;
  player.comboTimer = 1.1;
  const inputs = [
    { heavyPunch: true },
    {},
    { heavyPunch: true },
    {},
    { special: true },
  ];

  for (const input of inputs) stepMatch(match, input, {}, 0.05);
  for (let frame = 0; frame < 9; frame += 1) stepMatch(match, {}, {}, 0.05);

  assert.equal(player.lastComboName, "lightningKick");
});
