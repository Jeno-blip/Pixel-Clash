export const DEFAULT_AUDIO_SETTINGS = {
  masterVolume: 0.8,
  musicVolume: 0.48,
  effectsVolume: 0.78,
  uiVolume: 0.62,
  muteAll: false,
  muteMusic: false,
  muteEffects: false,
};

const MUSIC_TRACKS = {
  lobby: { bpm: 104, root: 50, energy: 0.38, bars: 4, loop: true },
  battle: { bpm: 148, root: 45, energy: 0.72, bars: 4, loop: true },
  victory: { bpm: 128, root: 57, energy: 0.82, bars: 2, loop: false },
  defeat: { bpm: 84, root: 43, energy: 0.45, bars: 2, loop: false },
};

const SOUND_PROFILES = {
  "ui-click": { duration: 0.055, from: 760, to: 510, tone: 0.72, noise: 0.02 },
  "ui-ready": { duration: 0.20, from: 540, to: 920, tone: 0.82, noise: 0.05 },
  "ui-join": { duration: 0.23, from: 440, to: 880, tone: 0.76, noise: 0.02 },
  "ui-leave": { duration: 0.24, from: 620, to: 300, tone: 0.72, noise: 0.04 },
  "ui-confirm": { duration: 0.28, from: 480, to: 980, tone: 0.75, noise: 0.02 },
  "ui-countdown": { duration: 0.30, from: 320, to: 640, tone: 0.8, noise: 0.02 },
  "ui-error": { duration: 0.32, from: 300, to: 180, tone: 0.65, noise: 0.15 },
  "punch-light": { duration: 0.16, from: 530, to: 150, tone: 0.32, noise: 0.62 },
  "punch-heavy": { duration: 0.28, from: 300, to: 70, tone: 0.45, noise: 0.7 },
  "kick-light": { duration: 0.20, from: 430, to: 100, tone: 0.35, noise: 0.62 },
  "kick-heavy": { duration: 0.32, from: 260, to: 55, tone: 0.52, noise: 0.72 },
  impact: { duration: 0.20, from: 150, to: 45, tone: 0.55, noise: 0.72 },
  "blocked-hit": { duration: 0.16, from: 220, to: 420, tone: 0.62, noise: 0.38 },
  jump: { duration: 0.16, from: 220, to: 510, tone: 0.48, noise: 0.28 },
  land: { duration: 0.14, from: 130, to: 55, tone: 0.5, noise: 0.52 },
  footstep: { duration: 0.075, from: 105, to: 62, tone: 0.32, noise: 0.48 },
  dash: { duration: 0.21, from: 690, to: 125, tone: 0.34, noise: 0.68 },
  "spirit-charge": { duration: 0.46, from: 240, to: 960, tone: 0.88, noise: 0.08 },
  "spirit-launch": { duration: 0.30, from: 980, to: 170, tone: 0.7, noise: 0.42 },
  "spirit-impact": { duration: 0.42, from: 110, to: 38, tone: 0.66, noise: 0.78 },
  "dragon-strike": { duration: 0.34, from: 450, to: 65, tone: 0.58, noise: 0.7 },
  "lightning-kick": { duration: 0.34, from: 1_100, to: 240, tone: 0.62, noise: 0.44 },
  "shadow-rush": { duration: 0.32, from: 820, to: 100, tone: 0.36, noise: 0.72 },
  "sky-breaker": { duration: 0.40, from: 180, to: 1_050, tone: 0.64, noise: 0.42 },
  ultimate: { duration: 0.58, from: 140, to: 1_200, tone: 0.82, noise: 0.38 },
  knockout: { duration: 0.45, from: 260, to: 42, tone: 0.6, noise: 0.62 },
};

const MUSIC_NOTES = [0, 3, 7, 10, 7, 3, 5, 7, 0, 3, 8, 12, 10, 7, 5, 3];

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function createAudioContext() {
  const Constructor = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  return Constructor ? new Constructor({ latencyHint: "interactive" }) : null;
}

function setParam(param, value, context, rampSeconds = 0.04) {
  const now = context.currentTime;
  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(value, now + rampSeconds);
}

