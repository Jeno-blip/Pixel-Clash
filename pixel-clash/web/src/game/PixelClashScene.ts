import Phaser from "phaser";
import type { Socket } from "socket.io-client";
import {
  CHARACTERS,
  WORLD,
  chooseAiInput,
  createMatch,
  getAttackHitbox,
  getAttackPoint,
  getFighterPose,
  getHurtbox,
  isNewerMatchSnapshot,
  getPushbox,
  stepMatch,
} from "../../../shared/combat.js";
import { calculateCameraFrame, getOffscreenIndicator, worldToMinimap } from "../../../shared/camera.js";
import { audioManager } from "../audio/AudioManager.js";
import { processHealthChanges, shakeDamageCamera } from "./healthEffects.js";

type GameMode = "solo" | "adventure" | "training" | "online";
type Cosmetics = {
  primary: string;
  accent: string;
  skin: string;
  hair: string;
  hairStyle: "short" | "spiky" | "long";
  headband: boolean;
  height: number;
  pants: string;
  shoes: string;
  outfitStyle: "classic" | "jacket" | "armor";
  pantsStyle: "trousers" | "shorts";
  mask: boolean;
  gloves: boolean;
};
type DropDownKey = "X" | "C" | "ARROWDOWN";
type ParticleEffect = { x: number; y: number; vx: number; vy: number; life: number; color: number; damage?: number };
type SceneOptions = {
  mode: GameMode;
  characterId: string;
  opponentId?: string;
  cosmetics: Cosmetics;
  dropDownKey: DropDownKey;
  socket?: Socket | null;
  stage?: number;
  quality?: "LOW" | "MEDIUM" | "HIGH";
  difficulty?: "EASY" | "NORMAL" | "HARD";
  cameraZoom?: "near" | "normal" | "wide";
  cameraMode?: "follow" | "combat" | "wide";
  initialMatch?: any;
  seat: number;
  onResult?: (winner: number | null) => void;
};

type ServerPerformanceSnapshot = {
  tickAverageMs: number;
  tickP95Ms: number;
  cpuPercent: number;
  memoryBytes: number;
  connectedPlayers: number;
  snapshotsPerSecond: number;
  snapshotAverageBytes: number;
  snapshotMaxBytes: number;
  averageRttMs: number;
  p95RttMs: number;
};

const FIXED_STEP = 1 / 60;
const CURVE_POINTS = 24;
type UnitPoint = readonly [number, number];

function createCirclePoints(count: number): UnitPoint[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = index * Math.PI * 2 / count;
    return [Math.cos(angle), Math.sin(angle)];
  });
}

const CIRCLE_POINTS = {
  small: createCirclePoints(12),
  medium: createCirclePoints(16),
  large: createCirclePoints(CURVE_POINTS),
};
const ROUNDED_RECT_POINTS: readonly (readonly UnitPoint[])[] = [
  [[0, -1], [0.382683432, -0.923879533], [0.707106781, -0.707106781], [0.923879533, -0.382683432], [1, 0]],
  [[1, 0], [0.923879533, 0.382683432], [0.707106781, 0.707106781], [0.382683432, 0.923879533], [0, 1]],
  [[0, 1], [-0.382683432, 0.923879533], [-0.707106781, 0.707106781], [-0.923879533, 0.382683432], [-1, 0]],
  [[-1, 0], [-0.923879533, -0.382683432], [-0.707106781, -0.707106781], [-0.382683432, -0.923879533], [0, -1]],
];

function fillPolygonEllipse(
  graphics: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  points: readonly UnitPoint[],
) {
  const firstPoint = points[0];
  graphics.beginPath().moveTo(x + firstPoint[0] * radiusX, y + firstPoint[1] * radiusY);
  for (let index = 1; index < points.length; index += 1) {
    const point = points[index];
    graphics.lineTo(x + point[0] * radiusX, y + point[1] * radiusY);
  }
  graphics.closePath().fillPath();
}

function fillCircle(graphics: Phaser.GameObjects.Graphics, x: number, y: number, radius: number) {
  const points = radius <= 4 ? CIRCLE_POINTS.small : radius <= 10 ? CIRCLE_POINTS.medium : CIRCLE_POINTS.large;
  fillPolygonEllipse(graphics, x, y, radius, radius, points);
}

function fillEllipse(graphics: Phaser.GameObjects.Graphics, x: number, y: number, width: number, height: number) {
  fillPolygonEllipse(graphics, x, y, width / 2, height / 2, CIRCLE_POINTS.large);
}

function drawRoundedRectangle(
  graphics: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  stroke = false,
) {
  const cornerRadius = Math.max(0, Math.min(radius, width / 2, height / 2));
  if (cornerRadius === 0) {
    if (stroke) graphics.strokeRect(x, y, width, height);
    else graphics.fillRect(x, y, width, height);
    return;
  }

  graphics.beginPath().moveTo(x + cornerRadius, y).lineTo(x + width - cornerRadius, y);
  for (let corner = 0; corner < 4; corner += 1) {
    let centerX: number;
    let centerY: number;
    let points: readonly UnitPoint[];
    if (corner === 0) {
      centerX = x + width - cornerRadius;
      centerY = y + cornerRadius;
      points = ROUNDED_RECT_POINTS[0];
    } else if (corner === 1) {
      centerX = x + width - cornerRadius;
      centerY = y + height - cornerRadius;
      points = ROUNDED_RECT_POINTS[1];
    } else if (corner === 2) {
      centerX = x + cornerRadius;
      centerY = y + height - cornerRadius;
      points = ROUNDED_RECT_POINTS[2];
    } else {
      centerX = x + cornerRadius;
      centerY = y + cornerRadius;
      points = ROUNDED_RECT_POINTS[3];
    }

    for (const point of points) {
      graphics.lineTo(centerX + point[0] * cornerRadius, centerY + point[1] * cornerRadius);
    }
  }
  graphics.closePath();
  if (stroke) graphics.strokePath();
  else graphics.fillPath();
}

