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
  defender.blocking = true;
  startAttack(attacker, "lightPunch");
  stepMatch(match, {}, { block: true }, 0.1);
  assert.equal(defender.health, 99);
  assert.equal(attacker.ultimateEnergy, 8);
});