function synthesizeMusic(context, track) {
  const profile = MUSIC_TRACKS[track];
  const sampleRate = 22_050;
  const duration = profile.bars * 4 * 60 / profile.bpm;
  const frameCount = Math.ceil(sampleRate * duration);
  const buffer = context.createBuffer(2, frameCount, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const beatLength = 60 / profile.bpm;
  const rootHz = 440 * 2 ** ((profile.root - 69) / 12);

  for (let frame = 0; frame < frameCount; frame += 1) {
    const time = frame / sampleRate;
    const beat = time / beatLength;
    const beatIndex = Math.floor(beat);
    const beatPhase = beat - beatIndex;
    const barPhase = (time % (beatLength * 4)) / (beatLength * 4);
    const arpIndex = Math.floor(beat * 2) % MUSIC_NOTES.length;
    const arpHz = rootHz * 2 ** (MUSIC_NOTES[arpIndex] / 12) * 2;
    const arpEnvelope = Math.exp(-((beat * 2) % 1) * 6);
    const bassEnvelope = Math.exp(-beatPhase * 5);
    const pad = Math.sin(2 * Math.PI * rootHz * time) * 0.35 +
      Math.sin(2 * Math.PI * rootHz * 1.5 * time) * 0.22 +
      Math.sin(2 * Math.PI * rootHz * 2 * time) * 0.16;
    const bass = Math.sin(2 * Math.PI * rootHz * time) * bassEnvelope;
    const arp = Math.sin(2 * Math.PI * arpHz * time) * arpEnvelope;
    const kickEnvelope = beatIndex % 4 === 0 ? Math.exp(-beatPhase * 20) : 0;
    const kick = Math.sin(2 * Math.PI * (48 + 58 * kickEnvelope) * time) * kickEnvelope;
    const snareEnvelope = beatIndex % 4 === 2 ? Math.exp(-beatPhase * 30) : 0;
    const noise = Math.sin(frame * 12.9898) * Math.sin(frame * 78.233);
    const snare = noise * snareEnvelope * 0.35;
    const hatEnvelope = Math.exp(-((beat * 2) % 1) * 36) * 0.07;
    const sample = (pad * (0.25 + 0.18 * Math.sin(2 * Math.PI * barPhase)) +
      bass * 0.28 + arp * 0.16 + kick * 0.48 + snare + noise * hatEnvelope) * profile.energy;
    const edgeFade = Math.min(1, time / 0.035, (duration - time) / 0.035);
    left[frame] = sample * edgeFade * 0.78;
    right[frame] = sample * edgeFade * 0.72;
  }
  return buffer;
}

function synthesizeSound(context, name) {
  const profile = SOUND_PROFILES[name];
  if (!profile) return null;
  const sampleRate = 22_050;
  const frameCount = Math.floor(sampleRate * profile.duration);
  const buffer = context.createBuffer(1, frameCount, sampleRate);
  const samples = buffer.getChannelData(0);
  const noiseSeed = name.length * 31 + Math.floor(profile.from);
  for (let frame = 0; frame < frameCount; frame += 1) {
    const progress = frame / frameCount;
    const frequency = profile.from + (profile.to - profile.from) * progress;
    const envelope = (1 - progress) ** (name.startsWith("ui-") ? 1.3 : 2.2);
    const noise = Math.sin((frame + noiseSeed) * 12.9898) * Math.sin((frame + noiseSeed) * 78.233);
    const tone = Math.sin(2 * Math.PI * frequency * frame / sampleRate);
    samples[frame] = (tone * profile.tone + noise * profile.noise) * envelope * 0.8;
  }
  return buffer;
}

export function calculateSpatialVolume(distance, maxDistance, baseVolume = 1) {
  if (!Number.isFinite(distance) || distance <= 0) return clamp(baseVolume, 0, 1);
  const range = Math.max(1, maxDistance);
  const attenuation = Math.max(0.06, 1 - (distance / range) ** 1.35);
  return clamp(baseVolume * attenuation, 0, 1);
}

export class AudioManager {
  constructor(contextFactory = createAudioContext) {
    this.contextFactory = contextFactory;
    this.context = null;
    this.masterNode = null;
    this.musicNode = null;
    this.effectsNode = null;
    this.uiNode = null;
    this.settings = { ...DEFAULT_AUDIO_SETTINGS };
    this.desiredTrack = null;
    this.currentTrack = null;
    this.musicSource = null;
    this.musicGain = null;
    this.transitionId = 0;
    this.musicBuffers = new Map();
    this.soundBuffers = new Map();
    this.voicePools = { effects: [], ui: [] };
    this.voiceIndices = { effects: 0, ui: 0 };
    this.throttles = new Map();
    this.lastError = null;
    this.unlockPromise = null;
  }

  get isUnlocked() {
    return this.context?.state === "running";
  }

  async unlock() {
    if (!this.unlockPromise) this.unlockPromise = this.#unlock();
    const pendingUnlock = this.unlockPromise;
    try {
      return await pendingUnlock;
    } finally {
      if (this.unlockPromise === pendingUnlock) this.unlockPromise = null;
    }
  }

  async #unlock() {
    if (!this.context) {
      let context;
      try {
        context = this.contextFactory();
        if (!context) {
          this.lastError = new Error("Web Audio API is unavailable.");
          return false;
        }
        const masterNode = context.createGain();
        const musicNode = context.createGain();
        const effectsNode = context.createGain();
        const uiNode = context.createGain();
        musicNode.connect(masterNode);
        effectsNode.connect(masterNode);
        uiNode.connect(masterNode);
        masterNode.connect(context.destination);
        this.context = context;
        this.masterNode = masterNode;
        this.musicNode = musicNode;
        this.effectsNode = effectsNode;
        this.uiNode = uiNode;
        this.#applySettings();
      } catch (error) {
        this.lastError = error;
        this.context = null;
        this.masterNode = null;
        this.musicNode = null;
        this.effectsNode = null;
        this.uiNode = null;
        return false;
      }
    }

    if (this.context.state === "suspended") {
      try {
        await this.context.resume();
      } catch (error) {
        this.lastError = error;
        return false;
      }
    }
    if (!this.isUnlocked) {
      this.lastError = new Error("Audio context did not enter the running state.");
      return false;
    }
    this.lastError = null;
    if (this.desiredTrack && !this.musicSource) this.#startMusic(this.desiredTrack, this.transitionId);
    return true;
  }

  setSettings(settings = {}) {
    for (const key of ["masterVolume", "musicVolume", "effectsVolume", "uiVolume"]) {
      if (Number.isFinite(settings[key])) this.settings[key] = clamp(settings[key], 0, 1);
    }
    for (const key of ["muteAll", "muteMusic", "muteEffects"]) {
      if (typeof settings[key] === "boolean") this.settings[key] = settings[key];
    }
    this.#applySettings();
  }

  setMusic(track) {
    if (track !== null && !Object.hasOwn(MUSIC_TRACKS, track)) {
      throw new Error(`Unknown music track: ${track}`);
    }
    if (track === this.desiredTrack && (this.musicSource || !track)) return;
    this.desiredTrack = track;
    this.transitionId += 1;
    const transitionId = this.transitionId;
    if (!this.context || !this.musicSource) {
      if (track && this.isUnlocked) this.#startMusic(track, transitionId);
      return;
    }

    const source = this.musicSource;
    const now = this.context.currentTime;
    const fadeSeconds = 0.32;
    setParam(this.musicGain.gain, 0, this.context, fadeSeconds);
    source.onended = () => {
      if (this.musicSource === source) {
        this.musicSource = null;
        this.musicGain = null;
        this.currentTrack = null;
      }
      if (transitionId === this.transitionId && this.desiredTrack && this.isUnlocked) {
        this.#startMusic(this.desiredTrack, transitionId);
      }
    };
    source.stop(now + fadeSeconds);
  }

  playSfx(name, options = {}) {
    if (!this.isUnlocked) return false;
    const channel = options.channel === "ui" ? "ui" : "effects";
    if (this.settings.muteAll || (channel === "ui" && this.settings.muteEffects) ||
        (channel === "effects" && this.settings.muteEffects)) return false;
    const now = this.context.currentTime;
    if (options.throttleKey) {
      const lastPlayed = this.throttles.get(options.throttleKey) ?? -Infinity;
      if (now - lastPlayed < (options.minimumInterval ?? 0)) return false;
      this.throttles.set(options.throttleKey, now);
    }

    let volume = clamp(options.volume ?? 1, 0, 1);
    if (options.position && options.listener) {
      const distance = Math.hypot(
        options.position.x - options.listener.x,
        options.position.y - options.listener.y,
      );
      volume = calculateSpatialVolume(distance, options.maxDistance ?? 1_800, volume);
    }
    const bus = channel === "ui" ? this.uiNode : this.effectsNode;
    const voicePool = this.voicePools[channel];
    let voice = voicePool[this.voiceIndices[channel]];
    if (!voice) {
      voice = {
        gain: this.context.createGain(),
        panner: this.context.createStereoPanner?.() ?? null,
        source: null,
      };
      if (voice.panner) {
        voice.gain.connect(voice.panner);
        voice.panner.connect(bus);
      } else {
        voice.gain.connect(bus);
      }
      voicePool.push(voice);
    }
    this.voiceIndices[channel] = (this.voiceIndices[channel] + 1) % 8;
    if (voice.source) {
      voice.source.onended = null;
      voice.source.stop();
    }
    const buffer = this.#getSoundBuffer(name);
    if (!buffer) return false;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(voice.gain);
    voice.gain.gain.setValueAtTime(volume, now);
    if (voice.panner) {
      const deltaX = options.position && options.listener
        ? options.position.x - options.listener.x
        : 0;
      voice.panner.pan.setValueAtTime(clamp(deltaX / (options.maxDistance ?? 1_800), -1, 1), now);
    }
    voice.source = source;
    source.onended = () => {
      if (voice.source === source) voice.source = null;
    };
    source.start(now);
    return true;
  }

  playUi(name, options = {}) {
    const profileName = name.startsWith("ui-") ? name : `ui-${name}`;
    return this.playSfx(profileName, { ...options, channel: "ui", volume: options.volume ?? 0.8 });
  }

  #applySettings() {
    if (!this.context) return;
    const master = this.settings.muteAll ? 0 : this.settings.masterVolume;
    setParam(this.masterNode.gain, master, this.context);
    setParam(this.musicNode.gain, this.settings.muteMusic ? 0 : this.settings.musicVolume, this.context);
    setParam(this.effectsNode.gain, this.settings.muteEffects ? 0 : this.settings.effectsVolume, this.context);
    setParam(this.uiNode.gain, this.settings.muteEffects ? 0 : this.settings.uiVolume, this.context);
  }

  #getMusicBuffer(track) {
    if (!this.musicBuffers.has(track)) this.musicBuffers.set(track, synthesizeMusic(this.context, track));
    return this.musicBuffers.get(track);
  }

  #getSoundBuffer(name) {
    if (!this.soundBuffers.has(name)) this.soundBuffers.set(name, synthesizeSound(this.context, name));
    return this.soundBuffers.get(name);
  }

  #startMusic(track, transitionId) {
    if (!this.isUnlocked || transitionId !== this.transitionId || !track) return;
    const source = this.context.createBufferSource();
    source.buffer = this.#getMusicBuffer(track);
    source.loop = MUSIC_TRACKS[track].loop;
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0, this.context.currentTime);
    source.connect(gain);
    gain.connect(this.musicNode);
    this.musicSource = source;
    this.musicGain = gain;
    this.currentTrack = track;
    source.onended = () => {
      if (this.musicSource === source) {
        this.musicSource = null;
        this.musicGain = null;
        this.currentTrack = null;
        if (this.desiredTrack === track) this.desiredTrack = null;
      }
    };
    source.start(this.context.currentTime);
    setParam(gain.gain, 1, this.context, 0.45);
  }
}

export const audioManager = new AudioManager();