export class PixelClashScene extends Phaser.Scene {
  private readonly options: SceneOptions;
  private graphics!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Graphics;
  private banner!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;
  private comboText!: Phaser.GameObjects.Text;
  private leftName!: Phaser.GameObjects.Text;
  private rightName!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;
  private debugText!: Phaser.GameObjects.Text;
  private performanceText!: Phaser.GameObjects.Text;
  private cameraTarget!: Phaser.GameObjects.Zone;
  private cinematicTint!: Phaser.GameObjects.Rectangle;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private match: any = null;
  private previousRemote: any = null;
  private receivedAt = 0;
  private accumulator = 0;
  private elapsed = 0;
  private lastInputSentAt = 0;
  private lastInputSent = "";
  private nextPingAt = 0;
  private pingMs: number | null = null;
  private rttSamples: number[] = [];
  private frameDurations: number[] = [];
  private snapshotSizeSamples: number[] = [];
  private snapshotEmissions = 0;
  private serverStats: ServerPerformanceSnapshot | null = null;
  private nextPerformanceStatsAt = 0;
  private nextOverlayUpdateAt = 0;
  private snapshotReceiveRate = 0;
  private localPredictionOffset = 0;
  private localPredictionOffsetY = 0;
  private localJumpVelocity = 0;
  private showColliderDebug = false;
  private previousHealth: number[] = [];
  private effects: ParticleEffect[] = [];
  private readonly effectPool: ParticleEffect[] = [];
  private fighterLabels: Phaser.GameObjects.Text[] = [];
  private skillLabels: Phaser.GameObjects.Text[] = [];
  private pendingUiActions = new Set<string>();
  private touchInput: Record<string, boolean> = {};
  private previousTouchInput: Record<string, boolean> = {};
  private bannerUntil = 0;
  private didReportResult = false;
  private cameraFollowing = false;
  private cameraFrame: any = null;
  private lastAudioEventId = 0;
  private audioRoundId = 0;
  private networkMessage = "";
  private roomStatus = "";
  private disposed = false;
  private networkEventCount = 0;
  private networkEventRate = 0;
  private networkRateSampleAt = 0;
  private readonly onRemoteState = (state: any) => {
    if (!this.isSceneLive() || !Array.isArray(state?.fighters) || !state.fighters.length ||
        !state.fighters.every((fighter: any) => Number.isFinite(fighter?.seat) &&
          Number.isFinite(fighter?.health) && Number.isFinite(fighter?.x) && Number.isFinite(fighter?.y))) return;
    const hasAuthoritativeMatch = (this.match?.world?.width ?? 0) > WORLD.width;
    if (hasAuthoritativeMatch && !isNewerMatchSnapshot(this.match, state)) return;
    this.networkEventCount += 1;
    this.snapshotEmissions += 1;
    if (this.snapshotEmissions % 10 === 0) {
      this.snapshotSizeSamples.push(new TextEncoder().encode(JSON.stringify(state)).length);
      if (this.snapshotSizeSamples.length > 120) this.snapshotSizeSamples.shift();
    }
    const previousLocalIndex = this.localIndex(this.match);
    const incomingLocalIndex = this.localIndex(state);
    const previousLocalX = this.match?.fighters?.[previousLocalIndex]?.x;
    const previousLocalY = this.match?.fighters?.[previousLocalIndex]?.y;
    const predictedLocalX = Number.isFinite(previousLocalX) ? previousLocalX + this.localPredictionOffset : null;
    const predictedLocalY = Number.isFinite(previousLocalY) ? previousLocalY + this.localPredictionOffsetY : null;
    const roundChanged = Number.isFinite(state?.roundId) &&
      Number.isFinite(this.match?.roundId) && state.roundId !== this.match.roundId;
    if (roundChanged) {
      this.previousHealth = state.fighters.map((fighter: any) => fighter.health);
      this.didReportResult = false;
      this.lastAudioEventId = 0;
      this.audioRoundId = state.roundId;
      this.localPredictionOffset = 0;
      this.localPredictionOffsetY = 0;
      this.localJumpVelocity = 0;
    }
    if (!roundChanged && predictedLocalX !== null && Number.isFinite(state?.fighters?.[incomingLocalIndex]?.x)) {
      this.localPredictionOffset = Math.max(-16, Math.min(16, predictedLocalX - state.fighters[incomingLocalIndex].x));
    }
    const incomingLocal = state?.fighters?.[incomingLocalIndex];
    if (!roundChanged && predictedLocalY !== null && Number.isFinite(incomingLocal?.y)) {
      if (incomingLocal.grounded) {
        this.localPredictionOffsetY = 0;
        this.localJumpVelocity = 0;
      } else {
        this.localPredictionOffsetY = Math.max(-40, Math.min(40, predictedLocalY - incomingLocal.y));
        this.localJumpVelocity = incomingLocal.vy ?? 0;
      }
    }
    this.previousRemote = this.match;
    this.match = state;
    this.configureCamera();
    this.receivedAt = performance.now();
    this.consumeAudioEvents(state);
    this.observeHealth();
    this.reportResult();
  };
  private readonly onRoomUpdate = (room: { status?: string }) => {
    if (!this.isSceneLive()) return;
    this.roomStatus = room.status ?? "";
    if (this.roomStatus === "paused") this.networkMessage = "OPPONENT DISCONNECTED - WAITING TO RECONNECT";
    else if (this.roomStatus === "fight") this.networkMessage = "";
  };
  private readonly onRoomNotice = (notice: { message?: string }) => {
    if (!this.isSceneLive()) return;
    this.networkMessage = notice.message ?? "";
  };
  private readonly onSkillPointerDown = (pointer: Phaser.Input.Pointer) => {
    if (!this.isSceneLive()) return;
    const startX = 248;
    const y = 482;
    const width = 108;
    const gap = 8;
    if (pointer.y < y || pointer.y > y + 34) return;
    const index = Math.floor((pointer.x - startX) / (width + gap));
    const skills = [
      { action: "special", cost: 25 },
      { action: "secondarySpecial", cost: 25 },
      { action: "spiritBlast", cost: 40 },
      { action: "ultimate", cost: 80 },
    ];
    const skill = skills[index];
    if (!skill || pointer.x > startX + index * (width + gap) + width) return;
    const local = this.match?.fighters?.[this.localIndex(this.match)];
    if (local && local.energy >= skill.cost) this.pendingUiActions.add(skill.action);
  };

  constructor(options: SceneOptions) {
    super({ key: "pixel-clash-fight" });
    this.options = options;
  }

