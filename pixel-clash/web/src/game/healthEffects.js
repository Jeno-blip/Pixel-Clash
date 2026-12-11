export function processHealthChanges(fighters, previousHealth, onDamage) {
  if (!Array.isArray(fighters) || !Array.isArray(previousHealth) || typeof onDamage !== "function") return;

  for (let index = 0; index < fighters.length; index += 1) {
    const fighter = fighters[index];
    const health = fighter?.health;
    if (!Number.isFinite(health)) continue;

    const previous = previousHealth[index];
    previousHealth[index] = health;
    if (Number.isFinite(previous) && health < previous) {
      onDamage(fighter, previous - health, index);
    }
  }
}

export function shakeDamageCamera(camera, damage, sceneActive) {
  if (!sceneActive || !Number.isFinite(damage) || damage <= 0 || typeof camera?.shake !== "function") return false;
  try {
    camera.shake(95, 0.003 + Math.min(damage, 30) * 0.00015);
    return true;
  } catch {
    return false;
  }
}
