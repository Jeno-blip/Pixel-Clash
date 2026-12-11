import test from "node:test";
import assert from "node:assert/strict";
import {
  ATTACKS,
  createMatch,
  getAttackHitbox,
  getAttackPoint,
  getFighterPose,
  isNewerMatchSnapshot,
  startAttack,
  stepMatch,
} from "../../shared/combat.js";

function activeAttack(kind, options = {}) {
  const fighter = createMatch().fighters[0];
  Object.assign(fighter, options);
  assert.equal(startAttack(fighter, kind), true);
  fighter.attackElapsed = ATTACKS[kind].startup + 0.01;
  return fighter;
}

test("punch pose and hitbox follow the extended fist", () => {
  const fighter = activeAttack("lightPunch", { x: 300, facing: 1 });
  const pose = getFighterPose(fighter);
  const hitbox = getAttackHitbox(fighter);
  const point = getAttackPoint(fighter);

  assert.equal(pose.attackPart, "hand");
  assert.ok(pose.handFront.x > pose.elbowFront.x);
  assert.equal(hitbox.x + hitbox.width / 2, fighter.x + point.x);
  assert.equal(hitbox.y + hitbox.height / 2, fighter.y + point.y);
});

test("front kick extends the foot while keeping the arms defensive", () => {
  const fighter = activeAttack("kick");
  const pose = getFighterPose(fighter);

  assert.equal(pose.attackPart, "foot");
  assert.ok(pose.footFront.x > pose.handFront.x);
  assert.ok(pose.footFront.x > pose.kneeFront.x);
});

test("roundhouse rotates and lifts the attacking leg", () => {
  const fighter = activeAttack("heavyKick");
  const pose = getFighterPose(fighter);

  assert.equal(pose.attackPart, "foot");
  assert.ok(pose.kneeFront.x > 40);
  assert.ok(pose.footFront.y < 80);
  assert.ok(Math.abs(pose.ankleFront.x - pose.hipFront.x) > 18);
  assert.ok(Math.abs(Math.hypot(pose.kneeFront.x - pose.hipFront.x, pose.kneeFront.y - pose.hipFront.y) - 13.5) < 0.001);
  assert.ok(Math.abs(Math.hypot(pose.ankleFront.x - pose.kneeFront.x, pose.ankleFront.y - pose.kneeFront.y) - 13.5) < 0.001);
});

test("jump kick uses the elevated foot while airborne", () => {
  const fighter = activeAttack("jumpAttack", { grounded: false, y: 300 });
  const pose = getFighterPose(fighter);

  assert.equal(pose.attackPart, "foot");
  assert.ok(pose.footFront.y < 70);
  assert.ok(pose.footFront.x > pose.handFront.x);
});

test("sweep hitbox tracks the extended foot near the ground", () => {
  const fighter = activeAttack("sweep", { x: 300, crouching: true });
  const pose = getFighterPose(fighter);
  const hitbox = getAttackHitbox(fighter);

  assert.equal(pose.attackPart, "foot");
  assert.ok(hitbox.y > fighter.y + 70);
  assert.ok(hitbox.x + hitbox.width / 2 >= fighter.x + pose.footFront.x - 1);
});

test("leg segment lengths remain fixed across idle, airborne, and attack poses", () => {
  const fighter = createMatch().fighters[0];
  const poses = [];
  poses.push(getFighterPose(fighter));
  fighter.vx = fighter.speed;
  poses.push(getFighterPose(fighter));
  fighter.grounded = false;
  poses.push(getFighterPose(fighter));
  poses.push(getFighterPose(activeAttack("sweep")));
  fighter.grounded = true;
  fighter.vx = 0;
  fighter.attack = null;
  fighter.resultState = "defeat";
  poses.push(getFighterPose(fighter));

  for (const pose of poses) {
    for (const side of ["Back", "Front"]) {
      const upper = Math.hypot(
        pose[`knee${side}`].x - pose[`hip${side}`].x,
        pose[`knee${side}`].y - pose[`hip${side}`].y,
      );
      const lower = Math.hypot(
        pose[`ankle${side}`].x - pose[`knee${side}`].x,
        pose[`ankle${side}`].y - pose[`knee${side}`].y,
      );
      assert.ok(Math.abs(upper - 13.5) < 0.001);
      assert.ok(Math.abs(lower - 13.5) < 0.001);
      const upperArm = Math.hypot(
        pose[`elbow${side}`].x - pose[`shoulder${side}`].x,
        pose[`elbow${side}`].y - pose[`shoulder${side}`].y,
      );
      const lowerArm = Math.hypot(
        pose[`hand${side}`].x - pose[`elbow${side}`].x,
        pose[`hand${side}`].y - pose[`elbow${side}`].y,
      );
      assert.ok(Math.abs(upperArm - 14) < 0.001);
      assert.ok(Math.abs(lowerArm - 14) < 0.001);
    }
  }
});

test("attack hitboxes are inactive outside active frames", () => {
  const fighter = activeAttack("kick");
  fighter.attackElapsed = ATTACKS.kick.startup + ATTACKS.kick.active;
  assert.equal(getAttackHitbox(fighter), null);
});

test("special poses match fighter abilities and cosmetics do not alter attack poses", () => {
  const firePunch = activeAttack("special", { characterId: "blaze" });
  const firePose = getFighterPose(firePunch);
  assert.equal(firePose.attackPart, "hand");
  assert.ok(firePose.handFront.x > firePose.shoulderFront.x);

  const slam = activeAttack("special", { characterId: "titan" });
  const slamPose = getFighterPose(slam);
  assert.equal(slamPose.attackPart, "ground");
  assert.ok(slamPose.handFront.y > slamPose.shoulderFront.y);
  assert.ok(getAttackHitbox(slam).y > slam.y + 70);

  firePunch.cosmetics = { primary: "#ff0000", height: 1.1 };
  assert.deepEqual(getFighterPose(firePunch), firePose);
});

test("health only decreases during a round and a new match restores starting health", () => {
  const match = createMatch();
  const [player, opponent] = match.fighters;
  player.x = 300;
  opponent.x = 344;
  player.facing = 1;
  opponent.facing = -1;
  startAttack(player, "lightPunch");
  stepMatch(match, {}, {}, 0.1);
  assert.equal(opponent.health, 94);

  opponent.health = 80;
  player.x = 0;
  opponent.x = 900;
  for (let frame = 0; frame < 600; frame += 1) stepMatch(match, {}, {}, 1 / 60);
  assert.equal(opponent.health, 80);
  assert.equal(createMatch().fighters.every((fighter) => fighter.health === 100), true);
});

test("server snapshots have increasing revisions within a round", () => {
  const match = createMatch();
  stepMatch(match, {}, {}, 1 / 60);
  assert.equal(match.revision, 1);
  stepMatch(match, {}, {}, 1 / 60);
  assert.equal(match.revision, 2);
});

test("stale snapshots cannot replace current health, but a new round is accepted", () => {
  const current = { roundId: 2, revision: 45 };
  assert.equal(isNewerMatchSnapshot(current, { roundId: 2, revision: 44, fighters: [] }), false);
  assert.equal(isNewerMatchSnapshot(current, { roundId: 1, revision: 999, fighters: [] }), false);
  assert.equal(isNewerMatchSnapshot(current, { roundId: 3, revision: 0, fighters: [] }), true);
});