  create() {
    if (this.disposed) return;
    this.graphics = this.add.graphics().setDepth(1);
    this.hud = this.add.graphics().setDepth(5);
    this.banner = this.add.text(WORLD.width / 2, 112, "", {
      fontFamily: "monospace", fontSize: "30px", color: "#ffe38a",
      stroke: "#121827", strokeThickness: 7, align: "center",
    }).setOrigin(0.5).setScrollFactor(0).setDepth(8).setVisible(false);
    this.statusText = this.add.text(WORLD.width / 2, WORLD.height - 11, "", {
      fontFamily: "monospace", fontSize: "10px", color: "#ffe38a",
      stroke: "#121827", strokeThickness: 3, align: "center",
    }).setOrigin(0.5).setScrollFactor(0).setDepth(8);
    this.comboText = this.add.text(WORLD.width / 2, 130, "", {
      fontFamily: "monospace", fontSize: "20px", color: "#ffe38a",
      stroke: "#121827", strokeThickness: 4, align: "center",
    }).setOrigin(0.5).setScrollFactor(0).setDepth(8);
    this.leftName = this.add.text(42, 22, "", { fontFamily: "monospace", fontSize: "16px", color: "#fff1d2" }).setScrollFactor(0).setDepth(6);
    this.rightName = this.add.text(918, 22, "", { fontFamily: "monospace", fontSize: "16px", color: "#fff1d2" }).setOrigin(1, 0).setScrollFactor(0).setDepth(6);
    this.timerText = this.add.text(480, 25, "", { fontFamily: "monospace", fontSize: "20px", color: "#ffe18a" }).setOrigin(0.5, 0).setScrollFactor(0).setDepth(6);
    this.scoreText = this.add.text(480, 55, "", { fontFamily: "monospace", fontSize: "9px", color: "#cbd8e4" }).setOrigin(0.5, 0).setScrollFactor(0).setDepth(6);
    this.debugText = this.add.text(12, 102, "", {
      fontFamily: "monospace",
      fontSize: "10px",
      color: "#a9f5c7",
      backgroundColor: "#101523",
      padding: { x: 7, y: 5 },
      lineSpacing: 2,
    }).setScrollFactor(0).setDepth(9).setVisible(false).setY(250);
    this.performanceText = this.add.text(12, 102, "", {
      fontFamily: "monospace",
      fontSize: "10px",
      color: "#a9f5c7",
      backgroundColor: "#101523",
      padding: { x: 7, y: 5 },
      lineSpacing: 2,
    }).setScrollFactor(0).setDepth(10).setVisible(import.meta.env.DEV && this.options.mode === "online");
    this.add.text(42, 76, "ULT", { fontFamily: "monospace", fontSize: "8px", color: "#efe1ff" }).setDepth(6);
    this.add.text(918, 76, "ULT", { fontFamily: "monospace", fontSize: "8px", color: "#efe1ff" }).setOrigin(1, 0).setDepth(6);
    this.cinematicTint = this.add.rectangle(WORLD.width / 2, WORLD.height / 2, WORLD.width, WORLD.height, 0x080916, 0)
      .setScrollFactor(0).setDepth(7);
    this.hud.setScrollFactor(0);
    this.keys = this.input.keyboard!.addKeys({
      left: "A", right: "D", jump: "W", crouch: "S", block: "SPACE",
      dropDown: this.options.dropDownKey === "ARROWDOWN" ? "DOWN" : this.options.dropDownKey,
      dash: "SHIFT", lightPunch: "J", heavyPunch: "K", kick: "L",
      special: "U", ultimate: "I", spiritBlast: "O", secondarySpecial: "P", rematch: "R",
      debugOverlay: "F3", colliderDebug: "F4",
    }) as Record<string, Phaser.Input.Keyboard.Key>;
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onSkillPointerDown);
    this.cameraTarget = this.add.zone(0, 0, 1, 1);
    this.setupMatch();
    this.configureCamera();
    this.options.socket?.on("match:state", this.onRemoteState);
    this.options.socket?.on("room:update", this.onRoomUpdate);
    this.options.socket?.on("room:notice", this.onRoomNotice);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanup, this);
  }

  update(_time: number, deltaMs: number) {
    if (!this.isSceneLive()) return;
    const dt = Math.min(deltaMs / 1000, 0.05);
    this.elapsed += dt;
    this.updatePerformanceMonitoring(deltaMs);
    if (Phaser.Input.Keyboard.JustDown(this.keys.debugOverlay)) {
      this.debugText.setVisible(!this.debugText.visible);
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.colliderDebug)) {
      this.showColliderDebug = !this.showColliderDebug;
    }
    const input = this.readInput();
    if (this.options.mode === "online") {
      this.predictLocalMovement(input, dt);
      this.sendInput(input);
      this.measureNetwork();
      if (this.keys.rematch && Phaser.Input.Keyboard.JustDown(this.keys.rematch) && this.match?.status === "finished") {
        this.options.socket?.emit("room:rematch", { ready: true });
      }
    } else {
      this.accumulator += dt;
      while (this.accumulator >= FIXED_STEP) {
        if (this.match?.status === "fight") {
          const ai = this.options.mode === "training"
            ? {}
            : chooseAiInput(this.match.fighters[1], this.match.fighters[0], this.options.difficulty ?? "NORMAL");
          stepMatch(this.match, input, ai, FIXED_STEP);
          this.consumeAudioEvents(this.match);
          this.observeHealth();
          this.reportResult();
        }
        this.accumulator -= FIXED_STEP;
      }
      if (this.match?.status === "finished" && Phaser.Input.Keyboard.JustDown(this.keys.rematch)) {
        this.setupMatch();
      }
    }

    this.updateEffects(dt);
    this.updateCameraTarget();
    this.renderFrame(dt);
  }

  private setupMatch() {
    if (this.options.mode === "online" && this.options.initialMatch) {
      this.match = this.options.initialMatch;
      this.localPredictionOffset = 0;
      this.localPredictionOffsetY = 0;
      this.localJumpVelocity = 0;
      this.previousRemote = this.match;
      this.previousHealth = this.match.fighters.map((fighter: any) => fighter.health);
      this.lastAudioEventId = this.match.audioEventSequence ?? 0;
      this.audioRoundId = this.match.roundId ?? 0;
      this.didReportResult = false;
      return;
    }
    const opponentId = this.options.opponentId ?? (this.options.mode === "adventure" ? "titan" : "shadow");
    this.match = createMatch({
      mode: this.options.mode,
      characterA: this.options.characterId,
      characterB: opponentId,
      names: ["YOU", this.options.mode === "training" ? "TRAINING DUMMY" : this.options.mode === "online" ? "RIVAL" : "CPU"],
    });
    const local = this.match.fighters[0];
    local.cosmetics = this.options.cosmetics;
    local.color = this.options.cosmetics.primary;
    local.accent = this.options.cosmetics.accent;
    this.previousRemote = this.match;
    this.previousHealth = this.match.fighters.map((fighter: any) => fighter.health);
    this.lastAudioEventId = this.match.audioEventSequence ?? 0;
    this.audioRoundId = this.match.roundId ?? 0;
    this.didReportResult = false;
    this.banner.setText(this.options.mode === "training" ? "TRAINING" : "ROUND 1 - FIGHT!");
    this.banner.setVisible(true);
    this.bannerUntil = this.elapsed + 1.1;
  }

  private localIndex(match: any) {
    const index = match?.fighters?.findIndex((fighter: any) => fighter.seat === this.options.seat) ?? -1;
    return index >= 0 ? index : 0;
  }

  private configureCamera() {
    const camera = this.cameras?.main;
    if (!this.isSceneLive() || !this.match?.world || !this.cameraTarget || !camera) return;
    const { width, height } = this.match.world;
    camera.setBounds(0, 0, width, height);
    const shouldFollow = this.options.mode === "online" && (width > WORLD.width || height > WORLD.height);
    if (shouldFollow && !this.cameraFollowing) {
      camera.startFollow(this.cameraTarget, true, 0.12, 0.12);
      this.cameraFollowing = true;
    } else if (!shouldFollow && this.cameraFollowing) {
      camera.stopFollow();
      this.cameraFollowing = false;
      camera.setScroll(0, 0);
    }
    this.updateCameraTarget();
  }

  private updateCameraTarget() {
    if (!this.match?.fighters || !this.cameraTarget || !this.cameraFollowing || !this.cameras?.main) return;
    this.cameraFrame = calculateCameraFrame(
      this.match,
      this.options.seat,
      { width: 960, height: 540 },
      { zoom: this.options.cameraZoom ?? "normal", mode: this.options.cameraMode ?? "combat" },
    );
    if (!this.cameraFrame) return;
    this.cameraTarget.setPosition(this.cameraFrame.x, this.cameraFrame.y);
  }

  private consumeAudioEvents(match: any) {
    const events = (match?.audioEvents ?? [])
      .filter((event: any) => Number.isInteger(event.id) && event.id > this.lastAudioEventId)
      .sort((first: any, second: any) => first.id - second.id);
    for (const event of events) {
      this.playAudioEvent(event, match);
      this.lastAudioEventId = event.id;
    }
    if (Number.isFinite(match?.audioEventSequence)) {
      this.lastAudioEventId = Math.max(this.lastAudioEventId, match.audioEventSequence);
    }
  }

  private playAudioEvent(event: any, match: any) {
    const fighter = match.fighters?.find((entry: any) => entry.seat === event.seat);
    const listener = match.fighters?.[this.localIndex(match)];
    const position = Number.isFinite(event.x) && Number.isFinite(event.y) ? { x: event.x, y: event.y } : undefined;
    const options = position && listener
      ? {
          position,
          listener: { x: listener.x + listener.width / 2, y: listener.y + listener.height / 2 },
          maxDistance: Math.min(1_800, (match.world?.width ?? WORLD.width) * 0.45),
        }
      : {};
    if (event.type === "attack") {
      const sounds: Record<string, string> = {
        lightPunch: "punch-light",
        fastPunch: "punch-light",
        heavyPunch: "punch-heavy",
        hook: "punch-heavy",
        uppercut: "punch-heavy",
        kick: "kick-light",
        jumpAttack: "kick-light",
        heavyKick: "kick-heavy",
        sweep: "kick-heavy",
        dashAttack: "punch-heavy",
        dragonStrike: "dragon-strike",
        lightningKick: "lightning-kick",
        shadowRush: "shadow-rush",
        skyBreaker: "sky-breaker",
        spiritBlast: "spirit-charge",
        ultimate: "ultimate",
      };
      const characterSound = event.attack === "special"
        ? fighter?.characterId === "shadow" ? "shadow-rush"
          : fighter?.characterId === "titan" ? "sky-breaker"
            : fighter?.characterId === "volt" ? "lightning-kick"
              : fighter?.characterId === "viper" ? "kick-heavy"
                : "dragon-strike"
        : event.attack === "secondarySpecial"
          ? fighter?.characterId === "shadow" ? "shadow-rush"
            : fighter?.characterId === "titan" ? "sky-breaker"
              : "lightning-kick"
          : undefined;
      const sound = characterSound ?? sounds[event.attack];
      if (sound) audioManager.playSfx(sound, options);
      return;
    }
    if (event.type === "hit" && event.attack !== "spiritBlast") {
      audioManager.playSfx("impact", options);
    } else if (event.type === "block") {
      audioManager.playSfx("blocked-hit", options);
    } else if (event.type === "projectile-launch") {
      audioManager.playSfx("spirit-launch", options);
    } else if (event.type === "projectile-impact") {
      audioManager.playSfx("spirit-impact", options);
    } else if (event.type === "jump") {
      audioManager.playSfx("jump", options);
    } else if (event.type === "land") {
      audioManager.playSfx("land", options);
    } else if (event.type === "dash") {
      audioManager.playSfx("dash", options);
    } else if (event.type === "footstep") {
      audioManager.playSfx("footstep", {
        ...options,
        volume: 0.38,
        throttleKey: `footstep-${event.seat}`,
        minimumInterval: 0.24,
      });
    } else if (event.type === "knockout") {
      audioManager.playSfx("knockout", options);
    } else if (event.type === "match-end") {
      audioManager.playUi("confirm");
    }
  }

  private readInput() {
    const down = (key: string) => Boolean(this.keys[key]?.isDown || this.touchInput[key]);
    const pressed = (key: string) => Boolean(this.keys[key] && Phaser.Input.Keyboard.JustDown(this.keys[key])) ||
      Boolean(this.touchInput[key] && !this.previousTouchInput[key]) || this.pendingUiActions.has(key);
    const crouch = down("crouch");
    const jumpPressed = pressed("jump");
    const kickPressed = pressed("kick");
    const punchPressed = pressed("lightPunch");
    const heavyPunchPressed = pressed("heavyPunch");
    const specialPressed = pressed("special");
    const jumpAttack = kickPressed && !this.match?.fighters?.[this.localIndex(this.match)]?.grounded;
    const shadowRush = (down("dash") && down("lightPunch") && down("heavyPunch")) || down("shadowRush");
    const spiritBlast = pressed("spiritBlast") || (down("lightPunch") && down("heavyPunch") && down("special"));
    const skyBreaker = (crouch && down("lightPunch") && down("special")) || down("skyBreaker");
    const dashAttack = punchPressed && down("dash") && !shadowRush;
    const sweep = kickPressed && crouch;
    const heavyKick = kickPressed && down("dash") && this.match?.fighters?.[this.localIndex(this.match)]?.grounded;
    const input: Record<string, boolean> = {
      left: down("left"),
      right: down("right"),
      jump: jumpPressed,
      dropDown: pressed("dropDown") || (crouch && jumpPressed) || (crouch && pressed("block")),
      crouch,
      block: down("block"),
      dash: pressed("dash"),
      lightPunch: punchPressed && !down("dash") && !crouch && !shadowRush && !spiritBlast && !skyBreaker,
      heavyPunch: heavyPunchPressed && !shadowRush && !spiritBlast,
      kick: kickPressed && !crouch && !jumpAttack && !down("dash"),
      heavyKick,
      sweep,
      jumpAttack,
      dashAttack,
      special: specialPressed && !spiritBlast && !skyBreaker,
      secondarySpecial: pressed("secondarySpecial"),
      ultimate: pressed("ultimate"),
      spiritBlast,
      shadowRush,
      skyBreaker,
    };
    this.previousTouchInput = { ...this.touchInput };
    this.pendingUiActions.clear();
    return input;
  }

  setTouchInput(key: string, value: boolean) {
    this.touchInput[key] = value;
  }

  private sendInput(input: Record<string, boolean>) {
    if (!this.options.socket?.connected) return;
    const serialized = JSON.stringify(input);
    const pressedAction = ["crouch", "lightPunch", "heavyPunch", "kick", "heavyKick", "sweep", "jumpAttack", "dashAttack", "special", "secondarySpecial", "ultimate", "spiritBlast", "shadowRush", "skyBreaker"].some((key) => input[key]);
    if (serialized !== this.lastInputSent && (pressedAction || performance.now() - this.lastInputSentAt > 30)) {
      this.options.socket.emit("room:input", { input });
      this.lastInputSent = serialized;
      this.lastInputSentAt = performance.now();
    }
  }

  private predictLocalMovement(input: Record<string, boolean>, dt: number) {
    const fighter = this.match?.fighters?.[this.localIndex(this.match)];
    if (!fighter) return;
    const direction = Number(input.right) - Number(input.left);
    if (direction && !fighter.attack && fighter.dashTimer <= 0) {
      const speedScale = input.block || input.crouch ? 0.55 : 1;
      this.localPredictionOffset += direction * fighter.speed * speedScale * dt;
    }
    this.localPredictionOffset = Math.max(
      -16,
      Math.min(16, this.localPredictionOffset * Math.exp(-4 * dt)),
    );
    if ((input.dropDown || input.crouch) && fighter.grounded && fighter.currentPlatformId &&
        !fighter.hitstun && this.localJumpVelocity === 0) this.localJumpVelocity = 60;
    else if (input.jump && fighter.grounded && this.localJumpVelocity === 0) this.localJumpVelocity = -480;
    if (this.localJumpVelocity !== 0) {
      this.localPredictionOffsetY += this.localJumpVelocity * dt;
      this.localJumpVelocity += 1200 * dt;
      if (this.localPredictionOffsetY >= 0 && this.localJumpVelocity > 0) {
        this.localPredictionOffsetY = 0;
        this.localJumpVelocity = 0;
      }
    }
  }

  private measureNetwork() {
    const socket = this.options.socket;
    if (!socket?.connected || this.elapsed < this.nextPingAt) return;
    this.nextPingAt = this.elapsed + 3;
    const startedAt = performance.now();
    socket.emit("room:ping", {}, (response: { ok?: boolean }) => {
      if (this.isSceneLive() && response?.ok && socket.connected) {
        this.pingMs = Math.round(performance.now() - startedAt);
        this.rttSamples.push(this.pingMs);
        if (this.rttSamples.length > 120) this.rttSamples.shift();
        if (import.meta.env.DEV) socket.emit("performance:rtt", { rttMs: this.pingMs });
      }
    });
  }

  private updatePerformanceMonitoring(deltaMs: number) {
    if (!import.meta.env.DEV || this.options.mode !== "online") return;
    if (Number.isFinite(deltaMs) && deltaMs >= 0) {
      this.frameDurations.push(deltaMs);
      if (this.frameDurations.length > 120) this.frameDurations.shift();
    }
    if (this.elapsed >= this.nextPerformanceStatsAt) {
      this.nextPerformanceStatsAt = this.elapsed + 1;
      this.options.socket?.emit("performance:stats", (response: { ok?: boolean; stats?: ServerPerformanceSnapshot }) => {
        if (this.isSceneLive() && response?.ok && response.stats) this.serverStats = response.stats;
      });
    }
    if (this.elapsed < this.nextOverlayUpdateAt) return;
    this.nextOverlayUpdateAt = this.elapsed + 0.5;
    this.updatePerformanceOverlay();
  }

  private updatePerformanceOverlay() {
    const socket = this.options.socket;
    const server = this.serverStats;
    const averageRtt = this.rttSamples.length
      ? this.rttSamples.reduce((sum, value) => sum + value, 0) / this.rttSamples.length
      : this.pingMs;
    const sortedRtt = [...this.rttSamples].sort((first, second) => first - second);
    const rttP95 = sortedRtt.length
      ? sortedRtt[Math.min(sortedRtt.length - 1, Math.ceil(sortedRtt.length * 0.95) - 1)]
      : null;
    const averageFrame = this.frameDurations.length
      ? this.frameDurations.reduce((sum, value) => sum + value, 0) / this.frameDurations.length
      : 0;
    const sortedFrames = [...this.frameDurations].sort((first, second) => first - second);
    const frameP95 = sortedFrames.length
      ? sortedFrames[Math.min(sortedFrames.length - 1, Math.ceil(sortedFrames.length * 0.95) - 1)]
      : 0;
    const averageSnapshotBytes = this.snapshotSizeSamples.length
      ? this.snapshotSizeSamples.reduce((sum, value) => sum + value, 0) / this.snapshotSizeSamples.length
      : 0;
    const serverSnapshotRate = server?.snapshotsPerSecond ?? 0;
    const serverSnapshotBytes = server?.snapshotAverageBytes ?? averageSnapshotBytes;
    const trafficBytesPerSecond = serverSnapshotRate * serverSnapshotBytes;
    const fps = this.game.loop.actualFps;
    const playerCount = server?.connectedPlayers ?? this.match?.fighters?.length ?? 0;
    this.performanceText.setText([
      `FPS ${Number.isFinite(fps) ? fps.toFixed(0) : "--"}  FRAME ${averageFrame.toFixed(1)}/${frameP95.toFixed(1)}ms avg/p95`,
      `PING ${averageRtt === null ? "--" : averageRtt.toFixed(0)}ms avg / ${rttP95 === null ? "--" : rttP95.toFixed(0)}ms p95`,
      `PLAYERS ${playerCount}  CONNECTION ${socket?.connected ? "CONNECTED" : "DISCONNECTED"}`,
      `SERVER TICK ${server ? `${server.tickAverageMs.toFixed(2)}/${server.tickP95Ms.toFixed(2)}ms avg/p95` : "n/a"}  CPU ${server ? `${server.cpuPercent.toFixed(1)}%` : "n/a"}`,
      `SNAPSHOTS ${serverSnapshotRate.toFixed(1)}/s server / ${this.snapshotReceiveRate.toFixed(1)}/s client`,
      `NETWORK ${(trafficBytesPerSecond / 1024).toFixed(1)}KB/s est.  PAYLOAD ${serverSnapshotBytes.toFixed(0)}B avg / ${(server?.snapshotMaxBytes ?? 0).toFixed(0)}B max`,
    ].join("\n"));
  }

  private observeHealth() {
    const fighters = this.match?.fighters;
    if (!Array.isArray(fighters)) return;
    processHealthChanges(fighters, this.previousHealth, (fighter: any, damage: number) => {
      const hit = fighter.lastDamage?.point;
      const attack = fighter.lastDamage?.attack;
      const attacker = fighters.find((entry: any) => entry.seat === fighter.lastDamage?.attackerSeat);
      const color = attack === "kick" || attack === "heavyKick" ||
        attack === "sweep" || attack === "jumpAttack"
        ? 0xffcb71
        : attacker?.characterId === "blaze" && attack === "special" ? 0xff8346 : 0x9feaff;
      this.burst(hit?.x ?? fighter.x + fighter.width / 2, hit?.y ?? fighter.y + fighter.height / 2, color, 12, damage);
      shakeDamageCamera(this.cameras?.main, damage, this.isSceneLive());
    });
  }

  private burst(x: number, y: number, color: number, count: number, damage?: number) {
    const maxParticles = this.options.quality === "LOW" ? 30 : this.options.quality === "MEDIUM" ? 65 : 100;
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 55 + Math.random() * 180;
      let effect: ParticleEffect | undefined;
      if (this.effects.length >= maxParticles) {
        effect = this.effects[0];
        this.effects[0] = this.effects[this.effects.length - 1];
        this.effects.pop();
      } else effect = this.effectPool.pop();
      const particle = effect ?? { x: 0, y: 0, vx: 0, vy: 0, life: 0, color: 0 };
      Object.assign(particle, {
        x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 35,
        life: 0.22 + Math.random() * 0.24, color, damage: index === 0 ? damage : undefined,
      });
      this.effects.push(particle);
    }
  }

  private updateEffects(dt: number) {
    for (let index = this.effects.length - 1; index >= 0; index -= 1) {
      const effect = this.effects[index];
      effect.life -= dt;
      if (effect.life <= 0) {
        const last = this.effects.pop()!;
        if (index < this.effects.length) this.effects[index] = last;
        if (this.effectPool.length < 100) this.effectPool.push(effect);
        continue;
      }
      effect.x += effect.vx * dt;
      effect.y += effect.vy * dt;
      effect.vy += 170 * dt;
    }
  }

  private renderFrame(dt: number) {
    const camera = this.cameras?.main;
    if (!this.isSceneLive() || !camera) return;
    this.graphics.clear();
    const palette = this.drawBackground();
    const state = this.renderState();
    this.updateDebugOverlay(state);
    if (state?.fighters) {
      this.drawPlatforms(state.platforms ?? []);
      state.fighters.forEach((fighter: any, index: number) => this.drawFighter(fighter, index));
      this.drawProjectiles(state.projectiles ?? []);
      if (this.showColliderDebug) this.drawCollisionDebug(state);
      this.drawHud(state);
      const ultimate = state.fighters.some((fighter: any) => fighter.cinematicTimer > 0);
      this.cinematicTint.setAlpha(ultimate ? 0.28 : 0);
      const targetZoom = (this.cameraFrame?.zoom ?? 1) * (ultimate ? 1.035 : 1);
      const zoomBlend = Math.min(1, dt * 5);
      camera.setZoom(camera.zoom + (targetZoom - camera.zoom) * zoomBlend);
      for (const effect of this.effects) this.drawEffect(effect);
      if (state.status === "finished") {
        const winner = state.winner === null
          ? "DRAW"
          : state.fighters.find((fighter: any) => fighter.seat === state.winner)?.team === state.fighters[this.localIndex(state)]?.team
            ? "YOUR TEAM WINS!"
            : "OPPONENT TEAM WINS";
        this.banner.setText(winner);
        this.banner.setVisible(true);
        this.bannerUntil = Number.POSITIVE_INFINITY;
      }
    }
    const message = this.networkMessage || (this.options.mode === "online" && !this.options.socket?.connected ? "CONNECTING..." : "");
    const ping = this.options.mode === "online" && this.pingMs !== null ? `  RTT ${this.pingMs}ms` : "";
    const local = this.match?.fighters?.[this.localIndex(this.match)];
    const energy = local ? ` | ENERGY ${Math.floor(local.energy)}/100 · O BLAST ${Math.ceil(local.spiritBlastCooldown)}s · P SKILL ${Math.ceil(local.secondarySpecialCooldown)}s` : "";
    this.statusText.setText(message || `${palette} | A/D MOVE W JUMP J/K/L ATTACK U SPECIAL I ULT O BLAST P SKILL · F3 DEBUG F4 COLLIDERS${energy}${ping}`);
    if (!message) this.statusText.setColor("#b9c9d8");
    else this.statusText.setColor("#ffcc83");
    if (this.elapsed > this.bannerUntil && this.match?.status === "fight") this.banner.setVisible(false);
    if (this.options.mode === "online" && this.roomStatus === "paused") this.statusText.setText("OPPONENT DISCONNECTED - GAME PAUSED");
    this.cinematicTint.setDepth(7);
    void dt;
  }

  private renderState() {
    if (this.options.mode !== "online" || !this.match || !this.previousRemote) return this.match;
    const alpha = Math.min(1, (performance.now() - this.receivedAt) / 34);
    const localIndex = this.localIndex(this.match);
    const worldWidth = this.match.world?.width ?? WORLD.width;
    return {
      ...this.match,
      fighters: this.match.fighters.map((fighter: any, index: number) => {
        const old = this.previousRemote?.fighters?.[index] ?? fighter;
        const x = old.x + (fighter.x - old.x) * alpha;
        const predictedX = index === localIndex
          ? Math.max(0, Math.min(worldWidth - fighter.width, x + this.localPredictionOffset))
          : x;
        return {
          ...fighter,
          x: predictedX,
          y: old.y + (fighter.y - old.y) * alpha + (index === localIndex ? this.localPredictionOffsetY : 0),
        };
      }),
    };
  }

  private updateDebugOverlay(match: any) {
    if (this.elapsed - this.networkRateSampleAt >= 1) {
      const interval = this.elapsed - this.networkRateSampleAt;
      this.networkEventRate = Math.round(this.networkEventCount / interval);
      this.snapshotReceiveRate = this.networkEventCount / interval;
      this.networkEventCount = 0;
      this.networkRateSampleAt = this.elapsed;
    }
    if (!this.debugText.visible || !match?.fighters?.length) return;
    const local = match.fighters[this.localIndex(match)];
    const camera = this.cameras?.main;
    if (!camera) return;
    const fps = this.game.loop.actualFps;
    const platform = local.currentPlatformId ?? (local.grounded ? "ground" : "air");
    const alivePlayers = match.fighters.filter((fighter: any) => fighter.health > 0).length;
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    const memoryMb = memory && Number.isFinite(memory.usedJSHeapSize)
      ? `${(memory.usedJSHeapSize / 1_048_576).toFixed(1)}MB`
      : "n/a";
    const socket = this.options.socket;
    const socketListeners = socket
      ? ["match:state", "room:update", "room:notice"].reduce(
          (count, event) => count + socket.listeners(event).length, 0,
        )
      : 0;
    this.debugText.setText([
      `FPS ${Number.isFinite(fps) ? fps.toFixed(0) : "--"}  RTT ${this.pingMs ?? "--"}ms  PLAYERS ${alivePlayers}/${match.fighters.length}`,
      `P${local.seat} X${local.x.toFixed(1)} Y${local.y.toFixed(1)} VX${local.vx.toFixed(1)} VY${local.vy.toFixed(1)}`,
      `STATE ${platform}  ATTACK ${local.attack ?? "none"}  CAMERA ${camera.scrollX.toFixed(0)},${camera.scrollY.toFixed(0)} Z${camera.zoom.toFixed(2)}`,
      `MEM ${memoryMb}  PROJECTILES ${match.projectiles?.length ?? 0}  PARTICLES ${this.effects.length}`,
      `SOCKET LISTENERS ${socketListeners}  STATE EVENTS ${this.networkEventRate}/s  CLIENT RX ${this.snapshotSizeSamples.length ? (this.snapshotSizeSamples.reduce((sum, value) => sum + value, 0) / this.snapshotSizeSamples.length).toFixed(0) : "--"}B avg`,
    ].join("\n"));
  }

  private drawBackground() {
    const mapThemes: Record<string, number> = {
      "neon-city": 0,
      "ancient-temple": 1,
      "volcanic-battleground": 2,
      "frozen-kingdom": 3,
      "shadow-fortress": 4,
    };
    const theme = this.options.mode === "adventure"
      ? (this.options.stage ?? 0) % 4
      : this.options.mode === "online"
        ? mapThemes[this.match?.mapId] ?? 0
        : 1;
    const palettes = [
      { sky: 0x101b37, horizon: 0x4a2d68, ground: 0x22273d, glow: 0x41c9ee, label: "NEON CITY" },
      { sky: 0x203348, horizon: 0x597459, ground: 0x283b34, glow: 0xb6d687, label: "ANCIENT TEMPLE" },
      { sky: 0x321f2a, horizon: 0xb74632, ground: 0x35222a, glow: 0xffa23e, label: "VOLCANIC ARENA" },
      { sky: 0x163346, horizon: 0x7bb5c7, ground: 0x263e50, glow: 0xc3f0ff, label: "FROZEN KINGDOM" },
      { sky: 0x17142c, horizon: 0x453260, ground: 0x242034, glow: 0xae87f0, label: "SHADOW CASTLE" },
    ];
    const colors = palettes[theme];
    const g = this.graphics;
    const world = this.match?.world ?? WORLD;
    g.fillStyle(colors.sky, 1).fillRect(0, 0, world.width, world.height);
    g.fillStyle(colors.horizon, 1).fillRect(0, 0, world.width, world.ground - 70);
    g.fillStyle(0x171b2a, 1);
    for (let index = 0; index < Math.ceil(world.width / 62); index += 1) {
      const width = 34 + (index * 19) % 48;
      const height = 80 + (index * 43) % Math.max(100, Math.min(world.ground * 0.45, 340));
      const x = index * 62;
      g.fillRect(x, world.ground - height, width, height);
      g.fillStyle(colors.glow, 0.48);
      for (let row = 0; row < Math.floor(height / 22); row += 1) {
        if ((row + index) % 2 === 0) g.fillRect(x + 7, world.ground - height + 9 + row * 22, 4, 8);
        if ((row + index) % 3 === 0) g.fillRect(x + 20, world.ground - height + 9 + row * 22, 4, 8);
      }
      g.fillStyle(0x171b2a, 1);
    }
    g.fillStyle(colors.ground, 1).fillRect(0, world.ground, world.width, world.height - world.ground);
    g.fillStyle(colors.glow, 0.55).fillRect(0, world.ground, world.width, 3);
    g.lineStyle(1, colors.glow, 0.2);
    for (let index = 0; index < 14; index += 1) {
      const x = (index * 83 + this.elapsed * (8 + index % 4)) % world.width;
      const y = 55 + (index * 47) % Math.max(100, world.ground - 100);
      if (theme === 0 || theme === 3) g.lineBetween(x, y, x - 5, y + 15);
      else fillCircle(g, x, y, 2 + (index % 2));
    }
    g.lineStyle(1, 0xc6d2e7, 0.18);
    for (let index = 0; index < 15; index += 1) {
      const x = index * world.width / 15;
      g.lineBetween(x, world.ground + 34, x - world.width / 20, world.height);
    }
    return colors.label;
  }

  private drawPlatforms(platforms: any[]) {
    const g = this.graphics;
    const colors: Record<string, number> = {
      "neon-city": 0x48d7e8,
      "ancient-temple": 0xb6d687,
      "volcanic-battleground": 0xffa23e,
      "frozen-kingdom": 0x92e9ff,
      "shadow-fortress": 0x997de7,
    };
    const color = colors[this.match?.mapId] ?? 0x48d7e8;
    for (const platform of platforms) {
      g.fillStyle(0x111623, 0.94);
      drawRoundedRectangle(g, platform.x, platform.y, platform.width, platform.height, 4);
      g.fillStyle(color, 0.78);
      drawRoundedRectangle(g, platform.x + 2, platform.y + 2, platform.width - 4, platform.height - 2, 3);
      g.fillStyle(0xffffff, 0.45).fillRect(platform.x + 4, platform.y + 2, platform.width - 8, 2);
    }
  }

  private drawCollisionDebug(match: any) {
    const g = this.graphics;
    g.lineStyle(1, 0x66ff9a, 0.9);
    for (const fighter of match.fighters) {
      if (fighter.health <= 0) continue;
      const pushbox = getPushbox(fighter);
      const hurtbox = getHurtbox(fighter);
      g.strokeRect(pushbox.x, pushbox.y, pushbox.width, pushbox.height);
      g.lineStyle(1, 0xffd66b, 0.9).strokeRect(hurtbox.x, hurtbox.y, hurtbox.width, hurtbox.height);
      const attackbox = getAttackHitbox(fighter);
      if (attackbox) g.lineStyle(1, 0xff6767, 0.95).strokeRect(attackbox.x, attackbox.y, attackbox.width, attackbox.height);
      g.lineStyle(1, 0x66ff9a, 0.9);
    }
    g.lineStyle(1, 0x93dfff, 0.9);
    for (const platform of match.platforms ?? []) {
      g.strokeRect(platform.x, platform.y, platform.width, platform.height);
    }
  }

  private drawFighter(fighter: any, index: number) {
    const g = this.graphics;
    const label = this.fighterLabels[index] ?? this.add.text(0, 0, "", {
      fontFamily: "monospace", fontSize: "9px", color: fighter.team === "red" ? "#ffaaa5" : "#a8dafa",
      stroke: "#101523", strokeThickness: 3,
    }).setOrigin(0.5, 1).setDepth(4);
    this.fighterLabels[index] = label;
    if (fighter.health <= 0) {
      label.setVisible(false);
      return;
    }
    label.setText(fighter.name);
    label.setPosition(fighter.x + fighter.width / 2, fighter.y - 5);
    label.setAlpha(fighter.spawnProtection > 0 && Math.floor(this.elapsed * 12) % 2 === 0 ? 0.45 : 1);
    const cos = fighter.cosmetics ?? (fighter.seat === this.options.seat ? this.options.cosmetics : undefined);
    const color = Phaser.Display.Color.HexStringToColor(cos?.primary ?? fighter.color).color;
    const accent = Phaser.Display.Color.HexStringToColor(cos?.accent ?? fighter.accent).color;
    const skin = Phaser.Display.Color.HexStringToColor(cos?.skin ?? "#e6b287").color;
    const hair = Phaser.Display.Color.HexStringToColor(cos?.hair ?? "#292437").color;
    const pants = Phaser.Display.Color.HexStringToColor(cos?.pants ?? "#34384c").color;
    const shoes = Phaser.Display.Color.HexStringToColor(cos?.shoes ?? fighter.accent).color;
    const scale = cos?.height ?? 1;
    const x = Math.round(fighter.x);
    const y = Math.round(fighter.y + fighter.height - fighter.height * scale);
    const facing = fighter.facing;
    const px = (local: number) => x + (facing > 0 ? local : fighter.width - local);
    const py = (local: number) => y + local * scale;
    const pose = getFighterPose(fighter);
    const segment = (a: { x: number; y: number }, b: { x: number; y: number }, tint: number, width: number) => {
      g.lineStyle(width + 2, 0x172033, 1).lineBetween(px(a.x), py(a.y), px(b.x), py(b.y));
      g.lineStyle(width, tint, 1).lineBetween(px(a.x), py(a.y), px(b.x), py(b.y));
    };
    const joint = (point: { x: number; y: number }, radius: number, tint: number) => {
      g.fillStyle(0x172033, 1);
      fillCircle(g, px(point.x), py(point.y), radius + 1);
      g.fillStyle(tint, 1);
      fillCircle(g, px(point.x), py(point.y), radius);
    };
    const foot = (point: { x: number; y: number }) => {
      const footX = px(point.x) - (facing > 0 ? 1 : 11);
      g.fillStyle(0x172033, 1).fillRect(footX - 1, py(point.y) - 3, 14, 7 * scale);
      g.fillStyle(shoes, 1).fillRect(footX, py(point.y) - 2, 12, 5 * scale);
      g.fillStyle(0xf4d089, 0.8).fillRect(footX + (facing > 0 ? 8 : 1), py(point.y) - 2, 3, 2 * scale);
    };

    g.fillStyle(0x080d16, 0.5);
    fillEllipse(g, x + 22, fighter.y + fighter.height + 2, 54, 9);
    segment(pose.hipBack, pose.kneeBack, color, 9 * scale);
    segment(pose.kneeBack, pose.ankleBack, cos?.pantsStyle === "shorts" ? skin : pants, 7 * scale);
    segment(pose.hipFront, pose.kneeFront, color, 10 * scale);
    segment(pose.kneeFront, pose.ankleFront, cos?.pantsStyle === "shorts" ? skin : pants, 8 * scale);
    foot(pose.footBack);
    foot(pose.footFront);

    const torsoLeft = px(10);
    const torsoRight = px(34);
    const torsoWidth = Math.abs(torsoRight - torsoLeft);
    g.fillStyle(0x172033, 1);
    drawRoundedRectangle(g, Math.min(torsoLeft, torsoRight) - 2, py(pose.torsoTop) - 1, torsoWidth + 4, (pose.torsoBottom - pose.torsoTop) * scale + 3, 5);
    g.fillStyle(color, 1);
    drawRoundedRectangle(g, Math.min(torsoLeft, torsoRight), py(pose.torsoTop), torsoWidth, (pose.torsoBottom - pose.torsoTop) * scale, 4);
    g.fillStyle(accent, 1).fillRect(Math.min(px(pose.hipBack.x), px(pose.hipFront.x)), py(pose.torsoBottom - 9), Math.abs(px(pose.hipFront.x) - px(pose.hipBack.x)) + 6, 5 * scale);
    g.fillStyle(0xffffff, 0.16).fillRect(Math.min(torsoLeft, torsoRight) + 3, py(pose.torsoTop) + 4, Math.max(2, torsoWidth * 0.22), (pose.torsoBottom - pose.torsoTop - 12) * scale);
    if (cos?.outfitStyle === "jacket") {
      g.lineStyle(2 * scale, accent, 0.9).lineBetween(px(22), py(pose.torsoTop + 4), px(22), py(pose.torsoBottom - 8));
      g.fillStyle(accent, 1).fillTriangle(px(17), py(pose.torsoTop + 2), px(22), py(pose.torsoTop + 11), px(27), py(pose.torsoTop + 2));
    } else if (cos?.outfitStyle === "armor") {
      g.fillStyle(accent, 1);
      drawRoundedRectangle(g, px(5), py(pose.torsoTop + 1), 9 * scale, 8 * scale, 2);
      drawRoundedRectangle(g, px(30), py(pose.torsoTop + 1), 9 * scale, 8 * scale, 2);
    }
    segment({ x: 22, y: pose.torsoTop }, pose.neck, skin, 6 * scale);
    joint(pose.hipBack, 5 * scale, color);
    joint(pose.hipFront, 5 * scale, color);

    segment(pose.shoulderBack, pose.elbowBack, color, 8 * scale);
    segment(pose.elbowBack, pose.handBack, cos?.gloves ? accent : skin, 6 * scale);
    segment(pose.shoulderFront, pose.elbowFront, color, 9 * scale);
    segment(pose.elbowFront, pose.handFront, cos?.gloves ? accent : skin, 7 * scale);
    joint(pose.shoulderBack, 4 * scale, accent);
    joint(pose.shoulderFront, 4 * scale, accent);
    joint(pose.elbowBack, 3 * scale, skin);
    joint(pose.elbowFront, 3 * scale, skin);
    joint(pose.handBack, 4 * scale, cos?.gloves ? accent : skin);
    joint(pose.handFront, 5 * scale, cos?.gloves ? accent : skin);
    joint(pose.kneeBack, 4 * scale, color);
    joint(pose.kneeFront, 4 * scale, color);

    const headX = px(pose.head.x);
    const headY = py(pose.head.y);
    g.fillStyle(0x172033, 1);
    drawRoundedRectangle(g, headX - 11 * scale, headY - 10 * scale, 22 * scale, 23 * scale, 5);
    g.fillStyle(skin, 1);
    drawRoundedRectangle(g, headX - 9 * scale, headY - 8 * scale, 18 * scale, 19 * scale, 4);
    g.fillStyle(hair, 1).fillRect(headX - 10 * scale, headY - 11 * scale, 20 * scale, 7 * scale);
    if (cos?.hairStyle === "long") g.fillRect(headX - 10 * scale, headY - 5 * scale, 5 * scale, 20 * scale);
    if (cos?.hairStyle === "spiky") {
      g.fillRect(headX - 7 * scale, headY - 16 * scale, 5 * scale, 7 * scale);
      g.fillRect(headX + 1 * scale, headY - 15 * scale, 5 * scale, 6 * scale);
    }
    if (cos?.headband) {
      g.fillStyle(accent, 1).fillRect(headX - 9 * scale, headY - 3 * scale, 18 * scale, 3 * scale);
      g.fillRect(headX + (facing > 0 ? 7 : -12) * scale, headY - 2 * scale, 5 * scale, 9 * scale);
    }
    g.fillStyle(0x211d2b, 1).fillRect(px(pose.head.x + 5), headY + 1, 3 * scale, 2 * scale);
    if (cos?.mask) {
      g.fillStyle(color, 1);
      drawRoundedRectangle(g, headX - 8 * scale, headY + 3 * scale, 16 * scale, 6 * scale, 2);
    }

    if (fighter.attack && pose.phase === "active") {
      const point = getAttackPoint(fighter);
      const worldX = px(point.x);
      const worldY = py(point.y);
      const effectColor = ["special", "ultimate", "spiritBlast", "shadowRush", "skyBreaker"].includes(fighter.attack)
        ? accent
        : 0xffef99;
      if (pose.attackPart === "ground") {
        g.lineStyle(4, effectColor, 0.8).lineBetween(worldX - facing * 24, worldY, worldX + facing * 12, worldY);
        g.fillStyle(effectColor, 0.26);
        fillEllipse(g, worldX, worldY, 62, 16);
      } else {
        const limb = pose.attackPart === "foot" ? pose.footFront : pose.handFront;
        const trail = pose.attackPart === "foot" ? 20 : 15;
        g.lineStyle(pose.attackPart === "foot" ? 5 : 4, effectColor, 0.8)
          .lineBetween(px(limb.x - facing * trail), py(limb.y + 3), worldX, worldY);
        if (fighter.attack === "special" || fighter.attack === "ultimate" || fighter.attack === "spiritBlast") {
          g.fillStyle(effectColor, 0.34);
          fillCircle(g, worldX, worldY, fighter.attack === "ultimate" ? 17 : 12);
        }
      }
    }
    if (fighter.attack === "spiritBlast" && pose.phase === "startup") {
      const orbX = (px(pose.handBack.x) + px(pose.handFront.x)) / 2;
      const orbY = (py(pose.handBack.y) + py(pose.handFront.y)) / 2;
      g.fillStyle(accent, 0.18);
      fillCircle(g, orbX, orbY, 8 + pose.extension * 5);
      g.fillStyle(0xf6eaff, 0.78);
      fillCircle(g, orbX, orbY, 3 + pose.extension * 2);
    }
    if (Math.abs(fighter.vx) > fighter.speed * 1.6) {
      g.fillStyle(accent, 0.25).fillRect(x - facing * 10, y + 38, 12, 4);
    }
  }

  private drawProjectiles(projectiles: any[]) {
    for (const projectile of projectiles) {
      const owner = this.match?.fighters?.find((fighter: any) => fighter.seat === projectile.owner);
      const color = owner?.team === "red" ? 0xffa36e : 0x8beaff;
      const direction = Math.sign(projectile.vx);
      this.graphics.lineStyle(5, color, 0.28)
        .lineBetween(projectile.x - direction * 22, projectile.y, projectile.x, projectile.y);
      this.graphics.fillStyle(color, 0.22);
      fillCircle(this.graphics, projectile.x, projectile.y, projectile.radius + 6);
      this.graphics.fillStyle(color, 0.95);
      fillCircle(this.graphics, projectile.x, projectile.y, projectile.radius);
      this.graphics.fillStyle(0xffffff, 0.88);
      fillCircle(this.graphics, projectile.x, projectile.y, Math.max(2, projectile.radius * 0.35));
    }
  }

  private drawHud(match: any) {
    const localIndex = this.localIndex(match);
    const local = match.fighters[localIndex];
    const opponent = match.fighters
      .filter((fighter: any) => fighter.team !== local?.team)
      .sort((a: any, b: any) => Math.abs(a.x - (local?.x ?? 0)) - Math.abs(b.x - (local?.x ?? 0)))[0]
      ?? match.fighters.find((fighter: any) => fighter.seat !== local?.seat)
      ?? local;
    const g = this.hud;
    g.clear();
    g.fillStyle(0x0c1220, 0.9);
    drawRoundedRectangle(g, 20, 18, 920, 70, 8);
    if (local && opponent) {
      this.drawBar(g, 42, 44, 320, local.health, 100, 0xf05e67);
      this.drawBar(g, 598, 44, 320, opponent.health, 100, 0xf05e67);
      this.drawBar(g, 42, 68, 210, local.stamina, 100, 0x57cde4, 7);
      this.drawBar(g, 708, 68, 210, opponent.stamina, 100, 0x57cde4, 7);
      this.drawBar(g, 252, 68, 110, local.energy, 100, 0xae79f0, 7);
      this.drawBar(g, 598, 68, 110, opponent.energy, 100, 0xae79f0, 7);
      this.leftName.setText(`${local.name} · ${local.team.toUpperCase()}`);
      this.rightName.setText(`${opponent.name} · ${opponent.team.toUpperCase()}`);
    }
    this.timerText.setText(`${Math.ceil(match.timer).toString().padStart(2, "0")}`);
    this.scoreText.setText(`TEAM RED ${match.teamScores?.red ?? 0}  ·  ${Math.max(1, Math.ceil(match.fighters.length / 2))}V${Math.max(1, Math.ceil(match.fighters.length / 2))}  ·  TEAM BLUE ${match.teamScores?.blue ?? 0}`);
    const combo = Math.max(...match.fighters.map((fighter: any) => fighter.comboHits));
    this.comboText.setText(combo >= 2 ? `${combo} HIT COMBO!` : "");
    if (this.options.mode === "online" && match.world) {
      const x = 746;
      const y = 476;
      const width = 172;
      const height = 46;
      const mapRect = { x: x + 6, y: y + 5, width: width - 12, height: height - 10 };
      g.fillStyle(0x0c1220, 0.88);
      drawRoundedRectangle(g, x, y, width, height, 5);
      g.lineStyle(1, 0x9db4ca, 0.5);
      drawRoundedRectangle(g, x, y, width, height, 5, true);
      for (const platform of match.platforms ?? []) {
        const point = worldToMinimap({ x: platform.x, y: platform.y }, match.world, mapRect);
        const platformWidth = Math.max(2, platform.width / match.world.width * mapRect.width);
        g.fillStyle(0xc3e7ff, 0.85).fillRect(point.x, point.y, platformWidth, 2);
      }
      if (this.cameraFrame) {
        const left = Math.max(0, this.cameraFrame.worldView.x);
        const top = Math.max(0, this.cameraFrame.worldView.y);
        const right = Math.min(match.world.width, this.cameraFrame.worldView.x + this.cameraFrame.worldView.width);
        const bottom = Math.min(match.world.height, this.cameraFrame.worldView.y + this.cameraFrame.worldView.height);
        const viewTopLeft = worldToMinimap({ x: left, y: top }, match.world, mapRect);
        const viewBottomRight = worldToMinimap({ x: right, y: bottom }, match.world, mapRect);
        g.lineStyle(1, 0xffe38a, 0.9).strokeRect(
          viewTopLeft.x,
          viewTopLeft.y,
          Math.max(2, viewBottomRight.x - viewTopLeft.x),
          Math.max(2, viewBottomRight.y - viewTopLeft.y),
        );
      }
      for (const fighter of match.fighters) {
        const dot = worldToMinimap(
          { x: fighter.x + fighter.width / 2, y: fighter.y + fighter.height / 2 },
          match.world,
          mapRect,
        );
        g.fillStyle(fighter.team === "red" ? 0xff706d : 0x68c9f0, fighter.health > 0 ? 1 : 0.35);
        fillCircle(g, dot.x, dot.y, fighter.seat === this.options.seat ? 4 : 2.5);
      }
      this.drawOffscreenIndicators(g, match);
    }
    this.drawSkillBar(g, local);
  }

  private drawOffscreenIndicators(graphics: Phaser.GameObjects.Graphics, match: any) {
    if (!this.cameraFrame) return;
    for (const fighter of match.fighters) {
      if (fighter.health <= 0 || fighter.seat === this.options.seat) continue;
      const indicator = getOffscreenIndicator(
        { x: fighter.x + fighter.width / 2, y: fighter.y + fighter.height / 2 },
        this.cameraFrame.worldView,
        { width: 960, height: 540 },
      );
      if (!indicator) continue;
      const color = fighter.team === "red" ? 0xff7878 : 0x6fd9ff;
      const directionX = Math.cos(indicator.angle);
      const directionY = Math.sin(indicator.angle);
      const perpendicularX = -directionY;
      const perpendicularY = directionX;
      const tipX = indicator.x + directionX * 8;
      const tipY = indicator.y + directionY * 8;
      const baseX = indicator.x - directionX * 5;
      const baseY = indicator.y - directionY * 5;
      graphics.fillStyle(color, 0.96).fillTriangle(
        tipX,
        tipY,
        baseX + perpendicularX * 6,
        baseY + perpendicularY * 6,
        baseX - perpendicularX * 6,
        baseY - perpendicularY * 6,
      );
    }
  }

  private drawSkillBar(graphics: Phaser.GameObjects.Graphics, fighter: any) {
    if (window.innerWidth <= 650) {
      this.skillLabels.forEach((label) => label.setVisible(false));
      return;
    }
    const skills = [
      { action: "special", label: "U SPECIAL", cost: 25, cooldown: fighter?.specialCooldown ?? 0 },
      { action: "secondarySpecial", label: "P SKILL", cost: 25, cooldown: fighter?.secondarySpecialCooldown ?? 0 },
      { action: "spiritBlast", label: "O BLAST", cost: 40, cooldown: fighter?.spiritBlastCooldown ?? 0 },
      { action: "ultimate", label: "I ULT", cost: 80, cooldown: fighter?.ultimateCooldown ?? 0 },
    ];
    const startX = 248;
    const y = 482;
    const width = 108;
    const gap = 8;
    skills.forEach((skill, index) => {
      const x = startX + index * (width + gap);
      const ready = Boolean(fighter && fighter.energy >= skill.cost && skill.cooldown <= 0);
      graphics.fillStyle(ready ? 0x25334a : 0x171d2a, 0.94);
      drawRoundedRectangle(graphics, x, y, width, 34, 4);
      graphics.lineStyle(1, ready ? 0x9c7bd7 : 0x596171, ready ? 0.85 : 0.55);
      drawRoundedRectangle(graphics, x, y, width, 34, 4, true);
      const text = this.skillLabels[index] ?? this.add.text(x + width / 2, y + 17, "", {
        fontFamily: "monospace", fontSize: "8px", color: ready ? "#e4d8ff" : "#8994a4",
        align: "center", lineSpacing: 1,
      }).setOrigin(0.5).setScrollFactor(0).setDepth(6);
      this.skillLabels[index] = text;
      const detail = skill.cooldown > 0 ? `${skill.cooldown.toFixed(1)}s` : ready ? "READY" : `${skill.cost} ENERGY`;
      text.setText(`${skill.label}\n${detail}`).setColor(ready ? "#e4d8ff" : "#8994a4");
      text.setPosition(x + width / 2, y + 17);
    });
  }

  private drawBar(graphics: Phaser.GameObjects.Graphics, x: number, y: number, width: number, value: number, max: number, color: number, height = 12) {
    graphics.fillStyle(0x292d3b, 1).fillRect(x, y, width, height);
    graphics.fillStyle(color, 1).fillRect(x, y, Math.max(0, width * value / max), height);
    graphics.lineStyle(1, 0xe9e0ca, 0.85).strokeRect(x, y, width, height);
  }

  private drawEffect(effect: { x: number; y: number; color: number; damage?: number; life: number }) {
    if (effect.damage !== undefined) {
      this.graphics.fillStyle(effect.color, 0.9);
      fillCircle(this.graphics, effect.x, effect.y, 3 + effect.life * 5);
      return;
    }
    this.graphics.fillStyle(effect.color, Math.min(1, effect.life * 4)).fillRect(effect.x, effect.y, 4, 4);
  }

  private reportResult() {
    if (this.match?.status === "finished" && !this.didReportResult) {
      this.didReportResult = true;
      this.banner.setVisible(true);
      const local = this.match.fighters[this.localIndex(this.match)];
      const winner = this.match.winnerTeam === undefined
        ? this.match.winner
        : this.match.winnerTeam === null
          ? null
          : this.match.winnerTeam === local?.team
            ? local.seat
            : this.match.fighters.find((fighter: any) => fighter.team === this.match.winnerTeam)?.seat ?? null;
      this.options.onResult?.(winner);
    }
  }

  private isSceneLive() {
    if (this.disposed) return false;
    try {
      return typeof this.sys?.isActive === "function" && this.sys.isActive();
    } catch {
      return false;
    }
  }

  dispose() {
    this.cleanup();
  }

  private cleanup() {
    if (this.disposed) return;
    this.disposed = true;
    this.input?.off(Phaser.Input.Events.POINTER_DOWN, this.onSkillPointerDown);
    this.options.socket?.off("match:state", this.onRemoteState);
    this.options.socket?.off("room:update", this.onRoomUpdate);
    this.options.socket?.off("room:notice", this.onRoomNotice);
  }
}
