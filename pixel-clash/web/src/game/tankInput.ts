export type TankAction = "forward" | "backward" | "tankLeft" | "tankRight" | "turretLeft" | "turretRight" | "fire" | "restart" | "boost" | "pause";

export function tankActionForCode(code: string): TankAction | null {
  switch (code) {
    case "KeyW": return "forward";
    case "KeyS": return "backward";
    case "KeyA": return "tankLeft";
    case "KeyD": return "tankRight";
    case "ArrowLeft": return "turretLeft";
    case "ArrowRight": return "turretRight";
    case "Space": return "fire";
    case "KeyR": return "restart";
    case "ShiftLeft":
    case "ShiftRight":
      return "boost";
    case "Escape": return "pause";
    default: return null;
  }
}

export function tankWeaponCooldown(weapon: string): number {
  if (weapon === "rapid") return 200;
  if (weapon === "heavy") return 2000;
  if (weapon === "explosive") return 3000;
  return 800;
}

export function tankFireAllowed(lastFireAt: number, now: number, weapon: string): boolean {
  return now - lastFireAt >= tankWeaponCooldown(weapon);
}

export type SoloTankShotTank = {
  playerId: string;
  selfPlayerId?: string;
  x: number;
  y: number;
  alive: boolean;
};

export type SoloTankShotProjectile = {
  id: string;
  ownerId: string;
  team: string;
  weapon: string;
  x: number;
  y: number;
  radius: number;
  vx?: number;
  vy?: number;
  damage?: number;
};

export type SoloTankShotState = {
  status: string;
  selfPlayerId: string;
  tanks: Array<{
    playerId: string;
    x: number;
    y: number;
    alive: boolean;
  }>;
  projectiles: SoloTankShotProjectile[];
  revision: number;
};

export function applySoloTankShot<T extends SoloTankShotState>(
  state: T,
  aimAngle: number,
  weapon: string,
): T {
  if (state.status !== "playing") return state;
  const tank = state.tanks.find((entry) => entry.playerId === state.selfPlayerId);
  if (!tank?.alive) return state;
  const speed = weapon === "rapid" ? 610
    : weapon === "heavy" ? 410
      : weapon === "explosive" ? 360 : 520;
  const damage = weapon === "rapid" ? 8
    : weapon === "heavy" ? 40
      : weapon === "explosive" ? 25 : 20;
  const projectile: SoloTankShotProjectile = {
    id: `solo-${Date.now()}-${state.projectiles.length}`,
    ownerId: tank.playerId,
    team: "none",
    weapon,
    x: tank.x + Math.cos(aimAngle) * 31,
    y: tank.y + Math.sin(aimAngle) * 31,
    radius: weapon === "heavy" ? 7 : weapon === "explosive" ? 9 : 4,
    vx: Math.cos(aimAngle) * speed,
    vy: Math.sin(aimAngle) * speed,
    damage,
  };
  return {
    ...state,
    projectiles: [...state.projectiles, projectile],
    revision: state.revision + 1,
  };
}
