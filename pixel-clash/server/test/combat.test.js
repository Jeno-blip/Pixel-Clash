import test from "node:test";
import assert from "node:assert/strict";
import { createMatch, getAttackHitbox, startAttack, stepMatch } from "../../shared/combat.js";

function advanceToPlatform(match, fighter, platformId, startInput = {}) {
  stepMatch(match, [startInput, {}], {}, 1 / 60);
  for (let frame = 0; frame < 60; frame += 1) {
    if (fighter.grounded && fighter.currentPlatformId === platformId) return;
    stepMatch(match, [{}, {}], {}, 1 / 60);
  }
  assert.equal(fighter.currentPlatformId, platformId);
}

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

test("dead fighters cannot start skills or spend combat resources", () => {
  const fighter = createMatch().fighters[0];
  fighter.health = 0;
  fighter.stamina = 12;
  fighter.energy = 100;
  fighter.ultimateEnergy = 100;

  assert.equal(startAttack(fighter, "special"), false);
  assert.equal(startAttack(fighter, "spiritBlast"), false);
  assert.equal(fighter.attack, null);
  assert.equal(fighter.stamina, 12);
  assert.equal(fighter.energy, 100);
});

test("Volt, Viper, and Ryuen specials use distinct movement and hit effects", () => {
  const volt = createMatch({ characterA: "volt" }).fighters[0];
  assert.equal(startAttack(volt, "special"), true);
  assert.ok(volt.dashTimer > 0);
  assert.ok(volt.vx > volt.speed);

  const viper = createMatch({ characterA: "viper" }).fighters[0];
  assert.equal(startAttack(viper, "special"), true);
  viper.attackElapsed = 0.25;
  assert.equal(getAttackHitbox(viper).y, viper.y + 61);

  const match = createMatch({ characterA: "ryuen" });
  const [ryuen, target] = match.fighters;
  ryuen.x = 300;
  target.x = 344;
  assert.equal(startAttack(ryuen, "special"), true);
  stepMatch(match, {}, {}, 0.25);
  assert.ok(target.vy < 0);
  assert.ok(target.health < 100);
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

test("fighters can jump over opponents and face them after crossing", () => {
  const match = createMatch({
    players: [
      { seat: 0, name: "Jumper", team: "red" },
      { seat: 1, name: "Opponent", team: "blue" },
    ],
    format: 1,
  });
  const [jumper, opponent] = match.fighters;
  jumper.x = 300;
  opponent.x = 350;

  for (let frame = 0; frame < 45; frame += 1) {
    stepMatch(match, [{ right: true, jump: frame === 0 }, {}], {}, 1 / 60);
  }

  assert.ok(jumper.x > opponent.x + opponent.width);
  assert.equal(jumper.facing, -1);
});

test("one-way platforms support landing, jumping through, and dropping through", () => {
  const match = createMatch({
    players: [
      { seat: 0, name: "Platform Fighter", team: "red" },
      { seat: 1, name: "Opponent", team: "blue" },
    ],
    format: 1,
  });
  const [fighter] = match.fighters;
  const platform = match.platforms.find((entry) => entry.id === "lower-left");
  fighter.x = platform.x + 24;
  fighter.y = platform.y - fighter.height - 1;
  fighter.vy = 120;
  fighter.grounded = false;
  stepMatch(match, [{}, {}], {}, 1 / 60);
  assert.equal(fighter.currentPlatformId, platform.id);
  assert.equal(fighter.grounded, true);
  assert.equal(fighter.y, platform.y - fighter.height);

  fighter.y = match.world.ground - fighter.height;
  fighter.vy = 0;
  fighter.grounded = true;
  fighter.currentPlatformId = null;
  for (let frame = 0; frame < 20; frame += 1) {
    stepMatch(match, [{ jump: frame === 0 }, {}], {}, 1 / 60);
  }
  assert.ok(fighter.y + fighter.height < platform.y, "the fighter should pass upward through the platform");

  fighter.y = platform.y - fighter.height;
  fighter.vy = 0;
  fighter.grounded = true;
  fighter.currentPlatformId = platform.id;
  stepMatch(match, [{ jump: true, crouch: true }, {}], {}, 1 / 60);
  assert.equal(fighter.grounded, false);
  assert.equal(fighter.dropThroughPlatformId, platform.id);
  for (let frame = 0; frame < 30; frame += 1) stepMatch(match, [{}, {}], {}, 1 / 60);
  assert.equal(fighter.grounded, true);
  assert.equal(fighter.currentPlatformId, null);
  assert.equal(fighter.y, match.world.ground - fighter.height);
});

test("dedicated drop key and crouch-plus-block drop through one-way platforms", () => {
  const match = createMatch({
    players: [
      { seat: 0, name: "Platform Fighter", team: "red" },
      { seat: 1, name: "Opponent", team: "blue" },
    ],
    format: 1,
  });
  const [fighter] = match.fighters;
  const platform = match.platforms.find((entry) => entry.id === "lower-left");
  for (const input of [{ dropDown: true }, { crouch: true, block: true }]) {
    fighter.x = platform.x + 24;
    fighter.y = platform.y - fighter.height;
    fighter.vy = 0;
    fighter.grounded = true;
    fighter.currentPlatformId = platform.id;
    fighter.dropThroughPlatformId = null;
    fighter.previousInput = {};

    stepMatch(match, [input, {}], {}, 1 / 60);

    assert.equal(fighter.grounded, false);
    assert.equal(fighter.dropThroughPlatformId, platform.id);
  }
});

test("S drops from elevated platforms, lands on lower platforms, and crouches on ground", () => {
  const match = createMatch({
    players: [
      { seat: 0, name: "Platform Fighter", team: "red" },
      { seat: 1, name: "Opponent", team: "blue" },
    ],
    format: 1,
  });
  const fighter = match.fighters[0];
  const upper = match.platforms.find((entry) => entry.id === "top-left");
  const lower = match.platforms.find((entry) => entry.id === "middle-left");
  fighter.x = upper.x + 24;
  fighter.y = upper.y - fighter.height;
  fighter.grounded = true;
  fighter.currentPlatformId = upper.id;

  stepMatch(match, [{ crouch: true }, {}], {}, 1 / 60);
  assert.equal(fighter.grounded, false);
  assert.equal(fighter.dropThroughPlatformId, upper.id);
  for (let frame = 0; frame < 60 && !fighter.grounded; frame += 1) {
    stepMatch(match, [{}, {}], {}, 1 / 60);
  }
  assert.equal(fighter.grounded, true);
  assert.equal(fighter.currentPlatformId, lower.id);

  const groundMatch = createMatch();
  const groundFighter = groundMatch.fighters[0];
  stepMatch(groundMatch, [{ crouch: true }, {}], {}, 1 / 60);
  assert.equal(groundFighter.grounded, true);
  assert.equal(groundFighter.crouching, true);
  assert.equal(groundFighter.currentPlatformId, null);
});

test("100 alternating movement and skill inputs keep combat state bounded", () => {
  const match = createMatch();
  const fighter = match.fighters[0];

  for (let frame = 0; frame < 100; frame += 1) {
    stepMatch(match, [{
      right: frame % 2 === 0,
      left: frame % 2 === 1,
      special: frame % 2 === 0,
      lightPunch: frame % 4 === 0,
    }, {}], {}, 1 / 60);
    assert.ok(Number.isFinite(fighter.x));
    assert.ok(fighter.x >= 0 && fighter.x <= match.world.width - fighter.width);
    assert.ok(fighter.energy >= 0 && fighter.energy <= 100);
    assert.ok(fighter.stamina >= 0 && fighter.stamina <= 100);
  }
});

test("repeated Spirit Blast input respects cooldown and energy cost", () => {
  const match = createMatch();
  const fighter = match.fighters[0];
  fighter.energy = 100;
  fighter.ultimateEnergy = 100;

  stepMatch(match, [{ spiritBlast: true }, {}], {}, 1 / 60);
  assert.equal(fighter.energy, 60);
  for (let frame = 1; frame < 100; frame += 1) {
    stepMatch(match, [{ spiritBlast: frame % 2 === 0 }, {}], {}, 1 / 60);
  }
  assert.equal(fighter.attackSerial, 1);
  assert.ok(fighter.energy >= 60 && fighter.energy <= 100);

  for (let frame = 100; frame <= 360; frame += 1) {
    stepMatch(match, [{}, {}], {}, 1 / 60);
  }
  stepMatch(match, [{ spiritBlast: true }, {}], {}, 1 / 60);

  assert.equal(fighter.attackSerial, 2);
  assert.ok(fighter.energy >= 0 && fighter.energy < 70);
});

test("ground, middle, and upper platform routes are reachable with successive jumps", () => {
  const match = createMatch({
    players: [
      { seat: 0, name: "Climber", team: "red" },
      { seat: 1, name: "Opponent", team: "blue" },
    ],
    format: 1,
  });
  const [fighter] = match.fighters;
  const lower = match.platforms.find((entry) => entry.id === "lower-left");
  const middle = match.platforms.find((entry) => entry.id === "middle-left");
  const upper = match.platforms.find((entry) => entry.id === "upper-center");
  const top = match.platforms.find((entry) => entry.id === "top-left");
  fighter.x = lower.x + 24;

  advanceToPlatform(match, fighter, lower.id, { jump: true });
  advanceToPlatform(match, fighter, middle.id, { jump: true });
  const upperOverlapX = upper.x - fighter.width + 2;
  while (fighter.x < upperOverlapX) stepMatch(match, [{ right: true }, {}], {}, 1 / 60);
  stepMatch(match, [{}, {}], {}, 1 / 60);
  assert.equal(fighter.currentPlatformId, middle.id);
  advanceToPlatform(match, fighter, upper.id, { jump: true });
  advanceToPlatform(match, fighter, top.id, { jump: true });
});

test("fighters can attack and receive knockback while standing on a platform", () => {
  const match = createMatch({
    players: [
      { seat: 0, name: "Attacker", team: "red" },
      { seat: 1, name: "Target", team: "blue" },
    ],
    format: 1,
  });
  const [attacker, target] = match.fighters;
  const platform = match.platforms.find((entry) => entry.id === "middle-left");
  attacker.x = platform.x + 40;
  target.x = attacker.x + attacker.width;
  for (const fighter of [attacker, target]) {
    fighter.y = platform.y - fighter.height;
    fighter.grounded = true;
    fighter.currentPlatformId = platform.id;
  }
  attacker.facing = 1;
  target.facing = -1;
  assert.equal(startAttack(attacker, "lightPunch"), true);

  stepMatch(match, [{}, {}], {}, 0.1);

  assert.equal(target.health, 94);
  assert.ok(target.vx > 0);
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

  test("twelve-player combat remains bounded through a simulated twenty-minute skill match", () => {
    const characters = ["ryuen", "blaze", "volt", "viper", "shadow", "titan"];
    const players = Array.from({ length: 12 }, (_, seat) => ({
      seat,
      name: `Fighter ${seat + 1}`,
      characterId: characters[seat % characters.length],
      team: seat < 6 ? "red" : "blue",
    }));
    const match = createMatch({
      players,
      format: 6,
      durationSeconds: 1_200,
      matchMode: "team-deathmatch",
    });
    const inputs = Array.from({ length: 12 }, () => ({}));

    for (let frame = 0; frame < 72_010 && match.status === "fight"; frame += 1) {
      for (let seat = 0; seat < inputs.length; seat += 1) {
        inputs[seat].special = frame % 240 === seat * 3;
        inputs[seat].spiritBlast = frame % 360 === seat * 5;
      }
      stepMatch(match, inputs, {}, 1 / 60);
      assert.ok(match.projectiles.length <= match.fighters.length);
    }

    assert.equal(match.status, "finished");
    assert.ok(match.elapsed >= 1_200 && match.elapsed < 1_200.03);
    assert.ok(match.audioEvents.length <= 64);
    assert.equal(match.fighters.length, 12);
  });

  assert.equal(match.fighters.length, 12);
  assert.equal(match.world.width, 4_800);
  assert.equal(match.world.height, 2_400);
  assert.equal(match.platforms.length, 7);
  assert.equal(match.obstacles, undefined);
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

test("team attacks ignore allies and projectiles pass through one-way platforms", () => {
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

  const platform = match.platforms[0];
  target.x = platform.x + 500;
  match.projectiles.push({
    id: "platform-pass-test",
    owner: attacker.seat,
    x: platform.x - 20,
    y: platform.y + 7,
    vx: 460,
    radius: 11,
    damage: 25,
    knockback: 100,
    life: 1,
  });
  stepMatch(match, [], {}, 0.1);
  assert.equal(match.projectiles.length, 1);
  assert.ok(match.projectiles[0].x > platform.x);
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
