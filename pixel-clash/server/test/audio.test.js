import test from "node:test";
import assert from "node:assert/strict";
import { createMatch, stepMatch } from "../../shared/combat.js";
import { AudioManager, calculateSpatialVolume } from "../../web/src/audio/AudioManager.js";

class FakeParam {
  value = 1;
  cancelScheduledValues() {}
  setValueAtTime(value) { this.value = value; }
  linearRampToValueAtTime(value) { this.value = value; }
}

class FakeNode {
  gain = new FakeParam();
  pan = new FakeParam();
  connections = [];
  connect(destination) { this.connections.push(destination); }
}

class FakeBuffer {
  constructor(channels, frames) {
    this.channels = Array.from({ length: channels }, () => new Float32Array(frames));
  }
  getChannelData(channel) { return this.channels[channel]; }
}

class FakeSource {
  buffer = null;
  loop = false;
  onended = null;
  started = false;
  stopped = false;
  connect() {}
  start() { this.started = true; }
  stop() {
    this.stopped = true;
    this.onended?.();
  }
}

class FakeAudioContext {
  state = "suspended";
  currentTime = 0;
  destination = {};
  bufferCount = 0;
  sources = [];
  gains = [];

  createGain() {
    const node = new FakeNode();
    this.gains.push(node);
    return node;
  }
  createStereoPanner() { return new FakeNode(); }
  createBuffer(channels, frames) {
    this.bufferCount += 1;
    return new FakeBuffer(channels, frames);
  }
  createBufferSource() {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  }
  async resume() { this.state = "running"; }
}

function createManager() {
  const context = new FakeAudioContext();
  return { context, manager: new AudioManager(() => context) };
}

test("spatial audio fades with distance and clamps volume", () => {
  assert.equal(calculateSpatialVolume(0, 1_000), 1);
  assert.ok(calculateSpatialVolume(500, 1_000) < 1);
  assert.equal(calculateSpatialVolume(1_000, 1_000), 0.06);
  assert.equal(calculateSpatialVolume(0, 1_000, 2), 1);
});

test("audio unlocks on demand and caches generated effects", async () => {
  const { context, manager } = createManager();
  assert.equal(manager.isUnlocked, false);
  assert.equal(await manager.unlock(), true);
  assert.equal(manager.isUnlocked, true);
  assert.equal(manager.playSfx("punch-light"), true);
  assert.equal(manager.playSfx("punch-light"), true);
  assert.equal(context.bufferCount, 1);
});

test("simultaneous user gestures share one lazy audio-context startup", async () => {
  const context = new FakeAudioContext();
  let contextCreations = 0;
  const manager = new AudioManager(() => {
    contextCreations += 1;
    return context;
  });

  assert.equal(contextCreations, 0);
  const results = await Promise.all([manager.unlock(), manager.unlock(), manager.unlock()]);

  assert.deepEqual(results, [true, true, true]);
  assert.equal(contextCreations, 1);
  assert.equal(manager.isUnlocked, true);
});

test("audio initialization failures are reported without leaving a partial context", async () => {
  const context = new FakeAudioContext();
  context.createGain = () => { throw new Error("gain unavailable"); };
  const manager = new AudioManager(() => context);

  assert.equal(await manager.unlock(), false);
  assert.equal(manager.isUnlocked, false);
  assert.match(manager.lastError.message, /gain unavailable/);
});

test("UI sounds and combat sounds use independently controlled audio buses", async () => {
  const { context, manager } = createManager();
  await manager.unlock();
  assert.equal(manager.playUi("click"), true);
  assert.equal(manager.playSfx("impact"), true);
  const uiVoice = context.gains[4];
  const effectsVoice = context.gains[5];
  assert.equal(uiVoice.connections[0].connections[0], context.gains[3]);
  assert.equal(effectsVoice.connections[0].connections[0], context.gains[2]);
});

test("audio settings mute their channels and update the master mix", async () => {
  const { context, manager } = createManager();
  await manager.unlock();
  manager.setSettings({ masterVolume: 0.4, muteMusic: true, muteEffects: true });
  assert.equal(context.gains[0].gain.value, 0.4);
  assert.equal(context.gains[1].gain.value, 0);
  assert.equal(context.gains[2].gain.value, 0);
  assert.equal(manager.playSfx("impact"), false);
  assert.equal(manager.playUi("click"), false);
  manager.setSettings({ muteAll: true });
  assert.equal(context.gains[0].gain.value, 0);
});

test("music tracks transition without overlap and cache synthesized buffers", async () => {
  const { context, manager } = createManager();
  await manager.unlock();
  manager.setMusic("lobby");
  assert.equal(manager.currentTrack, "lobby");
  assert.equal(context.sources.length, 1);
  assert.equal(context.sources[0].loop, true);
  manager.setMusic("battle");
  assert.equal(manager.currentTrack, "battle");
  assert.equal(context.sources.length, 2);
  assert.equal(context.sources.filter((source) => source.started && !source.stopped).length, 1);
  manager.setMusic("battle");
  assert.equal(context.sources.length, 2);
  assert.equal(context.bufferCount, 2);
  manager.setMusic(null);
  assert.equal(manager.currentTrack, null);
});

test("failed browser audio resume is reported instead of pretending audio is active", async () => {
  const context = new FakeAudioContext();
  context.resume = async () => { throw new Error("blocked"); };
  const manager = new AudioManager(() => context);
  assert.equal(await manager.unlock(), false);
  assert.equal(manager.isUnlocked, false);
  assert.match(manager.lastError.message, /blocked/);
});

test("match snapshots record attack, confirmed hit/block, movement, projectile, and outcome audio events", () => {
  const match = createMatch();
  match.fighters[0].x = 100;
  match.fighters[1].x = 145;
  for (let tick = 0; tick < 12; tick += 1) {
    stepMatch(match, { lightPunch: true }, { block: true }, 1 / 60);
  }
  assert.ok(match.audioEvents.some((event) => event.type === "attack" && event.attack === "lightPunch"));
  assert.ok(match.audioEvents.some((event) => event.type === "block" && event.targetSeat === 1));

  const movingMatch = createMatch();
  stepMatch(movingMatch, { right: true }, {}, 1 / 60);
  assert.ok(movingMatch.audioEvents.some((event) => event.type === "footstep"));

  const projectileMatch = createMatch({
    players: [
      { seat: 0, team: "red" },
      { seat: 1, team: "blue" },
    ],
    format: 1,
  });
  for (let tick = 0; tick < 30; tick += 1) {
    stepMatch(projectileMatch, { spiritBlast: true }, {}, 1 / 60);
  }
  assert.ok(projectileMatch.audioEvents.some((event) => event.type === "projectile-launch"));

  match.timer = 0.01;
  stepMatch(match, {}, {}, 1 / 60);
  assert.ok(match.audioEvents.some((event) => event.type === "match-end"));
  assert.ok(match.audioEvents.every((event, index, events) => index === 0 || event.id > events[index - 1].id));
});
