import Phaser from "phaser";
import type { Socket } from "socket.io-client";
import {
  CHARACTERS,
  WORLD,
  chooseAiInput,
  createMatch,
  getAttackPoint,
  getFighterPose,
  isNewerMatchSnapshot,
  stepMatch,
} from "../../../shared/combat.js";

type GameMode = "solo" | "adventure" | "training" | "online";
type Cosmetics = {
  primary: string;
  accent: string;
  skin: string;
  hair: string;
  hairStyle: "short" | "spiky" | "long";
  headband: boolean;
  height: number;
};
type SceneOptions = {
  mode: GameMode;
  characterId: string;
  opponentId?: string;
  cosmetics: Cosmetics;
  socket?: Socket | null;
  stage?: number;
  quality?: "LOW" | "MEDIUM" | "HIGH";
  difficulty?: "EASY" | "NORMAL" | "HARD";
  initialMatch?: any;
  onResult?: (winner: number | null) => void;
};

const FIXED_STEP = 1 / 60;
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
  private cinematicTint!: Phaser.GameObjects.Rectangle;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private match: any = null;
  private previousRemote: any = null;
  private receivedAt = 0;
  private accumulator = 0;
  private elapsed = 0;
  private lastInputSentAt = 0;
  private lastInputSent = "";
  private previousHealth: number[] = [];
  private effects: Array<{ x: number; y: number; vx: number; vy: number; life: number; color: number; damage?: number }> = [];
  private touchInput: Record<string, boolean> = {};
  private previousTouchInput: Record<string, boolean> = {};
  private bannerUntil = 0;
  private didReportResult = false;
  private networkMessage = "";
  private roomStatus = "";
  private readonly onRemoteState = (state: any) => {
    if (!isNewerMatchSnapshot(this.match, state)) return;
    if (Number.isFinite(state?.roundId) && Number.isFinite(this.match?.roundId) && state.roundId > this.match.roundId) {
      this.previousHealth = state.fighters.map((fighter: any) => fighter.health);
      this.didReportResult = false;
    }
    this.previousRemote = this.match;
    this.match = state;
    this.receivedAt = performance.now();
    this.observeHealth();
    this.reportResult();
  };
  private readonly onRoomUpdate = (room: { status?: string }) => {
    this.roomStatus = room.status ?? "";
    if (this.roomStatus === "paused") this.networkMessage = "OPPONENT DISCONNECTED - WAITING TO RECONNECT";
    else if (this.roomStatus === "fight") this.networkMessage = "";
  };
  private readonly onRoomNotice = (notice: { message?: string }) => {
    this.networkMessage = notice.message ?? "";
  };

  constructor(options: SceneOptions) {
    super({ key: "pixel-clash-fight" });
    this.options = options;
  }

  create() {
    this.graphics = this.add.graphics().setDepth(1);
    this.hud = this.add.graphics().setDepth(5);
    this.banner = this.add.text(WORLD.width / 2, 112, "", {
      fontFamily: "monospace", fontSize: "30px", color: "#ffe38a",
      stroke: "#121827", strokeThickness: 7, align: "center",
    }).setOrigin(0.5).setDepth(8).setVisible(false);
    this.statusText = this.add.text(WORLD.width / 2, WORLD.height - 24, "", {
      fontFamily: "monospace", fontSize: "13px", color: "#ffe38a",
      stroke: "#121827", strokeThickness: 3, align: "center",
    }).setOrigin(0.5).setDepth(8);
    this.comboText = this.add.text(WORLD.width / 2, 130, "", {
      fontFamily: "monospace", fontSize: "20px", color: "#ffe38a",
      stroke: "#121827", strokeThickness: 4, align: "center",
    }).setOrigin(0.5).setDepth(8);
    this.leftName = this.add.text(42, 22, "", { fontFamily: "monospace", fontSize: "16px", color: "#fff1d2" }).setDepth(6);
    this.rightName = this.add.text(918, 22, "", { fontFamily: "monospace", fontSize: "16px", color: "#fff1d2" }).setOrigin(1, 0).setDepth(6);
    this.timerText = this.add.text(480, 28, "", { fontFamily: "monospace", fontSize: "24px", color: "#ffe18a" }).setOrigin(0.5, 0).setDepth(6);
    this.add.text(42, 76, "ULT", { fontFamily: "monospace", fontSize: "8px", color: "#efe1ff" }).setDepth(6);
    this.add.text(918, 76, "ULT", { fontFamily: "monospace", fontSize: "8px", color: "#efe1ff" }).setOrigin(1, 0).setDepth(6);
    this.cinematicTint = this.add.rectangle(WORLD.width / 2, WORLD.height / 2, WORLD.width, WORLD.height, 0x080916, 0)
      .setScrollFactor(0).setDepth(7);
    this.keys = this.input.keyboard!.addKeys({
      left: "A", right: "D", jump: "W", crouch: "S", block: "SPACE",
      dash: "SHIFT", lightPunch: "J", heavyPunch: "K", kick: "L",
      special: "U", ultimate: "I", rematch: "R",
    }) as Record<string, Phaser.Input.Keyboard.Key>;
    this.setupMatch();
    this.options.socket?.on("match:state", this.onRemoteState);
    this.options.socket?.on("room:update", this.onRoomUpdate);
    this.options.socket?.on("room:notice", this.onRoomNotice);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanup, this);
  }

  update(_time: number, deltaMs: number) {
    const dt = Math.min(deltaMs / 1000, 0.05);
    this.elapsed += dt;
    const input = this.readInput();
    if (this.options.mode === "online") {
      this.sendInput(input);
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
    this.renderFrame(dt);
  }

  private setupMatch() {
    if (this.options.mode === "online" && this.options.initialMatch) {
      this.match = this.options.initialMatch;
      this.previousRemote = this.match;
      this.previousHealth = this.match.fighters.map((fighter: any) => fighter.health);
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
    this.didReportResult = false;
    this.banner.setText(this.options.mode === "training" ? "TRAINING" : "ROUND 1 - FIGHT!");
    this.banner.setVisible(true);
    this.bannerUntil = this.elapsed + 1.1;
  }

  private readInput() {
    const down = (key: string) => Boolean(this.keys[key]?.isDown || this.touchInput[key]);
    const pressed = (key: string) => Phaser.Input.Keyboard.JustDown(this.keys[key]) ||
      Boolean(this.touchInput[key] && !this.previousTouchInput[key]);
    const crouch = down("crouch");
    const kickPressed = pressed("kick");
    const punchPressed = pressed("lightPunch");
    const jumpAttack = kickPressed && !this.match?.fighters?.[0]?.grounded;
    const dashAttack = punchPressed && down("dash");
    const sweep = kickPressed && crouch;
    const heavyKick = kickPressed && down("dash") && this.match?.fighters?.[0]?.grounded;
    const input: Record<string, boolean> = {
      left: down("left"),
      right: down("right"),
      jump: pressed("jump"),
      crouch,
      block: down("block"),
      dash: pressed("dash"),
      lightPunch: punchPressed && !down("dash") && !crouch,
      heavyPunch: pressed("heavyPunch"),
      kick: kickPressed && !crouch && !jumpAttack && !down("dash"),
      heavyKick,
      sweep,
      jumpAttack,
      dashAttack,
      special: pressed("special"),
      ultimate: pressed("ultimate"),
    };
    if (this.match?.fighters?.[0]?.attack) {
      input.lightPunch = false;
      input.heavyPunch = false;
      input.kick = false;
      input.heavyKick = false;
      input.sweep = false;
      input.jumpAttack = false;
      input.dashAttack = false;
      input.special = false;
      input.ultimate = false;
    }
    this.previousTouchInput = { ...this.touchInput };
    return input;
  }

  setTouchInput(key: string, value: boolean) {
    this.touchInput[key] = value;
  }

  private sendInput(input: Record<string, boolean>) {
    if (!this.options.socket?.connected) return;
    const serialized = JSON.stringify(input);
    const pressedAction = ["lightPunch", "heavyPunch", "kick", "heavyKick", "sweep", "jumpAttack", "dashAttack", "special", "ultimate"].some((key) => input[key]);
    if (serialized !== this.lastInputSent && (pressedAction || performance.now() - this.lastInputSentAt > 30)) {
      this.options.socket.emit("room:input", { input });
      this.lastInputSent = serialized;
      this.lastInputSentAt = performance.now();
    }
  }

  private observeHealth() {
    const fighters = this.match?.fighters;
    if (!fighters) return;
    fighters.forEach((fighter: any, index: number) => {
      const before = this.previousHealth[index];
      if (before !== undefined && fighter.health < before) {
        const damage = before - fighter.health;
        const attacker = fighters[1 - index];
        const hit = attacker.lastHit?.point;
        const color = attacker.lastHit?.attack === "kick" || attacker.lastHit?.attack === "heavyKick" ||
          attacker.lastHit?.attack === "sweep" || attacker.lastHit?.attack === "jumpAttack"
          ? 0xffcb71
          : attacker.characterId === "blaze" && attacker.lastHit?.attack === "special" ? 0xff8346 : 0x9feaff;
        this.burst(hit?.x ?? fighter.x + fighter.width / 2, hit?.y ?? fighter.y + fighter.height / 2, color, 12, damage);
        this.cameras.main.shake(95, 0.003 + Math.min(damage, 30) * 0.00015);
      }
      this.previousHealth[index] = fighter.health;
    });
  }

  private burst(x: number, y: number, color: number, count: number, damage?: number) {
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 55 + Math.random() * 180;
      const maxParticles = this.options.quality === "LOW" ? 30 : this.options.quality === "MEDIUM" ? 65 : 100;
      if (this.effects.length >= maxParticles) this.effects.shift();
      this.effects.push({
        x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 35,
        life: 0.22 + Math.random() * 0.24, color, damage: index === 0 ? damage : undefined,
      });
    }
  }

  private updateEffects(dt: number) {
    this.effects = this.effects.filter((effect) => effect.life > 0);
    for (const effect of this.effects) {
      effect.life -= dt;
      effect.x += effect.vx * dt;
      effect.y += effect.vy * dt;
      effect.vy += 170 * dt;
    }
  }

  private renderFrame(dt: number) {
    this.graphics.clear();
    const palette = this.drawBackground();
    const state = this.renderState();
    if (state?.fighters) {
      state.fighters.forEach((fighter: any, index: number) => this.drawFighter(fighter, index));
      this.drawHud(state);
      const ultimate = state.fighters.some((fighter: any) => fighter.cinematicTimer > 0);
      this.cinematicTint.setAlpha(ultimate ? 0.28 : 0);
      this.cameras.main.setZoom(ultimate ? 1.035 : 1);
      for (const effect of this.effects) this.drawEffect(effect);
      if (state.status === "finished") {
        const winner = state.winner === null ? "DRAW" : state.winner === 0 ? "YOU WIN!" : "OPPONENT WINS";
        this.banner.setText(winner);
        this.banner.setVisible(true);
        this.bannerUntil = Number.POSITIVE_INFINITY;
      }
    }
    const message = this.networkMessage || (this.options.mode === "online" && !this.options.socket?.connected ? "CONNECTING..." : "");
    this.statusText.setText(message || `${palette}  |  A/D MOVE  W JUMP  S CROUCH  J/K/L ATTACK  SPACE BLOCK  U/I SPECIALS  SHIFT DASH`);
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
    return {
      ...this.match,
      fighters: this.match.fighters.map((fighter: any, index: number) => {
        const old = this.previousRemote?.fighters?.[index] ?? fighter;
        return {
          ...fighter,
          x: old.x + (fighter.x - old.x) * alpha,
          y: old.y + (fighter.y - old.y) * alpha,
        };
      }),
    };
  }

  private drawBackground() {
    const theme = this.options.mode === "adventure" ? (this.options.stage ?? 0) % 4 : this.options.mode === "online" ? 0 : 1;
    const palettes = [
      { sky: 0x101b37, horizon: 0x4a2d68, ground: 0x22273d, glow: 0x41c9ee, label: "NEON CITY" },
      { sky: 0x203348, horizon: 0x597459, ground: 0x283b34, glow: 0xb6d687, label: "ANCIENT TEMPLE" },
      { sky: 0x321f2a, horizon: 0xb74632, ground: 0x35222a, glow: 0xffa23e, label: "VOLCANIC ARENA" },
      { sky: 0x163346, horizon: 0x7bb5c7, ground: 0x263e50, glow: 0xc3f0ff, label: "FROZEN KINGDOM" },
      { sky: 0x17142c, horizon: 0x453260, ground: 0x242034, glow: 0xae87f0, label: "SHADOW CASTLE" },
    ];
    const colors = palettes[theme];
    const g = this.graphics;
    g.fillStyle(colors.sky, 1).fillRect(0, 0, WORLD.width, WORLD.height);
    g.fillStyle(colors.horizon, 1).fillRect(0, 190, WORLD.width, 200);
    g.fillStyle(0x171b2a, 1);
    for (let index = 0; index < 17; index += 1) {
      const width = 34 + (index * 19) % 48;
      const height = 80 + (index * 43) % 170;
      const x = index * 62 - ((this.elapsed * 6) % 62);
      g.fillRect(x, 390 - height, width, height);
      g.fillStyle(colors.glow, 0.48);
      for (let row = 0; row < Math.floor(height / 22); row += 1) {
        if ((row + index) % 2 === 0) g.fillRect(x + 7, 399 - height + row * 22, 4, 8);
        if ((row + index) % 3 === 0) g.fillRect(x + 20, 399 - height + row * 22, 4, 8);
      }
      g.fillStyle(0x171b2a, 1);
    }
    g.fillStyle(colors.ground, 1).fillRect(0, WORLD.ground, WORLD.width, WORLD.height - WORLD.ground);
    g.fillStyle(colors.glow, 0.55).fillRect(0, WORLD.ground, WORLD.width, 3);
    g.lineStyle(1, colors.glow, 0.2);
    for (let index = 0; index < 14; index += 1) {
      const x = (index * 83 + this.elapsed * (8 + index % 4)) % WORLD.width;
      const y = 55 + (index * 47) % 300;
      if (theme === 0 || theme === 3) g.lineBetween(x, y, x - 5, y + 15);
      else g.fillCircle(x, y, 2 + (index % 2));
    }
    g.lineStyle(1, 0xc6d2e7, 0.18);
    for (let index = 0; index < 15; index += 1) {
      const x = index * 70;
      g.lineBetween(x, WORLD.ground + 34, x - 48, WORLD.height);
    }
    return colors.label;
  }

  private drawFighter(fighter: any, index: number) {
    const g = this.graphics;
    const cos = fighter.cosmetics ?? (index === 0 ? this.options.cosmetics : undefined);
    const color = Phaser.Display.Color.HexStringToColor(cos?.primary ?? fighter.color).color;
    const accent = Phaser.Display.Color.HexStringToColor(cos?.accent ?? fighter.accent).color;
    const skin = Phaser.Display.Color.HexStringToColor(cos?.skin ?? "#e6b287").color;
    const hair = Phaser.Display.Color.HexStringToColor(cos?.hair ?? "#292437").color;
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
      g.fillStyle(0x172033, 1).fillCircle(px(point.x), py(point.y), radius + 1);
      g.fillStyle(tint, 1).fillCircle(px(point.x), py(point.y), radius);
    };
    const foot = (point: { x: number; y: number }) => {
      const footX = px(point.x) - (facing > 0 ? 1 : 11);
      g.fillStyle(0x172033, 1).fillRect(footX - 1, py(point.y) - 3, 14, 7 * scale);
      g.fillStyle(accent, 1).fillRect(footX, py(point.y) - 2, 12, 5 * scale);
      g.fillStyle(0xf4d089, 0.8).fillRect(footX + (facing > 0 ? 8 : 1), py(point.y) - 2, 3, 2 * scale);
    };

    g.fillStyle(0x080d16, 0.5).fillEllipse(x + 22, WORLD.ground + 2, 54, 9);
    segment(pose.hipBack, pose.kneeBack, color, 9 * scale);
    segment(pose.kneeBack, pose.ankleBack, accent, 7 * scale);
    segment(pose.hipFront, pose.kneeFront, color, 10 * scale);
    segment(pose.kneeFront, pose.ankleFront, accent, 8 * scale);
    foot(pose.footBack);
    foot(pose.footFront);

    const torsoLeft = px(10);
    const torsoRight = px(34);
    const torsoWidth = Math.abs(torsoRight - torsoLeft);
    g.fillStyle(0x172033, 1).fillRoundedRect(Math.min(torsoLeft, torsoRight) - 2, py(pose.torsoTop) - 1, torsoWidth + 4, (pose.torsoBottom - pose.torsoTop) * scale + 3, 5);
    g.fillStyle(color, 1).fillRoundedRect(Math.min(torsoLeft, torsoRight), py(pose.torsoTop), torsoWidth, (pose.torsoBottom - pose.torsoTop) * scale, 4);
    g.fillStyle(accent, 1).fillRect(Math.min(px(pose.hipBack.x), px(pose.hipFront.x)), py(pose.torsoBottom - 9), Math.abs(px(pose.hipFront.x) - px(pose.hipBack.x)) + 6, 5 * scale);
    g.fillStyle(0xffffff, 0.16).fillRect(Math.min(torsoLeft, torsoRight) + 3, py(pose.torsoTop) + 4, Math.max(2, torsoWidth * 0.22), (pose.torsoBottom - pose.torsoTop - 12) * scale);
    segment({ x: 22, y: pose.torsoTop }, pose.neck, skin, 6 * scale);
    joint(pose.hipBack, 5 * scale, color);
    joint(pose.hipFront, 5 * scale, color);

    segment(pose.shoulderBack, pose.elbowBack, color, 8 * scale);
    segment(pose.elbowBack, pose.handBack, skin, 6 * scale);
    segment(pose.shoulderFront, pose.elbowFront, color, 9 * scale);
    segment(pose.elbowFront, pose.handFront, skin, 7 * scale);
    joint(pose.shoulderBack, 4 * scale, accent);
    joint(pose.shoulderFront, 4 * scale, accent);
    joint(pose.elbowBack, 3 * scale, skin);
    joint(pose.elbowFront, 3 * scale, skin);
    joint(pose.handBack, 4 * scale, accent);
    joint(pose.handFront, 5 * scale, accent);
    joint(pose.kneeBack, 4 * scale, color);
    joint(pose.kneeFront, 4 * scale, color);

    const headX = px(pose.head.x);
    const headY = py(pose.head.y);
    g.fillStyle(0x172033, 1).fillRoundedRect(headX - 11 * scale, headY - 10 * scale, 22 * scale, 23 * scale, 5);
    g.fillStyle(skin, 1).fillRoundedRect(headX - 9 * scale, headY - 8 * scale, 18 * scale, 19 * scale, 4);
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

    if (fighter.attack && pose.phase === "active") {
      const point = getAttackPoint(fighter);
      const worldX = px(point.x);
      const worldY = py(point.y);
      const effectColor = fighter.attack === "special" || fighter.attack === "ultimate" ? accent : 0xffef99;
      if (pose.attackPart === "ground") {
        g.lineStyle(4, effectColor, 0.8).lineBetween(worldX - facing * 24, worldY, worldX + facing * 12, worldY);
        g.fillStyle(effectColor, 0.26).fillEllipse(worldX, worldY, 62, 16);
      } else {
        const limb = pose.attackPart === "foot" ? pose.footFront : pose.handFront;
        const trail = pose.attackPart === "foot" ? 20 : 15;
        g.lineStyle(pose.attackPart === "foot" ? 5 : 4, effectColor, 0.8)
          .lineBetween(px(limb.x - facing * trail), py(limb.y + 3), worldX, worldY);
        if (fighter.attack === "special" || fighter.attack === "ultimate") {
          g.fillStyle(effectColor, 0.34).fillCircle(worldX, worldY, fighter.attack === "ultimate" ? 17 : 12);
        }
      }
    }
    if (Math.abs(fighter.vx) > fighter.speed * 1.6) {
      g.fillStyle(accent, 0.25).fillRect(x - facing * 10, y + 38, 12, 4);
    }
  }

  private drawHud(match: any) {
    const [left, right] = match.fighters;
    const g = this.hud;
    g.clear();
    g.fillStyle(0x0c1220, 0.88).fillRoundedRect(20, 18, 920, 67, 8);
    this.drawBar(g, 42, 43, 320, left.health, 100, 0xf05e67);
    this.drawBar(g, 598, 43, 320, right.health, 100, 0xf05e67);
    this.drawBar(g, 42, 65, 210, left.stamina, 100, 0x57cde4, 8);
    this.drawBar(g, 708, 65, 210, right.stamina, 100, 0x57cde4, 8);
    this.drawBar(g, 42, 75, 120, left.ultimateEnergy, 100, 0xae79f0, 5);
    this.drawBar(g, 798, 75, 120, right.ultimateEnergy, 100, 0xae79f0, 5);
    this.leftName.setText(left.name);
    this.rightName.setText(right.name);
    this.timerText.setText(`${Math.ceil(match.timer).toString().padStart(2, "0")}`);
    const combo = Math.max(left.comboHits, right.comboHits);
    this.comboText.setText(combo >= 2 ? `${combo} HIT COMBO!` : "");
  }

  private drawBar(graphics: Phaser.GameObjects.Graphics, x: number, y: number, width: number, value: number, max: number, color: number, height = 12) {
    graphics.fillStyle(0x292d3b, 1).fillRect(x, y, width, height);
    graphics.fillStyle(color, 1).fillRect(x, y, Math.max(0, width * value / max), height);
    graphics.lineStyle(1, 0xe9e0ca, 0.85).strokeRect(x, y, width, height);
  }

  private drawEffect(effect: { x: number; y: number; color: number; damage?: number; life: number }) {
    if (effect.damage !== undefined) {
      this.graphics.fillStyle(effect.color, 0.9).fillCircle(effect.x, effect.y, 3 + effect.life * 5);
      return;
    }
    this.graphics.fillStyle(effect.color, Math.min(1, effect.life * 4)).fillRect(effect.x, effect.y, 4, 4);
  }

  private reportResult() {
    if (this.match?.status === "finished" && !this.didReportResult) {
      this.didReportResult = true;
      this.banner.setVisible(true);
      this.options.onResult?.(this.match.winner);
    }
  }

  private cleanup() {
    this.options.socket?.off("match:state", this.onRemoteState);
    this.options.socket?.off("room:update", this.onRoomUpdate);
    this.options.socket?.off("room:notice", this.onRoomNotice);
  }
}
