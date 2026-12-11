export type AudioSettings = {
  masterVolume: number;
  musicVolume: number;
  effectsVolume: number;
  uiVolume: number;
  muteAll: boolean;
  muteMusic: boolean;
  muteEffects: boolean;
};

export const DEFAULT_AUDIO_SETTINGS: AudioSettings;

export function calculateSpatialVolume(distance: number, maxDistance: number, baseVolume?: number): number;

export class AudioManager {
  constructor(contextFactory?: () => AudioContext | null);
  readonly isUnlocked: boolean;
  readonly lastError: unknown;
  readonly currentTrack: string | null;
  setSettings(settings?: Partial<AudioSettings>): void;
  setMusic(track: "lobby" | "battle" | "victory" | "defeat" | null): void;
  unlock(): Promise<boolean>;
  playSfx(name: string, options?: {
    channel?: "ui" | "effects";
    volume?: number;
    position?: { x: number; y: number };
    listener?: { x: number; y: number };
    maxDistance?: number;
    throttleKey?: string;
    minimumInterval?: number;
  }): boolean;
  playUi(name: string, options?: { volume?: number; throttleKey?: string; minimumInterval?: number }): boolean;
}

export const audioManager: AudioManager;
