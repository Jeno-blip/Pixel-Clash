import test from "node:test";
import assert from "node:assert/strict";
import { processHealthChanges, shakeDamageCamera } from "../../web/src/game/healthEffects.js";

test("health synchronization reports each decrease once and ignores recovery", () => {
  const fighters = [{ health: 84 }, { health: 100 }];
  const previousHealth = [100, 100];
  const damageEvents = [];
  const recordDamage = (fighter, damage, index) => damageEvents.push({ fighter, damage, index });

  processHealthChanges(fighters, previousHealth, recordDamage);
  processHealthChanges(fighters, previousHealth, recordDamage);
  fighters[0].health = 100;
  processHealthChanges(fighters, previousHealth, recordDamage);

  assert.equal(damageEvents.length, 1);
  assert.equal(damageEvents[0].damage, 16);
  assert.equal(damageEvents[0].index, 0);
});

test("health changes still process when the camera is absent", () => {
  const fighters = [{ health: 90 }];
  const previousHealth = [100];
  let observedDamage = 0;

  processHealthChanges(fighters, previousHealth, (_fighter, damage) => {
    observedDamage = damage;
    assert.equal(shakeDamageCamera(undefined, damage, true), false);
  });

  assert.equal(observedDamage, 10);
  assert.equal(previousHealth[0], 90);
});

test("damage shake is limited to valid cameras on active scenes", () => {
  let shakeCount = 0;
  const camera = { shake() { shakeCount += 1; } };

  assert.equal(shakeDamageCamera(camera, 8, true), true);
  assert.equal(shakeDamageCamera(camera, 8, false), false);
  assert.equal(shakeDamageCamera(camera, 0, true), false);
  assert.equal(shakeCount, 1);
});

test("damage shake is safe if a camera is destroyed during the call", () => {
  const camera = {
    shake() {
      throw new Error("Camera has been destroyed");
    },
  };

  assert.equal(shakeDamageCamera(camera, 12, true), false);
});
