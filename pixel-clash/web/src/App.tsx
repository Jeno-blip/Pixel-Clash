import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { io, type Socket } from "socket.io-client";
import { CHARACTERS, PRESET_COSMETICS } from "../../shared/combat.js";
import { audioManager, DEFAULT_AUDIO_SETTINGS, type AudioSettings } from "./audio/AudioManager.js";
import { AccountDashboard, type AccountPayload } from "./auth/AccountDashboard.js";
import { SERVER_URL } from "./auth/accountApi.js";
import { supabase, type AccountSession } from "./auth/supabase.js";
import {
  ArcadeLobby,
  ArcadeMatch,
  type ArcadeGameType,
  type ArcadeRoom,
  type ImposterGameState,
  type ReactionGameState,
  type TankGameState,
} from "./games/ArcadeScreens.js";

const GameCanvas = lazy(() => import("./game/GameCanvas"));

type View = "hub" | "clash" | "lobby" | "arcadeLobby" | "arcadeMatch" | "characterSelect" | "customize" | "controls" | "settings" | "game";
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
type SavedCharacter = { id: string; name: string; characterId: string; cosmetics: Cosmetics };
type DropDownKey = "X" | "C" | "ARROWDOWN";
type Profile = {
  playerToken: string;
  displayName: string;
  characterId: string;
  cosmetics: Cosmetics;
  savedCharacters: SavedCharacter[];
  dropDownKey: DropDownKey;
  xp: number;
  level: number;
  difficulty: "EASY" | "NORMAL" | "HARD";
  quality: "LOW" | "MEDIUM" | "HIGH";
  audioSettings: AudioSettings;
  cameraZoom: "near" | "normal" | "wide";
  cameraMode: "follow" | "combat" | "wide";
};
type RoomPlayer = {
  seat: number;
  playerId: string;
  name: string;
  team: "red" | "blue";
  isHost: boolean;
  characterId: string;
  cosmetics: Cosmetics;
  ready: boolean;
  connected: boolean;
  rematchRequested: boolean;
};
type Room = {
  roomCode: string;
  roomName: string;
  hostPlayerId: string;
  format: number;
  maxPlayers: number;
  mapId: string;
  durationSeconds: number;
  friendlyFire: boolean;
  allowSpectators: boolean;
  mode: string;
  hasPassword: boolean;
  status: string;
  countdownEndsAt: number;
  players: RoomPlayer[];
};
type MatchState = { status: string; winner: number | null; fighters: any[]; timer: number; revision?: number };

const PROFILE_KEY = "pixel-clash-browser-profile-v1";
const ROOM_KEY = "pixel-clash-active-room-v1";
const ARCADE_ROOM_KEY = "pixel-game-active-arcade-room-v1";
const MAX_SAVED_CHARACTERS = 8;
function getSavedArcadeRoom(): { gameType: ArcadeGameType; roomCode: string } | null {
  try {
    const saved = JSON.parse(localStorage.getItem(ARCADE_ROOM_KEY) ?? "null");
    if ((saved?.gameType === "reaction" || saved?.gameType === "imposter" || saved?.gameType === "tank") &&
        typeof saved.roomCode === "string" && /^(PR|PI|TK)-\d{5}$/.test(saved.roomCode)) return saved;
  } catch {
    localStorage.removeItem(ARCADE_ROOM_KEY);
  }
  return null;
}

function getInvitedArcadeGame(): ArcadeGameType | null {
  const code = new URLSearchParams(window.location.search).get("room")?.toUpperCase();
  return code?.startsWith("PR-") ? "reaction" : code?.startsWith("PI-") ? "imposter" : code?.startsWith("TK-") ? "tank" : null;
}

function initialView(): View {
  if (localStorage.getItem(ROOM_KEY)) return "lobby";
  return getSavedArcadeRoom() || getInvitedArcadeGame() ? "arcadeLobby" : "hub";
}

function getPresetCosmetics(characterId: string): Cosmetics {
  const preset = PRESET_COSMETICS[characterId as keyof typeof PRESET_COSMETICS] ?? PRESET_COSMETICS.blaze;
  return {
    ...preset,
    hairStyle: preset.hairStyle === "short" || preset.hairStyle === "long" ? preset.hairStyle : "spiky",
    outfitStyle: preset.outfitStyle === "jacket" || preset.outfitStyle === "armor" ? preset.outfitStyle : "classic",
    pantsStyle: preset.pantsStyle === "shorts" ? "shorts" : "trousers",
  };
}

const DEFAULT_COSMETICS: Cosmetics = getPresetCosmetics("blaze");

function normalizeCosmetics(value: Partial<Cosmetics> | undefined, characterId: string): Cosmetics {
  const defaults = getPresetCosmetics(characterId);
  const isColor = (color: unknown): color is string => typeof color === "string" && /^#[\da-fA-F]{6}$/.test(color);
  return {
    primary: isColor(value?.primary) ? value.primary : defaults.primary,
    accent: isColor(value?.accent) ? value.accent : defaults.accent,
    skin: isColor(value?.skin) ? value.skin : defaults.skin,
    hair: isColor(value?.hair) ? value.hair : defaults.hair,
    hairStyle: value?.hairStyle === "short" || value?.hairStyle === "long" || value?.hairStyle === "spiky"
      ? value.hairStyle
      : defaults.hairStyle,
    headband: typeof value?.headband === "boolean" ? value.headband : defaults.headband,
    height: value?.height === 0.9 || value?.height === 1 || value?.height === 1.1 ? value.height : defaults.height,
    pants: isColor(value?.pants) ? value.pants : defaults.pants,
    shoes: isColor(value?.shoes) ? value.shoes : defaults.shoes,
    outfitStyle: value?.outfitStyle === "classic" || value?.outfitStyle === "jacket" || value?.outfitStyle === "armor"
      ? value.outfitStyle
      : defaults.outfitStyle,
    pantsStyle: value?.pantsStyle === "trousers" || value?.pantsStyle === "shorts" ? value.pantsStyle : defaults.pantsStyle,
    mask: typeof value?.mask === "boolean" ? value.mask : defaults.mask,
    gloves: typeof value?.gloves === "boolean" ? value.gloves : defaults.gloves,
  };
}

function normalizeSavedCharacters(value: unknown): SavedCharacter[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, MAX_SAVED_CHARACTERS).flatMap((entry): SavedCharacter[] => {
    if (!entry || typeof entry !== "object") return [];
    const saved = entry as Partial<SavedCharacter>;
    if (typeof saved.id !== "string" || typeof saved.name !== "string" ||
        typeof saved.characterId !== "string" || !CHARACTERS.some((character) => character.id === saved.characterId)) return [];
    const name = saved.name.trim().slice(0, 24);
    if (!name) return [];
    return [{ id: saved.id.slice(0, 80), name, characterId: saved.characterId, cosmetics: normalizeCosmetics(saved.cosmetics, saved.characterId) }];
  });
}

function createToken() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `player-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
}

function loadProfile(): Profile {
  const fallback: Profile = {
    playerToken: createToken(),
    displayName: "",
    characterId: "blaze",
    cosmetics: DEFAULT_COSMETICS,
    savedCharacters: [],
    dropDownKey: "X",
    xp: 0,
    level: 1,
    difficulty: "NORMAL",
    quality: "HIGH",
    audioSettings: { ...DEFAULT_AUDIO_SETTINGS },
    cameraZoom: "normal",
    cameraMode: "combat",
  };
  try {
    const stored = localStorage.getItem(PROFILE_KEY);
    if (!stored) return fallback;
    const parsed = JSON.parse(stored);
    const characterId = CHARACTERS.some((character) => character.id === parsed.characterId) ? parsed.characterId : fallback.characterId;
    return {
      ...fallback,
      ...parsed,
      characterId,
      playerToken: typeof parsed.playerToken === "string" ? parsed.playerToken : fallback.playerToken,
      displayName: typeof parsed.displayName === "string" && /^[a-zA-Z0-9 _.-]{3,16}$/.test(parsed.displayName.trim())
        ? parsed.displayName.trim()
        : "",
      cosmetics: normalizeCosmetics(parsed.cosmetics, characterId),
      savedCharacters: normalizeSavedCharacters(parsed.savedCharacters),
      dropDownKey: ["X", "C", "ARROWDOWN"].includes(parsed.dropDownKey) ? parsed.dropDownKey : fallback.dropDownKey,
      audioSettings: Object.fromEntries(
        Object.entries(DEFAULT_AUDIO_SETTINGS).map(([key, fallbackValue]) => {
          const value = parsed.audioSettings?.[key];
          return [key, typeof fallbackValue === "boolean"
            ? typeof value === "boolean" ? value : fallbackValue
            : Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallbackValue];
        }),
      ) as AudioSettings,
      cameraZoom: ["near", "normal", "wide"].includes(parsed.cameraZoom) ? parsed.cameraZoom : fallback.cameraZoom,
      cameraMode: ["follow", "combat", "wide"].includes(parsed.cameraMode) ? parsed.cameraMode : fallback.cameraMode,
    };
  } catch {
    return fallback;
  }
}

const DEFAULT_ROOM_OPTIONS = {
  roomName: "Pixel Clash Arena",
  format: 1,
  mapId: "neon-city",
  durationSeconds: 180,
  friendlyFire: false,
  allowSpectators: true,
  mode: "elimination",
  respawnDelay: 5,
};

const AI_NAMES = ["BOT_ALPHA", "BOT_BLAZE", "BOT_SHADOW", "BOT_VOLT", "BOT_TITAN", "BOT_ECHO", "BOT_NOVA", "BOT_RYUEN", "BOT_VIPER", "BOT_ZERO", "BOT_PIXEL"];

function reactionNeighborsLocal(row: number, column: number, rows: number, columns: number) {
  const neighbors: number[] = [];
  if (row > 0) neighbors.push((row - 1) * columns + column);
  if (row < rows - 1) neighbors.push((row + 1) * columns + column);
  if (column > 0) neighbors.push(row * columns + column - 1);
  if (column < columns - 1) neighbors.push(row * columns + column + 1);
  return neighbors;
}

function applyLocalReactionMove(state: ReactionGameState, playerId: string, row: number, column: number): ReactionGameState {
  if (state.status !== "playing" || state.turnPlayerId !== playerId) return state;
  const index = row * state.columns + column;
  const selected = state.cells[index];
  if (!selected || (selected.ownerId && selected.ownerId !== playerId)) return state;
  const cells = state.cells.map((cell) => ({ ...cell }));
  const initialCells = cells.map((cell) => ({ ...cell }));
  const reactionEvents: Array<any> = [{ type: "place", byPlayerId: playerId, index, row, column }];
  cells[index].ownerId = playerId;
  cells[index].orbs += 1;
  const queue = [index];
  const seenStateQueuePairs = new Set<string>();
  while (queue.length) {
    const current = queue.shift();
    if (current === undefined) break;
    const currentRow = Math.floor(current / state.columns);
    const currentColumn = current % state.columns;
    const capacity = reactionNeighborsLocal(currentRow, currentColumn, state.rows, state.columns).length;
    const cell = cells[current];
    if (cell.orbs < capacity) continue;
    const stateSignature = cells.map((entry) => `${entry.ownerId ?? "-"}:${entry.orbs}`).join("|");
    const cycleKey = `${stateSignature}|${[...queue].sort((a, b) => a - b).join(",")}|${current}`;
    if (seenStateQueuePairs.has(cycleKey)) return state;
    seenStateQueuePairs.add(cycleKey);
    const neighbors = reactionNeighborsLocal(currentRow, currentColumn, state.rows, state.columns);
    const beforeOrbs = cell.orbs;
    cell.orbs -= capacity;
    if (cell.orbs === 0) cell.ownerId = null;
    else cell.ownerId = playerId;
    reactionEvents.push({ type: "explode", byPlayerId: playerId, index: current, row: currentRow, column: currentColumn, beforeOrbs, remainingOrbs: cell.orbs, capacity });
    for (const neighborIndex of neighbors) {
      const neighbor = cells[neighborIndex];
      const previousOwnerId = neighbor.ownerId;
      neighbor.ownerId = playerId;
      neighbor.orbs += 1;
      reactionEvents.push({ type: "capture", byPlayerId: playerId, sourceIndex: current, index: neighborIndex, row: Math.floor(neighborIndex / state.columns), column: neighborIndex % state.columns, previousOwnerId, orbs: neighbor.orbs });
      const neighborRow = Math.floor(neighborIndex / state.columns);
      const neighborColumn = neighborIndex % state.columns;
      const neighborCapacity = reactionNeighborsLocal(neighborRow, neighborColumn, state.rows, state.columns).length;
      if (neighbor.orbs >= neighborCapacity) queue.push(neighborIndex);
    }
    if (cell.orbs >= capacity) queue.push(current);
  }
  const players = state.players.map((player) => ({ ...player }));
  players.find((player) => player.playerId === playerId)!.hasPlaced = true;
  const firstPlacementComplete = players.every((player) => player.eliminated || player.hasPlaced);
  if (firstPlacementComplete) {
    for (const player of players) {
      if (!player.eliminated && !cells.some((cell) => cell.ownerId === player.playerId && cell.orbs > 0)) player.eliminated = true;
    }
  }
  const alive = players.filter((player) => !player.eliminated);
  if (firstPlacementComplete && alive.length <= 1) {
    return { ...state, cells, players, firstPlacementComplete, status: "finished", winnerPlayerId: alive[0]?.playerId ?? null, turnPlayerId: null, revision: state.revision + 1, reactionEvents, initialCells };
  }
  const turnOrder = state.turnOrder ?? [];
  const orderLength = turnOrder.length;
  const currentIndex = turnOrder.indexOf(playerId);
  let nextId: string | null = null;
  if (orderLength) {
    for (let offset = 1; offset <= orderLength; offset += 1) {
      const candidateId = turnOrder[(currentIndex + offset + orderLength) % orderLength];
      const candidate = players.find((player) => player.playerId === candidateId);
      if (candidate && !candidate.eliminated) nextId = candidateId;
      if (nextId) break;
    }
  }
  return {
    ...state,
    cells,
    players,
    firstPlacementComplete,
    turnPlayerId: nextId,
    turnDeadline: Date.now() + (state.turnSeconds ?? 60) * 1000,
    revision: state.revision + 1,
    reactionEvents,
    initialCells,
  };
}

function App() {
  const [profile, setProfile] = useState<Profile>(loadProfile);
  const [accountSession, setAccountSession] = useState<AccountSession | null>(null);
  const [accountReady, setAccountReady] = useState(!supabase);
  const guestProfileRef = useRef<Profile | null>(null);
  const accountUserIdRef = useRef<string | null>(null);
  const skipLocalStorageWriteRef = useRef(false);
  const [nicknameDraft, setNicknameDraft] = useState(profile.displayName);
  const [nicknameError, setNicknameError] = useState("");
  const [page, setPage] = useState<View>(initialView);
  const [gameMode, setGameMode] = useState<GameMode>("solo");
  const [stage, setStage] = useState(0);
  const [socket, setSocket] = useState<Socket | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const [networkEnabled, setNetworkEnabled] = useState(() => Boolean(localStorage.getItem(ROOM_KEY) || getSavedArcadeRoom() || getInvitedArcadeGame()));
  const [connected, setConnected] = useState(false);
  const [room, setRoom] = useState<Room | null>(null);
  const [seat, setSeat] = useState<number | null>(null);
  const seatRef = useRef<number | null>(seat);
  seatRef.current = seat;
  const [roomCodeInput, setRoomCodeInput] = useState(new URLSearchParams(window.location.search).get("room")?.toUpperCase() ?? "");
  const [roomPassword, setRoomPassword] = useState("");
  const [joinPassword, setJoinPassword] = useState("");
  const [roomOptions, setRoomOptions] = useState(DEFAULT_ROOM_OPTIONS);
  const [hostRoomName, setHostRoomName] = useState("");
  const [matchState, setMatchState] = useState<MatchState | null>(null);
  const [notice, setNotice] = useState("");
  const [connectionError, setConnectionError] = useState("");
  const [gameKey, setGameKey] = useState(0);
  const [gameResult, setGameResult] = useState<number | null | undefined>(undefined);
  const [returnAfterCustomize, setReturnAfterCustomize] = useState<View>("clash");
  const [selectedCharacterId, setSelectedCharacterId] = useState(profile.characterId);
  const [creatorName, setCreatorName] = useState("My Fighter");
  const [selectedSavedId, setSelectedSavedId] = useState("");
  const [creatorMessage, setCreatorMessage] = useState("");
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [gameDetails, setGameDetails] = useState<"reaction" | "imposter" | "tank" | null>(null);
  const [selectedArcadeGame, setSelectedArcadeGame] = useState<ArcadeGameType>(() => getSavedArcadeRoom()?.gameType ?? getInvitedArcadeGame() ?? "reaction");
  const [arcadeRoom, setArcadeRoom] = useState<ArcadeRoom | null>(null);
  const [arcadePlayerId, setArcadePlayerId] = useState<string | null>(null);
  const [arcadeState, setArcadeState] = useState<ReactionGameState | ImposterGameState | TankGameState | null>(null);
  const [soloArcade, setSoloArcade] = useState(false);
  const [arcadeInitialMode, setArcadeInitialMode] = useState<"solo" | "online">("solo");
  const [arcadeError, setArcadeError] = useState("");
  const [arcadeNotice, setArcadeNotice] = useState("");

  useEffect(() => {
    if (!supabase) {
      setAccountReady(true);
      return;
    }
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setAccountSession(session);
      setAccountReady(true);
    });
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setConnectionError(`Could not restore your account session: ${error.message}`);
      setAccountSession(data.session);
      setAccountReady(true);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    audioManager.setSettings(profile.audioSettings);
  }, [profile.audioSettings]);

  useEffect(() => {
    const userId = accountSession?.user.id ?? null;
    if (userId) {
      if (!accountUserIdRef.current) guestProfileRef.current = profile;
      accountUserIdRef.current = userId;
      return;
    }
    if (!accountUserIdRef.current) return;
    accountUserIdRef.current = null;
    const guestProfile = guestProfileRef.current;
    guestProfileRef.current = null;
    if (guestProfile) {
      skipLocalStorageWriteRef.current = true;
      setProfile({ ...guestProfile, playerToken: profile.playerToken });
    }
  }, [accountSession?.user.id, profile.playerToken]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      const isControl = target instanceof Element && Boolean(target.closest("button, select, input"));
      void audioManager.unlock().then((unlocked) => {
        setAudioEnabled(unlocked);
        if (unlocked && isControl) audioManager.playUi("click", { volume: 0.3 });
      });
    };
    const handleKeyDown = () => {
      void audioManager.unlock().then(setAudioEnabled);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useEffect(() => {
    if (page === "lobby") {
      audioManager.setMusic("lobby");
    } else if (page === "arcadeLobby") {
      audioManager.setMusic("lobby");
    } else if (page === "game") {
      if (gameResult === undefined) audioManager.setMusic("battle");
      else if (gameResult === null) audioManager.setMusic(null);
      else audioManager.setMusic(gameResult === (gameMode === "online" ? seat : 0) ? "victory" : "defeat");
    } else if (page === "arcadeMatch") {
      audioManager.setMusic(arcadeState?.status === "finished" ? "victory" : "battle");
    } else {
      audioManager.setMusic(null);
    }
  }, [page, gameMode, gameResult, seat, arcadeState?.status]);

  useEffect(() => {
    if (skipLocalStorageWriteRef.current) {
      skipLocalStorageWriteRef.current = false;
      return;
    }
    if (!accountSession && !accountUserIdRef.current) {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    }
  }, [profile, accountSession]);

  useEffect(() => {
    if (!soloArcade || arcadeState?.gameType !== "reaction") return;
    const timer = window.setInterval(() => {
      setArcadeState((current) => {
        if (current?.gameType !== "reaction" || current.status !== "playing" || current.turnDeadline > Date.now()) return current;
        const turnOrder = current.turnOrder ?? [];
        const index = turnOrder.indexOf(current.turnPlayerId ?? "");
        for (let offset = 1; offset <= turnOrder.length; offset += 1) {
          const nextId = turnOrder[(index + offset + turnOrder.length) % turnOrder.length];
          const next = current.players.find((player) => player.playerId === nextId);
          if (next && !next.eliminated) {
            return { ...current, turnPlayerId: nextId, turnDeadline: Date.now() + (current.turnSeconds ?? 60) * 1000, revision: current.revision + 1 };
          }
        }
        return current;
      });
    }, 250);
    return () => window.clearInterval(timer);
  }, [soloArcade, arcadeState?.gameType]);

  useEffect(() => {
    if (!soloArcade || arcadeState?.gameType !== "imposter") return;
    const timer = window.setInterval(() => {
      setArcadeState((current) => {
        if (current?.gameType !== "imposter" || current.status === "finished") return current;
        const now = Date.now();
        if (current.phase === "reveal" && now >= current.phaseDeadline) {
          const active = current.players.filter((player) => !player.eliminated);
          return { ...current, phase: "clues", clueTurnPlayerId: active[0]?.playerId ?? null, phaseDeadline: now + 30000, revision: current.revision + 1 };
        }
        if (current.phase === "clues") {
          const cluePlayer = current.players.find((player) => player.playerId === current.clueTurnPlayerId);
          if (!cluePlayer) {
            return {
              ...current,
              phase: "discussion",
              phaseDeadline: 0,
              discussionSkipVotes: 0,
              discussionSkipRequired: current.players.filter((player) => !player.eliminated).length,
              selfSkippedDiscussion: false,
              revision: current.revision + 1,
            };
          }
          if (cluePlayer.isAI) {
            const word = current.roles?.find((role) => role.playerId === cluePlayer.playerId)?.word ?? current.secretWord ?? "mystery";
            const templates = word === "APPLE"
              ? ["It grows on trees.", "It can be crisp and sweet.", "It is a type of fruit."]
              : word === "PEAR"
                ? ["It is shaped a little differently.", "It grows on a tree.", "It can be eaten fresh."]
                : ["It can be found nearby.", "It has a familiar shape.", "You might recognize it quickly."];
            const text = templates[Math.floor(Math.random() * templates.length)];
            const players = current.players.map((player) => player.playerId === cluePlayer.playerId ? { ...player, hasClue: true } : player);
            const currentIndex = current.players.findIndex((player) => player.playerId === cluePlayer.playerId);
            const next = players.slice(currentIndex + 1).find((player) => !player.eliminated);
            return {
              ...current,
              players,
              clues: [...current.clues, { playerId: cluePlayer.playerId, name: cluePlayer.name, text, round: current.round }],
              clueTurnPlayerId: next?.playerId ?? null,
              phase: next ? "clues" : "discussion",
              phaseDeadline: next ? now + 30000 : 0,
              discussionSkipVotes: next ? current.discussionSkipVotes : 0,
              discussionSkipRequired: current.players.filter((player) => !player.eliminated).length,
              selfSkippedDiscussion: next ? current.selfSkippedDiscussion : false,
              revision: current.revision + 1,
            };
          }
        }
        const currentRoundChat = current.chat.filter((entry) => entry.round === current.round);
        if (current.phase === "discussion" && currentRoundChat.length < 6) {
          const ai = current.players.find((player) => player.isAI && !player.eliminated);
          if (ai) {
            const messages = ["The clues did not mention a clear detail.", "I need to think about who sounds uncertain.", "That description could apply to several choices."];
            return {
              ...current,
              chat: [...current.chat, { messageId: `ai-chat-${now}`, playerId: ai.playerId, name: ai.name, text: messages[currentRoundChat.length % messages.length], createdAt: now, round: current.round }],
              revision: current.revision + 1,
            };
          }
        }
        if (current.phase === "voting" && now >= current.phaseDeadline) {
          const active = current.players.filter((player) => !player.eliminated);
          const imposters = current.roles?.filter((role) => role.isImposter).map((role) => role.playerId) ?? [];
          const targetCounts = new Map<string, number>();
          for (const vote of current.voteDetails ?? []) {
            targetCounts.set(vote.targetPlayerId, (targetCounts.get(vote.targetPlayerId) ?? 0) + 1);
          }
          let targetId: string | null = null;
          let highest = 0;
          for (const [candidate, count] of targetCounts) {
            if (count > highest) {
              highest = count;
              targetId = candidate;
            }
          }
          const target = active.find((player) => player.playerId === targetId);
          const players = target ? current.players.map((player) => player.playerId === target.playerId ? { ...player, eliminated: true } : player) : current.players;
          const targetWasImposter = Boolean(target && imposters.includes(target.playerId));
          const remainingImposters = players.filter((player) => !player.eliminated && imposters.includes(player.playerId)).length;
          const remainingNormals = players.filter((player) => !player.eliminated && !imposters.includes(player.playerId)).length;
          const winner = remainingImposters === 0 ? "normal"
            : remainingImposters >= remainingNormals || current.round >= current.maxRounds ? "imposter"
              : null;
          return {
            ...current,
            players,
            phase: winner ? "finished" : "results",
            status: winner ? "finished" : current.status,
            winner,
            lastVotedOut: target?.playerId ?? null,
            lastVotedWasImposter: target ? targetWasImposter : null,
            voteCounts: Object.fromEntries(targetCounts),
            voteDetails: current.voteDetails ?? [],
            voteSkipped: false,
            phaseDeadline: winner ? 0 : now + 5000,
            revision: current.revision + 1,
          };
        }
        if (current.phase === "results" && now >= current.phaseDeadline) {
          const active = current.players.filter((player) => !player.eliminated);
          if (active.length < 3 || current.round >= current.maxRounds) {
            return {
              ...current,
              phase: "finished",
              status: "finished",
              winner: "imposter",
              phaseDeadline: 0,
              revision: current.revision + 1,
            };
          }
          return {
            ...current,
            players: current.players.map((player) => ({ ...player, hasClue: false })),
            phase: "clues",
            round: current.round + 1,
            clueTurnPlayerId: active[0]?.playerId ?? null,
            phaseDeadline: now + 30000,
            voted: false,
            humanVoteTarget: undefined,
            voteCounts: undefined,
            voteDetails: undefined,
            voteSkipped: false,
            discussionSkipVotes: 0,
            discussionSkipRequired: active.length,
            selfSkippedDiscussion: false,
            votingSkipVotes: 0,
            votingSkipRequired: active.length,
            selfSkippedVoting: false,
            lastVotedOut: null,
            lastVotedWasImposter: null,
            revision: current.revision + 1,
          };
        }
        return current;
      });
    }, 500);
    return () => window.clearInterval(timer);
  }, [soloArcade, arcadeState?.gameType]);

  useEffect(() => {
    if (!networkEnabled || !accountReady) return;
    if (!SERVER_URL || !/^https?:\/\//i.test(SERVER_URL)) {
      setConnected(false);
      setConnectionError("Multiplayer server URL is missing or invalid. Set VITE_SERVER_URL (or legacy VITE_SOCKET_URL) to your realtime service URL and redeploy the Vercel site.");
      return;
    }
    const newSocket = io(SERVER_URL, {
      auth: { playerToken: profile.playerToken, accessToken: accountSession?.access_token },
      reconnection: true,
      reconnectionAttempts: 20,
      reconnectionDelay: 500,
      reconnectionDelayMax: 5000,
      timeout: 8_000,
      transports: ["websocket", "polling"],
      tryAllTransports: true,
    });
    socketRef.current = newSocket;
    setSocket(newSocket);
    let sawRoomAfterConnect = false;
    let sawArcadeRoomAfterConnect = false;
    let previousRoom: Room | null = null;
    let resumeTimer: number | undefined;
    let arcadeResumeTimer: number | undefined;
    let hasConnected = false;
    let reconnectionAttempts = 0;
    const onReconnectAttempt = () => {
      reconnectionAttempts += 1;
    };
    newSocket.io.on("reconnect_attempt", onReconnectAttempt);
    newSocket.on("connect", () => {
      if (hasConnected && reconnectionAttempts > 0) {
        newSocket.emit("performance:reconnect-attempts", { count: reconnectionAttempts });
      }
      hasConnected = true;
      reconnectionAttempts = 0;
      setConnected(true);
      setConnectionError("");
      if (localStorage.getItem(ROOM_KEY)) {
        sawRoomAfterConnect = false;
        window.clearTimeout(resumeTimer);
        resumeTimer = window.setTimeout(() => {
          if (!sawRoomAfterConnect && newSocket.connected) {
            localStorage.removeItem(ROOM_KEY);
            setRoom(null);
            setSeat(null);
            setMatchState(null);
            setConnectionError("Your previous room is no longer available. Create or join another room.");
            setPage("lobby");
          }
        }, 1_800);
      }
      if (getSavedArcadeRoom()) {
        sawArcadeRoomAfterConnect = false;
        window.clearTimeout(arcadeResumeTimer);
        arcadeResumeTimer = window.setTimeout(() => {
          if (!sawArcadeRoomAfterConnect && newSocket.connected) {
            localStorage.removeItem(ARCADE_ROOM_KEY);
            setArcadeRoom(null);
            setArcadeState(null);
            setArcadePlayerId(null);
            setArcadeError("Your previous game room is no longer available. Create or join another room.");
            setPage("hub");
          }
        }, 1_800);
      }
    });
    newSocket.on("connect_error", (error: Error) => {
      setConnected(false);
      const description = "description" in error && error.description ? ` (${String(error.description)})` : "";
      console.error("Pixel Clash multiplayer connection failed", { url: SERVER_URL, error });
      setConnectionError(`Multiplayer connection failed: ${error.message}${description}. Check the realtime service is live, Vercel VITE_SERVER_URL, and backend ALLOWED_ORIGINS.`);
    });
    newSocket.on("disconnect", () => setConnected(false));
    newSocket.on("room:update", (nextRoom: Room) => {
      if (previousRoom?.roomCode === nextRoom.roomCode) {
        if (nextRoom.players.length > previousRoom.players.length) audioManager.playUi("join");
        else if (nextRoom.players.length < previousRoom.players.length) audioManager.playUi("leave");
        const priorReady = previousRoom.players.find((player) => player.seat === seatRef.current)?.ready;
        const nextReady = nextRoom.players.find((player) => player.seat === seatRef.current)?.ready;
        if (priorReady !== nextReady && nextReady !== undefined) audioManager.playUi(nextReady ? "ready" : "click");
        if (nextRoom.status === "countdown" && previousRoom.status !== "countdown") audioManager.playUi("countdown");
      }
      previousRoom = nextRoom;
      sawRoomAfterConnect = true;
      window.clearTimeout(resumeTimer);
      setRoom(nextRoom);
      setNotice("");
      localStorage.setItem(ROOM_KEY, nextRoom.roomCode);
      if (nextRoom.status === "countdown" || nextRoom.status === "fight") {
        setGameResult(undefined);
        setMatchState(null);
      }
      if (["fight", "paused", "finished"].includes(nextRoom.status)) {
        setGameMode("online");
        setPage("game");
      } else {
        setPage("lobby");
      }
    });
    newSocket.on("arcade:room", (nextRoom: ArcadeRoom) => {
      sawArcadeRoomAfterConnect = true;
      window.clearTimeout(arcadeResumeTimer);
      setArcadeRoom(nextRoom);
      setSelectedArcadeGame(nextRoom.gameType);
      localStorage.setItem(ARCADE_ROOM_KEY, JSON.stringify({ gameType: nextRoom.gameType, roomCode: nextRoom.roomCode }));
      if (nextRoom.status === "lobby") setPage("arcadeLobby");
      else setPage("arcadeMatch");
    });
    newSocket.on("arcade:state", (state: ReactionGameState | ImposterGameState | TankGameState) => {
      setArcadeState(state);
      setPage("arcadeMatch");
    });
    newSocket.on("arcade:resumed", (data: { roomCode: string; gameType: ArcadeGameType; playerId: string }) => {
      sawArcadeRoomAfterConnect = true;
      window.clearTimeout(arcadeResumeTimer);
      setArcadePlayerId(data.playerId);
      setSelectedArcadeGame(data.gameType);
      localStorage.setItem(ARCADE_ROOM_KEY, JSON.stringify({ gameType: data.gameType, roomCode: data.roomCode }));
      setArcadeNotice("Reconnected to your game room.");
    });
    newSocket.on("arcade:ended", (data: { message: string }) => {
      localStorage.removeItem(ARCADE_ROOM_KEY);
      setArcadeRoom(null);
      setArcadeState(null);
      setArcadePlayerId(null);
      setArcadeNotice(data.message);
      setPage("hub");
    });
    newSocket.on("room:resumed", (data: { roomCode: string; seat: number }) => {
      sawRoomAfterConnect = true;
      window.clearTimeout(resumeTimer);
      setSeat(data.seat);
      localStorage.setItem(ROOM_KEY, data.roomCode);
      setNotice("Reconnected to your room.");
    });
    newSocket.on("match:state", (state: MatchState) => setMatchState(state));
    newSocket.on("room:notice", (data: { message: string }) => setNotice(data.message));
    newSocket.on("room:ended", (data: { message: string }) => {
      audioManager.playUi("leave");
      setNotice(data.message);
      setRoom(null);
      setSeat(null);
      setMatchState(null);
      setPage("lobby");
      localStorage.removeItem(ROOM_KEY);
    });
    return () => {
      window.clearTimeout(resumeTimer);
      window.clearTimeout(arcadeResumeTimer);
      newSocket.io.off("reconnect_attempt", onReconnectAttempt);
      newSocket.removeAllListeners();
      newSocket.disconnect();
      if (socketRef.current === newSocket) socketRef.current = null;
      setSocket(null);
      setConnected(false);
    };
  }, [networkEnabled, accountReady, profile.playerToken, accountSession?.access_token]);

  const patchProfile = useCallback((patch: Partial<Profile>) => {
    setProfile((current) => ({ ...current, ...patch }));
  }, []);

  const applyAccountData = useCallback((account: AccountPayload) => {
    const cloudCharacterId = CHARACTERS.some((character) => character.id === account.profile.character_id)
      ? account.profile.character_id
      : "blaze";
    const hasCloudCosmetics = Object.keys(account.profile.cosmetics).length > 0;
    const hasCloudProfile = cloudCharacterId !== "blaze" || hasCloudCosmetics;
    const accountSettings = account.settings;
    const savedAudio = accountSettings.audioSettings && typeof accountSettings.audioSettings === "object"
      ? accountSettings.audioSettings as Record<string, unknown>
      : {};
    const audioSettings = Object.fromEntries(
      Object.entries(DEFAULT_AUDIO_SETTINGS).map(([key, fallback]) => {
        const value = savedAudio[key];
        return [key, typeof fallback === "boolean"
          ? typeof value === "boolean" ? value : fallback
          : Number.isFinite(value) ? Math.max(0, Math.min(1, Number(value))) : fallback];
      }),
    ) as AudioSettings;
    setProfile((current) => ({
      ...current,
      displayName: /^[a-zA-Z0-9 _.-]{3,16}$/.test(account.profile.display_name)
        ? account.profile.display_name
        : current.displayName,
      characterId: hasCloudProfile ? cloudCharacterId : current.characterId,
      cosmetics: hasCloudProfile
        ? normalizeCosmetics(account.profile.cosmetics as Partial<Cosmetics>, cloudCharacterId)
        : current.cosmetics,
      savedCharacters: Array.isArray(accountSettings.savedCharacters)
        ? normalizeSavedCharacters(accountSettings.savedCharacters)
        : current.savedCharacters,
      dropDownKey: ["X", "C", "ARROWDOWN"].includes(String(accountSettings.dropDownKey))
        ? accountSettings.dropDownKey as DropDownKey
        : current.dropDownKey,
      difficulty: ["EASY", "NORMAL", "HARD"].includes(String(accountSettings.difficulty))
        ? accountSettings.difficulty as Profile["difficulty"]
        : current.difficulty,
      quality: ["LOW", "MEDIUM", "HIGH"].includes(String(accountSettings.quality))
        ? accountSettings.quality as Profile["quality"]
        : current.quality,
      audioSettings: Object.keys(savedAudio).length ? audioSettings : current.audioSettings,
      cameraZoom: ["near", "normal", "wide"].includes(String(accountSettings.cameraZoom))
        ? accountSettings.cameraZoom as Profile["cameraZoom"]
        : current.cameraZoom,
      cameraMode: ["follow", "combat", "wide"].includes(String(accountSettings.cameraMode))
        ? accountSettings.cameraMode as Profile["cameraMode"]
        : current.cameraMode,
      xp: account.progress.xp,
      level: account.progress.level,
    }));
  }, []);

  const patchCosmetics = useCallback((patch: Partial<Cosmetics>) => {
    setProfile((current) => ({
      ...current,
      cosmetics: { ...current.cosmetics, ...patch },
    }));
  }, []);

  const patchAudioSettings = (patch: Partial<AudioSettings>) => {
    setProfile((current) => ({
      ...current,
      audioSettings: { ...current.audioSettings, ...patch },
    }));
  };

  const saveNickname = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = nicknameDraft.trim();
    if (name.length < 3 || name.length > 16 || !/^[a-zA-Z0-9 _.-]+$/.test(name)) {
      setNicknameError("Use 3-16 letters, numbers, spaces, dots, underscores, or hyphens.");
      return;
    }
    patchProfile({ displayName: name });
    setNicknameError("");
  };

  const enterMultiplayer = () => {
    setNotice("");
    setConnectionError("");
    setPage("lobby");
    setNetworkEnabled(true);
  };

  const sendRoomAction = (event: string, payload: object) => {
    const currentSocket = socketRef.current;
    if (!currentSocket?.connected) {
      setConnectionError("Waiting for the multiplayer server connection.");
      audioManager.playUi("error");
      return;
    }
    currentSocket.emit(event, payload, (result: { ok: boolean; error?: string; roomCode?: string; seat?: number }) => {
      if (!result?.ok) {
        setConnectionError(result?.error ?? "The multiplayer request failed.");
        audioManager.playUi("error");
        return;
      }
      setConnectionError("");
      if (event === "room:create" || event === "room:rematch") audioManager.playUi("confirm");
      else if (event === "room:join" || event === "room:quick-match") audioManager.playUi("join");
      if (result.roomCode) {
        localStorage.setItem(ROOM_KEY, result.roomCode);
        setSeat(result.seat ?? null);
      }
    });
  };

  const createRoom = () => sendRoomAction("room:create", {
    token: profile.playerToken,
    name: profile.displayName,
    characterId: profile.characterId,
    cosmetics: profile.cosmetics,
    settings: { ...roomOptions, roomName: roomOptions.roomName || `${profile.displayName}'s Arena`, password: roomPassword },
  });

  const joinRoom = () => sendRoomAction("room:join", {
    token: profile.playerToken, name: profile.displayName, characterId: profile.characterId,
    cosmetics: profile.cosmetics, roomCode: roomCodeInput, password: joinPassword,
  });

  const quickMatch = () => sendRoomAction("room:quick-match", {
    token: profile.playerToken, name: profile.displayName,
    characterId: profile.characterId, cosmetics: profile.cosmetics,
  });

  const startArcadeSolo = (settings: Record<string, string | number | boolean>) => {
    const difficulty = (["EASY", "NORMAL", "HARD"].includes(String(settings.difficulty)) ? settings.difficulty : "NORMAL") as "EASY" | "NORMAL" | "HARD";
    const aiCount = Math.max(1, Math.min(11, Number(settings.aiCount) || 1));
    const humanId = "solo-human";
    const syntheticRoom: ArcadeRoom = {
      roomCode: "SOLO",
      roomName: selectedArcadeGame === "reaction" ? "Pixel Reaction Solo" : selectedArcadeGame === "tank" ? "Pixel Tank Solo" : "Pixel Imposter Solo",
      gameType: selectedArcadeGame,
      hostPlayerId: humanId,
      maxPlayers: aiCount + 1,
      settings,
      hasPassword: false,
      status: "playing",
      players: [
        { seat: 0, playerId: humanId, name: profile.displayName || "PLAYER", isHost: true, ready: true, connected: true, eliminated: false, isAI: false },
        ...Array.from({ length: aiCount }, (_, index) => ({
          seat: index + 1,
          playerId: `solo-ai-${index}`,
          name: AI_NAMES[index],
          isHost: false,
          ready: true,
          connected: true,
          eliminated: false,
          isAI: true,
        })),
      ],
    };

    if (selectedArcadeGame === "reaction") {
      const playerCount = aiCount + 1;
      const dimensions = playerCount <= 2 ? [6, 8] : playerCount <= 4 ? [8, 10] : playerCount <= 6 ? [10, 12] : playerCount <= 8 ? [12, 14] : playerCount <= 10 ? [14, 16] : [16, 18];
      const rows = settings.boardSize === "small" ? 6 : settings.boardSize === "medium" ? 10 : settings.boardSize === "large" ? 16 : dimensions[0];
      const columns = settings.boardSize === "small" ? 8 : settings.boardSize === "medium" ? 12 : settings.boardSize === "large" ? 18 : dimensions[1];
      const colors = ["#f45b69", "#42c8e8", "#ffd166", "#9b7dea", "#55d69e", "#ff914d", "#f06bc2", "#8bd450", "#6d8cff", "#d6a86a", "#e7edf5", "#d977ef"];
      const participants = syntheticRoom.players.map((entry, index) => ({
        playerId: entry.playerId,
        name: entry.name,
        connected: true,
        color: colors[index],
        symbol: ["▲", "●", "■", "◆", "✚", "★", "✿", "⬟", "⬢", "☾", "✦", "⬡"][index],
        eliminated: false,
        hasPlaced: false,
        isAI: entry.isAI,
      }));
      const turnOrder = [humanId, ...participants.filter((player) => player.isAI).map((player) => player.playerId)];
      setArcadeRoom(syntheticRoom);
      setArcadePlayerId(humanId);
      setArcadeState({
        status: "playing",
        gameType: "reaction",
        rows,
        columns,
        cells: Array.from({ length: rows * columns }, () => ({ ownerId: null, orbs: 0 })),
        players: participants,
        turnPlayerId: turnOrder[0],
        turnDeadline: Date.now() + Number(settings.turnSeconds || 60) * 1000,
        turnSeconds: Number(settings.turnSeconds || 60),
        turnOrder,
        firstPlacementComplete: false,
        winnerPlayerId: null,
        selfPlayerId: humanId,
        revision: 1,
        solo: true,
        difficulty,
      });
    } else if (selectedArcadeGame === "tank") {
      const total = aiCount + 1;
      const mapId = String(settings.mapId || "desert");
      const obstaclesByMap: Record<string, Array<{ x: number; y: number; width: number; height: number }>> = {
        desert: [{ x: 260, y: 230, width: 90, height: 42 }, { x: 850, y: 420, width: 110, height: 46 }, { x: 520, y: 310, width: 70, height: 120 }],
        neon: [{ x: 220, y: 170, width: 180, height: 55 }, { x: 800, y: 170, width: 180, height: 55 }, { x: 530, y: 290, width: 140, height: 120 }],
        forest: [{ x: 190, y: 120, width: 70, height: 150 }, { x: 940, y: 430, width: 70, height: 150 }, { x: 560, y: 320, width: 100, height: 70 }],
        snow: [{ x: 300, y: 270, width: 90, height: 160 }, { x: 810, y: 270, width: 90, height: 160 }, { x: 540, y: 130, width: 120, height: 70 }],
        volcanic: [{ x: 180, y: 300, width: 150, height: 55 }, { x: 870, y: 300, width: 150, height: 55 }, { x: 525, y: 170, width: 150, height: 55 }],
      };
      const tanks = syntheticRoom.players.map((entry, index) => ({
        playerId: entry.playerId,
        name: entry.name,
        team: "none",
        x: 70 + (index % 4) * 300,
        y: 90 + Math.floor(index / 4) * 180,
        angle: 0,
        turretAngle: 0,
        hp: 100,
        alive: true,
        kills: 0,
        deaths: 0,
        damageDealt: 0,
        weapon: "cannon",
      }));
      setArcadeRoom(syntheticRoom);
      setArcadePlayerId(humanId);
      setArcadeState({
        status: "playing",
        gameType: "tank",
        mode: settings.mode === "practice" ? "practice" : "free",
        mapId,
        friendlyFire: false,
        respawn: false,
        matchSeconds: Number(settings.matchSeconds || 180),
        endAt: Date.now() + Number(settings.matchSeconds || 180) * 1000,
        obstacles: obstaclesByMap[mapId],
        tanks,
        projectiles: [],
        effects: [],
        killFeed: [],
        teamScore: { red: 0, blue: 0 },
        winnerTeam: null,
        winnerPlayerId: null,
        winnerName: null,
        revision: 1,
        selfPlayerId: humanId,
        solo: true,
        difficulty,
      });
    } else {
      const total = aiCount + 1;
      const imposters = settings.imposters === 2 ? 2 : 1;
      const players = syntheticRoom.players.map((entry, index) => ({
        playerId: entry.playerId,
        name: entry.name,
        connected: true,
        eliminated: false,
        hasClue: false,
        isAI: entry.isAI,
        isImposter: index < imposters,
        secretWord: index < imposters ? null : "APPLE",
      }));
      const normalWord = "APPLE";
      const activePlayers = players.filter((player) => !player.eliminated).length;
      setArcadeRoom(syntheticRoom);
      setArcadePlayerId(humanId);
      setArcadeState({
        status: "playing",
        gameType: "imposter",
        phase: "reveal",
        round: 1,
        maxRounds: 5,
        category: "Food",
        players,
        clues: [],
        chat: [],
        discussionSkipVotes: 0,
        discussionSkipRequired: activePlayers,
        selfSkippedDiscussion: false,
        votingSkipVotes: 0,
        votingSkipRequired: activePlayers,
        selfSkippedVoting: false,
        voteSkipped: false,
        voteDetails: [],
        clueTurnPlayerId: null,
        phaseDeadline: Date.now() + 5000,
        lastVotedOut: null,
        lastVotedWasImposter: null,
        winner: null,
        revision: 1,
        secretWord: players[0].secretWord,
        selfPlayerId: humanId,
        selfIsImposter: players[0].isImposter,
        voted: false,
        solo: true,
        difficulty,
        roles: players.map((player) => ({
          playerId: player.playerId,
          isImposter: player.isImposter,
          word: player.isImposter ? "CATEGORY ONLY" : normalWord,
        })),
      });
    }
    setSoloArcade(true);
    setPage("arcadeMatch");
  };

  const enterArcade = (gameType: ArcadeGameType, mode: "solo" | "online" = "solo") => {
    setSelectedArcadeGame(gameType);
    setArcadeInitialMode(mode);
    setArcadeError("");
    setArcadeNotice("");
    setPage("arcadeLobby");
    setNetworkEnabled(true);
  };

  const joinSharedRoom = useCallback((gameMode: string, roomCode: string) => {
    setRoomCodeInput(roomCode);
    if (gameMode === "pixel_clash") {
      enterMultiplayer();
      return;
    }
    const gameType = gameMode === "pixel_reaction" ? "reaction"
      : gameMode === "pixel_tank_battle" ? "tank"
        : gameMode === "pixel_imposter" ? "imposter"
          : null;
    if (!gameType) return;
    setSelectedArcadeGame(gameType);
    setArcadeInitialMode("online");
    setArcadeError("");
    setArcadeNotice("");
    setSoloArcade(false);
    setPage("arcadeLobby");
    setNetworkEnabled(true);
  }, []);

  const sendArcadeAction = (event: string, payload: object = {}) => {
    const currentSocket = socketRef.current;
    if (!currentSocket?.connected) {
      setArcadeError("Waiting for the multiplayer server connection.");
      return;
    }
    currentSocket.emit(event, payload, (result: { ok: boolean; error?: string; roomCode?: string; playerId?: string; gameType?: ArcadeGameType }) => {
      if (!result?.ok) {
        setArcadeError(result?.error ?? "The multiplayer request failed.");
        audioManager.playUi("error");
        return;
      }
      setArcadeError("");
      if (event === "arcade:create" || event === "arcade:start") audioManager.playUi("confirm");
      if (result.roomCode && result.gameType) {
        setSelectedArcadeGame(result.gameType);
        setArcadePlayerId(result.playerId ?? null);
        localStorage.setItem(ARCADE_ROOM_KEY, JSON.stringify({ gameType: result.gameType, roomCode: result.roomCode }));
      }
    });
  };

  const createArcadeRoom = (options: { roomName: string; password: string; settings: Record<string, string | number | boolean> }) => {
    sendArcadeAction("arcade:create", {
      gameType: selectedArcadeGame,
      token: profile.playerToken,
      name: profile.displayName,
      ...options,
    });
  };

  const joinArcadeRoom = (roomCode: string, password: string) => {
    sendArcadeAction("arcade:join", {
      gameType: selectedArcadeGame,
      token: profile.playerToken,
      name: profile.displayName,
      roomCode,
      password,
    });
  };

  const closeArcadeRoom = () => {
    if (arcadeRoom?.status === "playing" && !window.confirm("Leave the current match and return to PIXEL GAME?")) return;
    const finish = () => {
      socketRef.current?.disconnect();
      setNetworkEnabled(false);
      setSocket(null);
      setArcadeRoom(null);
      setArcadeState(null);
      setArcadePlayerId(null);
      setSoloArcade(false);
      localStorage.removeItem(ARCADE_ROOM_KEY);
      setPage("hub");
    };
    if (socketRef.current?.connected && arcadeRoom) socketRef.current.emit("arcade:leave", finish);
    else finish();
  };

  const changeRoomSettings = (settings: object) => sendRoomAction("room:settings", settings);

  const changeOnlineCharacter = (characterId: string) => {
    const character = CHARACTERS.find((fighter) => fighter.id === characterId);
    if (!character) return;
    const cosmetics = getPresetCosmetics(character.id);
    patchProfile({ characterId, cosmetics });
    sendRoomAction("room:character", {
      characterId,
      cosmetics,
    });
  };

  const goCustomize = (returnPage: View) => {
    setReturnAfterCustomize(returnPage);
    setCreatorMessage("");
    setPage("customize");
  };

  const selectCharacter = (characterId: string) => {
    setSelectedCharacterId(characterId);
  };

  const confirmCharacterSelection = () => {
    const character = CHARACTERS.find((fighter) => fighter.id === selectedCharacterId);
    if (!character) return;
    patchProfile({ characterId: character.id, cosmetics: getPresetCosmetics(character.id) });
    setPage("clash");
  };

  const saveCustomCharacter = () => {
    const name = creatorName.trim().slice(0, 24);
    if (!name) {
      setCreatorMessage("Enter a name before saving this fighter.");
      return;
    }
    if (!selectedSavedId && profile.savedCharacters.length >= MAX_SAVED_CHARACTERS) {
      setCreatorMessage(`You can save up to ${MAX_SAVED_CHARACTERS} fighters. Delete one to make room.`);
      return;
    }
    const saved: SavedCharacter = {
      id: selectedSavedId || createToken(),
      name,
      characterId: profile.characterId,
      cosmetics: { ...profile.cosmetics },
    };
    patchProfile({
      savedCharacters: [
        ...profile.savedCharacters.filter((entry) => entry.id !== saved.id),
        saved,
      ],
    });
    setSelectedSavedId(saved.id);
    setCreatorName(name);
    setCreatorMessage("Fighter saved on this device. Appearance has no effect on combat stats.");
  };

  const loadCustomCharacter = (id: string) => {
    const saved = profile.savedCharacters.find((entry) => entry.id === id);
    if (!saved) return;
    setSelectedSavedId(saved.id);
    setCreatorName(saved.name);
    setCreatorMessage("");
    patchProfile({ characterId: saved.characterId, cosmetics: { ...saved.cosmetics } });
  };

  const deleteCustomCharacter = () => {
    if (!selectedSavedId) return;
    patchProfile({ savedCharacters: profile.savedCharacters.filter((entry) => entry.id !== selectedSavedId) });
    setSelectedSavedId("");
    setCreatorName("My Fighter");
    setCreatorMessage("Saved fighter deleted from this device.");
  };

  const startLocalGame = (mode: Exclude<GameMode, "online">) => {
    setGameMode(mode);
    setGameResult(undefined);
    setMatchState(null);
    setPage("game");
    setGameKey((current) => current + 1);
  };

  const reportResult = useCallback((winner: number | null) => {
    setGameResult(winner);
    if (winner === 0 && gameMode !== "online") {
      setProfile((current) => {
        const xp = current.xp + 50;
        const level = Math.floor(xp / 200) + 1;
        if (gameMode === "adventure") {
          localStorage.setItem("pixel-clash-completed-stage", String(stage));
        }
        return { ...current, xp, level };
      });
    } else if (gameMode !== "online" && winner !== null && winner === seat) {
      setProfile((current) => {
        const xp = current.xp + 50;
        return { ...current, xp, level: Math.floor(xp / 200) + 1 };
      });
    }
  }, [gameMode, seat, stage]);

  const closeRoom = () => {
    const finish = () => {
      socketRef.current?.disconnect();
      setNetworkEnabled(false);
      setSocket(null);
      setRoom(null);
      setSeat(null);
      setMatchState(null);
      setPage("hub");
      localStorage.removeItem(ROOM_KEY);
    };
    if (socketRef.current?.connected) socketRef.current.emit("room:leave", finish);
    else finish();
  };

  const exitGame = () => {
    if (gameMode === "online" && gameResult === undefined &&
        !window.confirm("Leave the current match and return to PIXEL GAME?")) return;
    if (gameMode === "online") {
      closeRoom();
      return;
    }
    setGameResult(undefined);
    setPage("hub");
  };

  const goHome = () => {
    if (page === "game" && gameMode === "online" && gameResult === undefined &&
        !window.confirm("Leave the current match and return to PIXEL GAME?")) return;
    if (arcadeRoom || getSavedArcadeRoom()) closeArcadeRoom();
    else if (networkEnabled) closeRoom();
    else {
      setPage("hub");
      setGameResult(undefined);
    }
  };

  const restartLocalGame = () => {
    if (gameMode === "adventure" && gameResult === 0) setStage((current) => current + 1);
    setGameResult(undefined);
    setGameKey((current) => current + 1);
  };

  const copyRoomLink = async () => {
    if (!room) return;
    const link = new URL(window.location.href);
    link.searchParams.set("room", room.roomCode);
    try {
      await navigator.clipboard.writeText(link.toString());
      setNotice("Room invitation link copied.");
    } catch {
      setNotice(`Copy this invite link: ${link.toString()}`);
    }
  };

  const copyRoomCode = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.roomCode);
      setNotice("Room code copied.");
    } catch {
      setNotice(`Room code: ${room.roomCode}`);
    }
  };

  const copyArcadeCode = async () => {
    if (!arcadeRoom) return;
    try {
      await navigator.clipboard.writeText(arcadeRoom.roomCode);
      setArcadeNotice("Room code copied.");
    } catch {
      setArcadeNotice(`Room code: ${arcadeRoom.roomCode}`);
    }
  };

  const copyArcadeLink = async () => {
    if (!arcadeRoom) return;
    const link = new URL(window.location.href);
    link.searchParams.set("room", arcadeRoom.roomCode);
    try {
      await navigator.clipboard.writeText(link.toString());
      setArcadeNotice("Invite link copied.");
    } catch {
      setArcadeNotice(`Copy this invite link: ${link.toString()}`);
    }
  };

  const fullscreen = () => {
    if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.();
    else void document.exitFullscreen?.();
  };

  return (
    <main className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={goHome} aria-label="Pixel Game home">
          <span className="brand-mark">PX</span>
          <span className="brand-copy">
            <span>PIXEL <b>GAME</b></span>
            <small>POWER BY: ORACORE TEAM</small>
          </span>
        </button>
        <div className="topbar-right">
          <span className="profile-chip">{profile.displayName || "PLAYER"} · {profile.characterId.toUpperCase()} · LV {profile.level}{accountSession ? " · CLOUD" : " · GUEST"}</span>
          {page === "game" && <button className="icon-button" onClick={fullscreen} title="Toggle fullscreen">⛶</button>}
        </div>
      </header>

      <div className="scanlines" aria-hidden="true" />
      <AccountDashboard
        visible={page === "hub"}
        session={accountSession}
        profile={profile}
        activeRoomCode={
          room && !room.hasPassword && room.players.some((player) => player.seat === seat && player.isHost)
            ? room.roomCode
            : arcadeRoom && !arcadeRoom.hasPassword && arcadeRoom.players.some((player) => player.playerId === arcadePlayerId && player.isHost)
              ? arcadeRoom.roomCode
              : null
        }
        onAccountLoaded={applyAccountData}
        onJoinRoom={joinSharedRoom}
      />
      {page === "hub" && (
        <section className="game-hub">
          <div className="hub-heading">
            <div>
              <span className="eyebrow">PLAY. COMPETE. CONNECT.</span>
              <h1>PIXEL GAME</h1>
            </div>
            <div className="hub-stats">
              <span><b>4</b> GAMES</span>
              <span><b>12</b> MAX PLAYERS</span>
            </div>
          </div>
          <div className="game-library">
            <article className="game-card game-card-clash">
              <div className="game-card-art" aria-hidden="true">
                <div className="game-card-orbit orbit-one" />
                <div className="game-card-orbit orbit-two" />
                <FighterPortrait characterId={profile.characterId} cosmetics={profile.cosmetics} large />
              </div>
              <div className="game-card-content">
                <div className="game-card-status"><span className="status-dot" /> AVAILABLE NOW</div>
                <h2>PIXEL CLASH</h2>
                <p>Multiplayer pixel-art fighting game.</p>
                <div className="game-card-meta"><span>1-12 PLAYERS</span><span>MULTIPLAYER</span></div>
                <div className="game-card-actions">
                  <button className="primary-button" onClick={() => setPage("clash")}>PLAY</button>
                  <button className="secondary-button" onClick={() => setPage("characterSelect")}>VIEW DETAILS</button>
                </div>
              </div>
            </article>
            <article className="game-card game-card-reaction">
              <div className="game-card-art reaction-art" aria-hidden="true">
                {["#ef6a75", "#66d8ee", "#ffd37b", "#9b7dea", "#74d8a0"].map((color, index) => (
                  <span key={color} style={{ "--orb-color": color, "--orb-index": index } as CSSProperties} />
                ))}
              </div>
              <div className="game-card-content">
                <div className="game-card-status"><span className="status-dot" /> AVAILABLE NOW</div>
                <h2>PIXEL REACTION</h2>
                <p>Color-based chain reaction strategy game.</p>
                <div className="game-card-meta"><span>2-12 PLAYERS</span><span>TURN-BASED</span></div>
                <div className="game-card-actions arcade-card-actions">
                  <button className="primary-button" onClick={() => enterArcade("reaction", "solo")}>PLAY SOLO VS AI</button>
                  <button className="secondary-button" onClick={() => enterArcade("reaction", "online")}>PLAY MULTIPLAYER</button>
                  <button className="secondary-button" onClick={() => setGameDetails(gameDetails === "reaction" ? null : "reaction")}>
                    {gameDetails === "reaction" ? "HIDE DETAILS" : "VIEW DETAILS"}
                  </button>
                </div>
              </div>
              {gameDetails === "reaction" && <div className="game-card-details">Place and explode orbs in a deterministic board battle. Play online with 2-12 players, unique colors and symbols, scalable boards, and turn timers.</div>}
            </article>
              <article className="game-card game-card-tank">
                <div className="game-card-art tank-art" aria-hidden="true">
                  <span className="tank-art-body" /><span className="tank-art-turret" />
                </div>
                <div className="game-card-content">
                  <div className="game-card-status"><span className="status-dot" /> AVAILABLE NOW</div>
                  <h2>PIXEL TANK BATTLE</h2>
                  <p>Battle friends in a real-time pixel-art tank arena.</p>
                  <div className="game-card-meta"><span>2-12 PLAYERS</span><span>REAL-TIME</span></div>
                  <div className="game-card-actions arcade-card-actions">
                    <button className="primary-button" onClick={() => enterArcade("tank", "solo")}>PLAY SOLO VS AI</button>
                    <button className="secondary-button" onClick={() => enterArcade("tank", "online")}>PLAY MULTIPLAYER</button>
                    <button className="secondary-button" onClick={() => setGameDetails(gameDetails === "tank" ? null : "tank")}>
                      {gameDetails === "tank" ? "HIDE DETAILS" : "VIEW DETAILS"}
                    </button>
                  </div>
                </div>
                {gameDetails === "tank" && <div className="game-card-details">Create or join tank rooms, choose a map and mode, then move, aim, and fight in server-authoritative real-time combat.</div>}
              </article>
            <article className="game-card game-card-imposter">
              <div className="game-card-art imposter-art" aria-hidden="true">
                <span className="imposter-eye eye-left" /><span className="imposter-eye eye-right" />
              </div>
              <div className="game-card-content">
                <div className="game-card-status"><span className="status-dot" /> AVAILABLE NOW</div>
                <h2>PIXEL IMPOSTER</h2>
                <p>Find the imposters through secret-word clues.</p>
                <div className="game-card-meta"><span>4-12 PLAYERS</span><span>SOCIAL DEDUCTION</span></div>
                <div className="game-card-actions arcade-card-actions">
                  <button className="primary-button" onClick={() => enterArcade("imposter", "solo")}>PLAY SOLO VS AI</button>
                  <button className="secondary-button" onClick={() => enterArcade("imposter", "online")}>PLAY MULTIPLAYER</button>
                  <button className="secondary-button" onClick={() => setGameDetails(gameDetails === "imposter" ? null : "imposter")}>
                    {gameDetails === "imposter" ? "HIDE DETAILS" : "VIEW DETAILS"}
                  </button>
                </div>
              </div>
              {gameDetails === "imposter" && <div className="game-card-details">Normal players receive a secret word; imposters receive only its category. Give clues, discuss without a timer, and vote unanimously to skip into the normal vote.</div>}
            </article>
          </div>
        </section>
      )}
      {page === "clash" && (
        <section className="menu-screen">
          <div className="menu-art">
            <div className="moon" />
            <div className="cityline cityline-back" />
            <div className="cityline cityline-front" />
            <FighterPortrait characterId={profile.characterId} cosmetics={profile.cosmetics} />
            <div className="title-lockup">
              <span className="eyebrow">ADVENTURE ARENA</span>
              <h1>PIXEL<br /><em>CLASH</em></h1>
              <p>Fight your way forward.</p>
            </div>
          </div>
          <div className="menu-panel">
            <div className="section-label">SELECT MODE</div>
            <MenuButton title="ADVENTURE MODE" detail="Battle through the worlds" icon="01" onClick={() => startLocalGame("adventure")} />
            <MenuButton title="SOLO VS AI" detail="Fight a CPU opponent" icon="02" onClick={() => startLocalGame("solo")} />
            <MenuButton title="ONLINE MULTIPLAYER" detail="Invite a friend or quick match" icon="03" onClick={enterMultiplayer} />
            <MenuButton title="PRIVATE ROOM" detail="Create or join by room code" icon="04" onClick={enterMultiplayer} />
            <MenuButton title="TRAINING" detail="Practice attacks and movement" icon="05" onClick={() => startLocalGame("training")} />
            <MenuButton title="CHARACTER SELECT" detail="Preview and choose your fighter" icon="06" onClick={() => {
              setSelectedCharacterId(profile.characterId);
              setPage("characterSelect");
            }} />
            <MenuButton title="CREATE CHARACTER" detail="Build and save a custom look" icon="07" onClick={() => goCustomize("clash")} />
            <MenuButton title="CONTROLS & SKILLS" detail="View keyboard, touch and combat moves" icon="08" onClick={() => setPage("controls")} />
            <div className="menu-footer">
              <button onClick={() => goCustomize("clash")}>FIGHTER LAB</button>
              <button onClick={() => setPage("settings")}>SETTINGS</button>
            </div>
            <div className="offline-note"><span className="status-dot" /> SOLO MODES WORK OFFLINE</div>
            <button className="back-button" onClick={goHome}>← BACK TO PIXEL GAME</button>
          </div>
        </section>
      )}

      {page === "arcadeLobby" && (
        <ArcadeLobby
          gameType={selectedArcadeGame}
          initialMode={arcadeInitialMode}
          connected={connected}
          room={arcadeRoom}
          initialRoomCode={roomCodeInput}
          error={arcadeError || connectionError}
          notice={arcadeNotice}
          playerId={arcadePlayerId}
          onCreate={createArcadeRoom}
          onJoin={joinArcadeRoom}
          onReady={(ready) => sendArcadeAction("arcade:ready", { ready })}
          onSettings={(settings) => sendArcadeAction("arcade:settings", settings)}
          onStart={() => sendArcadeAction("arcade:start")}
          onCopyCode={copyArcadeCode}
          onCopyLink={copyArcadeLink}
          onLeave={closeArcadeRoom}
          onBack={() => setPage("hub")}
          onStartSolo={startArcadeSolo}
        />
      )}
      {page === "arcadeMatch" && arcadeRoom && (
        <ArcadeMatch
          room={arcadeRoom}
          state={arcadeState}
          error={arcadeError || connectionError}
          onReactionMove={(row, column) => {
            if (soloArcade && arcadeState?.gameType === "reaction") {
              setArcadeState((current) => current?.gameType === "reaction" ? applyLocalReactionMove(current, current.turnPlayerId ?? "", row, column) : current);
              return;
            }
            sendArcadeAction("arcade:reaction:move", { row, column });
          }}
          onTankInput={(input) => {
            if (soloArcade) return;
            socketRef.current?.emit("arcade:tank:input", input);
          }}
          onTankShoot={(aimAngle, weapon) => {
            if (soloArcade && arcadeState?.gameType === "tank") {
              return;
            }
            sendArcadeAction("arcade:tank:shoot", { aimAngle, weapon });
          }}
          onClue={(text) => {
            if (soloArcade && arcadeState?.gameType === "imposter") {
              setArcadeState((current) => {
                if (current?.gameType !== "imposter") return current;
                const player = current.players.find((entry) => entry.playerId === current.clueTurnPlayerId);
                if (!player) return current;
                const cluePlayers = current.players.map((entry) => entry.playerId === player.playerId ? { ...entry, hasClue: true } : entry);
                const nextIndex = current.players.findIndex((entry) => entry.playerId === player.playerId) + 1;
                const next = cluePlayers.slice(nextIndex).find((entry) => !entry.eliminated);
                return {
                  ...current,
                  players: cluePlayers,
                  clues: [...current.clues, { playerId: player.playerId, name: player.name, text, round: current.round }],
                  clueTurnPlayerId: next?.playerId ?? null,
                  phase: next ? "clues" : "discussion",
                  phaseDeadline: next ? Date.now() + 30000 : 0,
                  discussionSkipVotes: next ? current.discussionSkipVotes : 0,
                  discussionSkipRequired: current.players.filter((entry) => !entry.eliminated).length,
                  selfSkippedDiscussion: next ? current.selfSkippedDiscussion : false,
                  revision: current.revision + 1,
                };
              });
              return;
            }
            sendArcadeAction("arcade:imposter:clue", { text });
          }}
          onVote={(targetPlayerId) => {
            if (soloArcade) {
              setArcadeState((current) => current?.gameType === "imposter" ? {
                ...current,
                voted: true,
                humanVoteTarget: targetPlayerId,
                voteDetails: [
                  ...(current.voteDetails ?? []).filter((vote) => vote.voterId !== current.selfPlayerId),
                  { voterId: current.selfPlayerId, targetPlayerId },
                ],
              } : current);
              return;
            }
            sendArcadeAction("arcade:imposter:vote", { targetPlayerId });
          }}
          onChat={(text) => {
            if (soloArcade && arcadeState?.gameType === "imposter") {
              setArcadeState((current) => current?.gameType === "imposter" ? {
                ...current,
                chat: [...current.chat, { messageId: `human-${Date.now()}`, playerId: current.selfPlayerId, name: profile.displayName || "PLAYER", text, createdAt: Date.now(), round: current.round }],
                revision: current.revision + 1,
              } : current);
              return;
            }
            sendArcadeAction("arcade:imposter:chat", { text });
          }}
          onSkipDiscussion={() => {
            if (soloArcade) {
              setArcadeState((current) => {
                if (current?.gameType !== "imposter" || current.phase !== "discussion") return current;
                const active = current.players.filter((player) => !player.eliminated);
                const now = Date.now();
                if (current.round <= 2) {
                  if (active.length < 3 || current.round >= current.maxRounds) {
                    return {
                      ...current,
                      phase: "finished",
                      status: "finished",
                      winner: "imposter",
                      phaseDeadline: 0,
                      selfSkippedDiscussion: true,
                      revision: current.revision + 1,
                    };
                  }
                  return {
                    ...current,
                    players: current.players.map((player) => ({ ...player, hasClue: false })),
                    phase: "clues",
                    round: current.round + 1,
                    clueTurnPlayerId: active[0]?.playerId ?? null,
                    phaseDeadline: now + 30000,
                    discussionSkipVotes: 0,
                    discussionSkipRequired: active.length,
                    selfSkippedDiscussion: false,
                    votingSkipVotes: 0,
                    votingSkipRequired: active.length,
                    selfSkippedVoting: false,
                    voteSkipped: false,
                    voteCounts: undefined,
                    voteDetails: undefined,
                    voted: false,
                    humanVoteTarget: undefined,
                    lastVotedOut: null,
                    lastVotedWasImposter: null,
                    revision: current.revision + 1,
                  };
                }
                const aiVotes = active.filter((player) => player.isAI).map((player, index) => ({
                  voterId: player.playerId,
                  targetPlayerId: active[(index + 1) % active.length]?.playerId ?? active[0].playerId,
                }));
                return {
                  ...current,
                  phase: "voting",
                  phaseDeadline: now + 45000,
                  discussionSkipVotes: active.length,
                  selfSkippedDiscussion: true,
                  votingSkipVotes: 0,
                  votingSkipRequired: active.length,
                  selfSkippedVoting: false,
                  voteSkipped: false,
                  voteDetails: aiVotes,
                  revision: current.revision + 1,
                };
              });
              return;
            }
            sendArcadeAction("arcade:imposter:skip");
          }}
          onSkipVoting={() => {
            if (soloArcade) {
              setArcadeState((current) => {
                if (current?.gameType !== "imposter" || current.phase !== "voting") return current;
                const finished = current.round >= current.maxRounds;
                const activePlayers = current.players.filter((player) => !player.eliminated).length;
                return {
                  ...current,
                  phase: finished ? "finished" : "results",
                  status: finished ? "finished" : current.status,
                  winner: finished ? "imposter" : null,
                  phaseDeadline: finished ? 0 : Date.now() + 5000,
                  voteCounts: {},
                  voteDetails: [],
                  voteSkipped: true,
                  lastVotedOut: null,
                  lastVotedWasImposter: null,
                  votingSkipVotes: activePlayers,
                  selfSkippedVoting: true,
                  revision: current.revision + 1,
                };
              });
              return;
            }
            sendArcadeAction("arcade:imposter:skip-voting");
          }}
          onReport={(targetPlayerId) => sendArcadeAction("arcade:imposter:report", { targetPlayerId, reason: "In-game report" })}
          onLeave={closeArcadeRoom}
          onRestart={() => {
            if (soloArcade && arcadeRoom?.gameType === "tank") {
              startArcadeSolo(arcadeRoom.settings);
              return;
            }
            if (arcadeRoom?.status === "finished") {
              sendArcadeAction("arcade:restart");
            } else {
              setArcadeNotice("Restart is only available after the tank match ends or by the match host.");
            }
          }}
          onBackToLobby={() => sendArcadeAction("arcade:restart")}
        />
      )}

      {page === "characterSelect" && (
        <section className="content-card character-select-screen">
          <div className="section-label">FIGHTER ROSTER · {CHARACTERS.length} ORIGINAL FIGHTERS</div>
          <h2>CHOOSE YOUR FIGHTER</h2>
          <p className="muted">Every preset has a distinct style and special move. Custom looks never change combat stats.</p>
          <div className="character-select-layout">
            <div className="fighter-roster">
              {CHARACTERS.map((fighter) => (
                <button
                  className={`fighter-choice ${selectedCharacterId === fighter.id ? "selected" : ""}`}
                  key={fighter.id}
                  onClick={() => selectCharacter(fighter.id)}
                  aria-pressed={selectedCharacterId === fighter.id}
                >
                  <FighterPortrait characterId={fighter.id} cosmetics={getPresetCosmetics(fighter.id)} compact />
                  <span><b>{fighter.name}</b><small>{fighter.style}</small></span>
                  <i>{selectedCharacterId === fighter.id ? "SELECTED" : "VIEW"}</i>
                </button>
              ))}
            </div>
            {(() => {
              const character = CHARACTERS.find((fighter) => fighter.id === selectedCharacterId) ?? CHARACTERS[0];
              return (
                <div className="fighter-details">
                  <div className="preview-stage"><FighterPortrait characterId={character.id} cosmetics={getPresetCosmetics(character.id)} large /></div>
                  <div className="fighter-detail-heading"><span className="eyebrow">{character.style.toUpperCase()}</span><h3>{character.name}</h3></div>
                  <div className="fighter-detail-stats">
                    <span><b>SPEED</b><strong>{character.speed}</strong></span>
                    <span><b>POWER</b><strong>{character.damage > 0 ? `+${character.damage}` : character.damage}</strong></span>
                    <span><b>GUARD</b><strong>{Math.round(character.defense * 100)}%</strong></span>
                  </div>
                  <p className="special-callout"><span>SPECIAL MOVE</span><b>{character.special}</b></p>
                  <button className="primary-button" onClick={confirmCharacterSelection}>CONFIRM FIGHTER</button>
                </div>
              );
            })()}
          </div>
          <button className="back-button" onClick={() => setPage("clash")}>← BACK TO PIXEL CLASH</button>
        </section>
      )}

      {page === "lobby" && (
        <section className="content-card lobby-screen">
          <div className="section-label">ONLINE MATCHMAKING</div>
          <h2>FIGHT A FRIEND</h2>
          <p className="muted">Create a team arena for up to 12 players, or join a room by code. Everyone must be ready to start.</p>
          <div className={`connection-line ${connected ? "connected" : ""}`}>
            <span className="status-dot" /> {connected ? "SERVER CONNECTED" : "CONNECTING TO MULTIPLAYER"}
          </div>
          {connectionError && <p className="error-message">{connectionError}</p>}
          {notice && <p className="notice-message">{notice}</p>}
          {room ? (
            <div className="room-panel">
              <div className="room-heading">
                <div><span className="eyebrow">{room.format}V{room.format} ARENA · {room.players.length}/{room.maxPlayers} PLAYERS</span><h3>{room.roomName}</h3></div>
                <span className="room-map">{room.mapId.replace(/-/g, " ").toUpperCase()} · {Math.ceil(room.durationSeconds / 60)} MIN</span>
              </div>
              <div className="room-code-block">
                <span className="eyebrow">ROOM CODE</span>
                <strong>{room.roomCode}</strong>
                <button className="small-button" onClick={copyRoomCode}>COPY ROOM CODE</button>
                <button className="small-button" onClick={copyRoomLink}>COPY INVITE LINK</button>
              </div>
              <div className="lobby-players">
                {room.players.map((player) => {
                  const character = CHARACTERS.find((item) => item.id === player.characterId) ?? CHARACTERS[0];
                  return (
                    <div className={`lobby-player team-${player.team}`} key={player.playerId}>
                      <FighterPortrait characterId={character.id} cosmetics={player.cosmetics} compact />
                      <div><b>{player.name}{player.isHost ? " · HOST" : ""}</b><span>{character.name} · TEAM {player.team.toUpperCase()} · {player.connected ? "CONNECTED" : "RECONNECTING"}</span></div>
                      <strong className={player.ready ? "ready-word" : "not-ready"}>{player.ready ? "READY" : "NOT READY"}</strong>
                    </div>
                  );
                })}
                {room.players.length < room.maxPlayers && <div className="waiting-player">ROOM OPEN · {room.maxPlayers - room.players.length} OPEN SEATS</div>}
              </div>
              {room.status === "waiting" || room.status === "lobby" ? (
                <>
                  <label className="field-label">YOUR FIGHTER
                    <select value={profile.characterId} onChange={(event) => changeOnlineCharacter(event.target.value)}>
                      {CHARACTERS.map((fighter) => <option value={fighter.id} key={fighter.id}>{fighter.name} — {fighter.style}</option>)}
                    </select>
                  </label>
                  {room.players.find((player) => player.seat === seat) && (
                    <label className="field-label">YOUR TEAM
                      <select
                        value={room.players.find((player) => player.seat === seat)!.team}
                        onChange={(event) => sendRoomAction("room:team", { team: event.target.value })}
                      >
                        <option value="red">TEAM RED</option><option value="blue">TEAM BLUE</option>
                      </select>
                    </label>
                  )}
                  {room.hostPlayerId === room.players.find((player) => player.seat === seat)?.playerId && (
                    <div className="room-settings-panel">
                      <span className="eyebrow">HOST ROOM SETTINGS</span>
                      <label className="field-label">ROOM NAME
                        <input value={hostRoomName || room.roomName} maxLength={32} onChange={(event) => setHostRoomName(event.target.value)} onBlur={() => {
                          const name = hostRoomName.trim();
                          if (name && name !== room.roomName) changeRoomSettings({ roomName: name });
                        }} />
                      </label>
                      <div className="arena-room-grid">
                        <label className="field-label">TEAM SIZE
                          <select value={room.format} onChange={(event) => changeRoomSettings({ format: Number(event.target.value) })}>
                            {[1, 2, 3, 4, 5, 6].map((size) => <option key={size} value={size}>{size}V{size} · {size * 2} PLAYERS</option>)}
                          </select>
                        </label>
                        <label className="field-label">ARENA
                          <select value={room.mapId} onChange={(event) => changeRoomSettings({ mapId: event.target.value })}>
                            <option value="neon-city">NEON CITY</option><option value="ancient-temple">ANCIENT TEMPLE</option>
                            <option value="volcanic-battleground">VOLCANIC BATTLEGROUND</option><option value="frozen-kingdom">FROZEN KINGDOM</option>
                            <option value="shadow-fortress">SHADOW FORTRESS</option>
                          </select>
                        </label>
                        <label className="field-label">MATCH LENGTH
                          <select value={room.durationSeconds} onChange={(event) => changeRoomSettings({ durationSeconds: Number(event.target.value) })}>
                            {[60, 120, 180, 300, 600].map((seconds) => <option key={seconds} value={seconds}>{seconds / 60} MINUTES</option>)}
                          </select>
                        </label>
                        <label className="field-label">MATCH MODE
                          <select value={room.mode} onChange={(event) => changeRoomSettings({ mode: event.target.value })}>
                            <option value="elimination">TEAM ELIMINATION</option><option value="team-deathmatch">TEAM DEATHMATCH</option>
                          </select>
                        </label>
                      </div>
                      <label className="check-field"><input type="checkbox" checked={room.friendlyFire} onChange={(event) => changeRoomSettings({ friendlyFire: event.target.checked })} /> FRIENDLY FIRE</label>
                      <label className="check-field"><input type="checkbox" checked={room.allowSpectators} onChange={(event) => changeRoomSettings({ allowSpectators: event.target.checked })} /> ALLOW SPECTATORS</label>
                    </div>
                  )}
                  <div className="lobby-actions">
                    <button
                      className="primary-button"
                      disabled={room.players.length < 2 || seat === null || !room.players.every((player) => player.team === "red" || player.team === "blue")}
                      onClick={() => sendRoomAction("room:ready", { ready: !room.players.find((player) => player.seat === seat)?.ready })}
                    >
                      {room.players.find((player) => player.seat === seat)?.ready ? "CANCEL READY" : "READY"}
                    </button>
                    <button className="secondary-button" onClick={() => goCustomize("lobby")}>CUSTOMIZE LOOK</button>
                  </div>
                </>
              ) : room.status === "countdown" ? (
                <div className="countdown-message">TEAMS READY — MATCH STARTING</div>
              ) : room.status === "fight" ? (
                <button className="primary-button" onClick={() => setPage("game")}>CONTINUE MATCH</button>
              ) : room.status === "finished" ? (
                <div className="lobby-actions">
                  <button className="primary-button" onClick={() => sendRoomAction("room:rematch", { ready: true })}>REQUEST REMATCH</button>
                  <button className="secondary-button" onClick={() => setPage("game")}>VIEW RESULTS</button>
                </div>
              ) : <div className="countdown-message">WAITING FOR OPPONENT RECONNECTION</div>}
              <button className="text-button" onClick={closeRoom}>EXIT ROOM</button>
            </div>
          ) : (
            <div className="room-creation">
              <div className="create-room-settings">
                <span className="eyebrow">CREATE TEAM ARENA</span>
                <div className="arena-room-grid">
                  <label className="field-label">ROOM NAME
                    <input value={roomOptions.roomName} maxLength={32} onChange={(event) => setRoomOptions({ ...roomOptions, roomName: event.target.value })} />
                  </label>
                  <label className="field-label">TEAM SIZE
                    <select value={roomOptions.format} onChange={(event) => setRoomOptions({ ...roomOptions, format: Number(event.target.value) })}>
                      {[1, 2, 3, 4, 5, 6].map((size) => <option key={size} value={size}>{size}V{size} · {size * 2} PLAYERS</option>)}
                    </select>
                  </label>
                  <label className="field-label">ARENA
                    <select value={roomOptions.mapId} onChange={(event) => setRoomOptions({ ...roomOptions, mapId: event.target.value })}>
                      <option value="neon-city">NEON CITY</option><option value="ancient-temple">ANCIENT TEMPLE</option>
                      <option value="volcanic-battleground">VOLCANIC BATTLEGROUND</option><option value="frozen-kingdom">FROZEN KINGDOM</option>
                      <option value="shadow-fortress">SHADOW FORTRESS</option>
                    </select>
                  </label>
                  <label className="field-label">MATCH MODE
                    <select value={roomOptions.mode} onChange={(event) => setRoomOptions({ ...roomOptions, mode: event.target.value })}>
                      <option value="elimination">TEAM ELIMINATION</option><option value="team-deathmatch">TEAM DEATHMATCH</option>
                    </select>
                  </label>
                  <label className="field-label">MATCH LENGTH
                    <select value={roomOptions.durationSeconds} onChange={(event) => setRoomOptions({ ...roomOptions, durationSeconds: Number(event.target.value) })}>
                      {[60, 120, 180, 300, 600].map((seconds) => <option key={seconds} value={seconds}>{seconds / 60} MINUTES</option>)}
                    </select>
                  </label>
                </div>
                <label className="field-label">OPTIONAL ROOM PASSWORD
                  <input value={roomPassword} type="password" maxLength={64} onChange={(event) => setRoomPassword(event.target.value)} />
                </label>
                <label className="check-field"><input type="checkbox" checked={roomOptions.friendlyFire} onChange={(event) => setRoomOptions({ ...roomOptions, friendlyFire: event.target.checked })} /> FRIENDLY FIRE</label>
                <label className="check-field"><input type="checkbox" checked={roomOptions.allowSpectators} onChange={(event) => setRoomOptions({ ...roomOptions, allowSpectators: event.target.checked })} /> ALLOW SPECTATORS</label>
              </div>
              <div className="matchmaking-grid">
              <div className="mode-card join-card">
                <span className="mode-number">B</span><b>JOIN ROOM</b>
                <input value={roomCodeInput} maxLength={8} placeholder="PX-72841" onChange={(event) => setRoomCodeInput(event.target.value.toUpperCase())} />
                <input value={joinPassword} type="password" maxLength={64} placeholder="Room password (if required)" onChange={(event) => setJoinPassword(event.target.value)} />
                <button className="small-button" onClick={joinRoom} disabled={!connected}>JOIN ROOM</button>
              </div>
              <button className="mode-card" onClick={createRoom} disabled={!connected}>
                <span className="mode-number">A</span><b>CREATE ROOM</b><small>Invite friends to your arena</small>
              </button>
              <button className="mode-card" onClick={quickMatch} disabled={!connected}>
                <span className="mode-number">C</span><b>QUICK MATCH</b><small>Join an available waiting room</small>
              </button>
              </div>
            </div>
          )}
          <button className="back-button" onClick={closeRoom}>← BACK TO MAIN MENU</button>
        </section>
      )}

      {page === "customize" && (
        <section className="content-card customize-screen">
          <div className="section-label">FIGHTER LAB · {profile.savedCharacters.length}/{MAX_SAVED_CHARACTERS} SAVED</div>
          <h2>CREATE YOUR FIGHTER</h2>
          <p className="muted">Change the visual layers, save multiple fighters on this device, and bring your look to the lobby. Cosmetics never change combat stats.</p>
          <div className="customize-grid">
            <div className="preview-stage"><FighterPortrait characterId={profile.characterId} cosmetics={profile.cosmetics} displayName={creatorName.trim() || "CUSTOM FIGHTER"} large /></div>
            <div className="customize-controls">
              <label className="field-label">CUSTOM FIGHTER NAME
                <input value={creatorName} maxLength={24} onChange={(event) => setCreatorName(event.target.value)} />
              </label>
              <label className="field-label">FIGHTER
                <select value={profile.characterId} onChange={(event) => {
                  const character = CHARACTERS.find((item) => item.id === event.target.value)!;
                  patchProfile({ characterId: character.id, cosmetics: getPresetCosmetics(character.id) });
                }}>
                  {CHARACTERS.map((fighter) => <option value={fighter.id} key={fighter.id}>{fighter.name} — {fighter.style}</option>)}
                </select>
              </label>
              <div className="color-grid">
                <ColorField label="OUTFIT" value={profile.cosmetics.primary} onChange={(primary) => patchCosmetics({ primary })} />
                <ColorField label="TRIM / GLOVES" value={profile.cosmetics.accent} onChange={(accent) => patchCosmetics({ accent })} />
                <ColorField label="SKIN" value={profile.cosmetics.skin} onChange={(skin) => patchCosmetics({ skin })} />
                <ColorField label="HAIR" value={profile.cosmetics.hair} onChange={(hair) => patchCosmetics({ hair })} />
                <ColorField label="PANTS" value={profile.cosmetics.pants} onChange={(pants) => patchCosmetics({ pants })} />
                <ColorField label="SHOES" value={profile.cosmetics.shoes} onChange={(shoes) => patchCosmetics({ shoes })} />
              </div>
              <div className="creator-select-grid">
                <label className="field-label">HAIRSTYLE
                <select value={profile.cosmetics.hairStyle} onChange={(event) => patchCosmetics({ hairStyle: event.target.value as Cosmetics["hairStyle"] })}>
                  <option value="spiky">Spiked</option><option value="short">Short</option><option value="long">Long</option>
                </select>
                </label>
                <label className="field-label">OUTFIT CUT
                  <select value={profile.cosmetics.outfitStyle} onChange={(event) => patchCosmetics({ outfitStyle: event.target.value as Cosmetics["outfitStyle"] })}>
                    <option value="classic">Classic</option><option value="jacket">Jacket</option><option value="armor">Armor</option>
                  </select>
                </label>
                <label className="field-label">PANTS
                  <select value={profile.cosmetics.pantsStyle} onChange={(event) => patchCosmetics({ pantsStyle: event.target.value as Cosmetics["pantsStyle"] })}>
                    <option value="trousers">Trousers</option><option value="shorts">Shorts</option>
                  </select>
                </label>
                <label className="field-label">HEIGHT PRESET
                <select value={profile.cosmetics.height} onChange={(event) => patchCosmetics({ height: Number(event.target.value) })}>
                  <option value={0.9}>Compact</option><option value={1}>Standard</option><option value={1.1}>Tall</option>
                </select>
                </label>
              </div>
              <label className="check-field"><input type="checkbox" checked={profile.cosmetics.headband} onChange={(event) => patchCosmetics({ headband: event.target.checked })} /> HEADBAND</label>
              <label className="check-field"><input type="checkbox" checked={profile.cosmetics.mask} onChange={(event) => patchCosmetics({ mask: event.target.checked })} /> FACE MASK</label>
              <label className="check-field"><input type="checkbox" checked={profile.cosmetics.gloves} onChange={(event) => patchCosmetics({ gloves: event.target.checked })} /> GLOVES</label>
              <label className="field-label">LOAD SAVED FIGHTER
                <select value={selectedSavedId} onChange={(event) => loadCustomCharacter(event.target.value)}>
                  <option value="">Choose a saved fighter</option>
                  {profile.savedCharacters.map((saved) => <option value={saved.id} key={saved.id}>{saved.name} · {saved.characterId.toUpperCase()}</option>)}
                </select>
              </label>
              <div className="lobby-actions">
                <button className="secondary-button" onClick={() => patchProfile({ cosmetics: getPresetCosmetics(profile.characterId) })}>RESET LOOK</button>
                <button className="secondary-button" onClick={() => patchCosmetics({
                  primary: `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0")}`,
                  accent: `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0")}`,
                  hairStyle: ["short", "spiky", "long"][Math.floor(Math.random() * 3)] as Cosmetics["hairStyle"],
                  outfitStyle: ["classic", "jacket", "armor"][Math.floor(Math.random() * 3)] as Cosmetics["outfitStyle"],
                })}>RANDOMIZE</button>
                <button className="secondary-button" disabled={!selectedSavedId} onClick={deleteCustomCharacter}>DELETE SAVED</button>
              </div>
              {creatorMessage && <p className="notice-message" role="status">{creatorMessage}</p>}
              <button className="primary-button" onClick={saveCustomCharacter}>
                {selectedSavedId ? "UPDATE SAVED FIGHTER" : "SAVE CUSTOM FIGHTER"}
              </button>
              <button className="primary-button" onClick={() => {
                if (returnAfterCustomize === "lobby" && room) sendRoomAction("room:character", { characterId: profile.characterId, cosmetics: profile.cosmetics });
                setPage(returnAfterCustomize);
              }}>USE LOOK {returnAfterCustomize === "lobby" ? "IN LOBBY" : "AND RETURN"}</button>
            </div>
          </div>
          <button className="back-button" onClick={() => setPage(returnAfterCustomize)}>← BACK</button>
        </section>
      )}

      {page === "settings" && (
        <section className="content-card settings-screen">
          <div className="section-label">GAME OPTIONS</div>
          <h2>SETTINGS</h2>
          <label className="field-label">GRAPHICS QUALITY
            <select value={profile.quality} onChange={(event) => patchProfile({ quality: event.target.value as Profile["quality"] })}>
              <option>LOW</option><option>MEDIUM</option><option>HIGH</option>
            </select>
          </label>
          <label className="field-label">CPU DIFFICULTY
            <select value={profile.difficulty} onChange={(event) => patchProfile({ difficulty: event.target.value as Profile["difficulty"] })}>
              <option>EASY</option><option>NORMAL</option><option>HARD</option>
            </select>
          </label>
          <label className="field-label">DROP DOWN KEY
            <select value={profile.dropDownKey} onChange={(event) => patchProfile({ dropDownKey: event.target.value as DropDownKey })}>
              <option value="X">X</option><option value="C">C</option><option value="ARROWDOWN">ARROW DOWN</option>
            </select>
          </label>
          <p className="muted">Press S while standing on a platform to drop through it; S crouches on the ground. This key and S+W/S+Space are alternative drop controls.</p>
          <div className="section-label">AUDIO MIX</div>
          {([
            ["masterVolume", "MASTER"],
            ["musicVolume", "MUSIC"],
            ["effectsVolume", "COMBAT EFFECTS"],
            ["uiVolume", "UI SOUNDS"],
          ] as const).map(([key, label]) => (
            <label className="field-label range-label" key={key}>{label}
              <input
                type="range"
                min="0"
                max="100"
                value={Math.round(profile.audioSettings[key] * 100)}
                onChange={(event) => patchAudioSettings({ [key]: Number(event.target.value) / 100 })}
              />
              <span>{Math.round(profile.audioSettings[key] * 100)}%</span>
            </label>
          ))}
          <label className="check-field">
            <input type="checkbox" checked={profile.audioSettings.muteAll} onChange={(event) => patchAudioSettings({ muteAll: event.target.checked })} />
            MUTE ALL AUDIO
          </label>
          <label className="check-field">
            <input type="checkbox" checked={profile.audioSettings.muteMusic} onChange={(event) => patchAudioSettings({ muteMusic: event.target.checked })} />
            MUTE MUSIC
          </label>
          <label className="check-field">
            <input type="checkbox" checked={profile.audioSettings.muteEffects} onChange={(event) => patchAudioSettings({ muteEffects: event.target.checked })} />
            MUTE EFFECTS AND UI
          </label>
          <button className="secondary-button" onClick={async () => {
            const enabled = await audioManager.unlock();
            setAudioEnabled(enabled);
            if (enabled) audioManager.playUi("confirm");
          }}>ENABLE AUDIO</button>
          <p className="muted">{audioEnabled ? "Audio is enabled." : audioManager.lastError ? "Audio could not start. Check browser audio permissions and try again." : "Audio starts after your first interaction. Your mix settings are saved on this device."}</p>
          <div className="section-label">CAMERA</div>
          <label className="field-label">CAMERA DISTANCE
            <select value={profile.cameraZoom} onChange={(event) => patchProfile({ cameraZoom: event.target.value as Profile["cameraZoom"] })}>
              <option value="near">NEAR</option><option value="normal">NORMAL</option><option value="wide">WIDE</option>
            </select>
          </label>
          <label className="field-label">CAMERA FOCUS
            <select value={profile.cameraMode} onChange={(event) => patchProfile({ cameraMode: event.target.value as Profile["cameraMode"] })}>
              <option value="follow">FOLLOW ME</option><option value="combat">COMBAT FOCUS</option><option value="wide">WIDE ARENA</option>
            </select>
          </label>
          <p className="muted">Keyboard: A/D move · W jump · S crouch/drop through platforms · {profile.dropDownKey === "ARROWDOWN" ? "Arrow Down" : profile.dropDownKey} drop key · Space block · J/K/L attack · U/I abilities · F3 debug · F4 colliders.</p>
          <button className="back-button" onClick={() => setPage("clash")}>← BACK TO PIXEL CLASH</button>
        </section>
      )}

      {page === "controls" && (
        <section className="content-card controls-screen">
          <div className="section-label">FIGHTER FIELD GUIDE</div>
          <h2>CONTROLS & SKILLS</h2>
          <p className="muted">Move, defend and chain attacks. Keyboard and touch inputs use the same combat rules in local and online matches.</p>
          <div className="controls-grid">
            <article className="controls-card"><span className="eyebrow">MOVEMENT</span><h3>Move with intent</h3><p><kbd>A</kbd> / <kbd>D</kbd> move · <kbd>W</kbd> jump · <kbd>SHIFT</kbd> dash · <kbd>S</kbd> crouch.</p><p><kbd>{profile.dropDownKey === "ARROWDOWN" ? "↓" : profile.dropDownKey}</kbd> drops through a platform. <kbd>S</kbd>+<kbd>W</kbd> and <kbd>S</kbd>+<kbd>SPACE</kbd> are alternatives.</p></article>
            <article className="controls-card"><span className="eyebrow">DEFENSE</span><h3>Read the opponent</h3><p>Hold <kbd>SPACE</kbd> to block. Face incoming attacks to reduce damage. Crouch with <kbd>S</kbd> to shorten your hurtbox.</p></article>
            <article className="controls-card"><span className="eyebrow">ATTACKS</span><h3>Build a combo</h3><p><kbd>J</kbd> quick punch · <kbd>K</kbd> heavy punch · <kbd>L</kbd> kick · <kbd>SHIFT</kbd> with attacks for variants.</p><p><kbd>J</kbd>, <kbd>J</kbd>, <kbd>K</kbd> Dragon Strike · <kbd>K</kbd>, <kbd>K</kbd>, <kbd>U</kbd> Lightning Kick.</p></article>
            <article className="controls-card"><span className="eyebrow">SPECIALS</span><h3>Spend your energy</h3><p><kbd>U</kbd> fighter special · <kbd>P</kbd> secondary skill · <kbd>O</kbd> Spirit Blast · <kbd>I</kbd> ultimate.</p><p><kbd>SHIFT</kbd>+<kbd>J</kbd>+<kbd>K</kbd> Shadow Rush · <kbd>S</kbd>+<kbd>J</kbd>+<kbd>U</kbd> Sky Breaker.</p></article>
          </div>
          <p className="muted">On phones and tablets, use the on-screen movement, guard, attack and skill buttons. F3 toggles diagnostics and F4 toggles collision boxes.</p>
          <button className="back-button" onClick={() => setPage("clash")}>← BACK TO PIXEL CLASH</button>
        </section>
      )}

      {page === "game" && (
        <section className="game-screen">
          <div className="game-toolbar">
            <div><span className="section-label">{gameMode === "online" ? "ONLINE DUEL" : gameMode === "adventure" ? `ADVENTURE · WORLD ${stage + 1}` : gameMode === "training" ? "TRAINING MODE" : "SOLO VS AI"}</span>
              <span className="connection-indicator">{gameMode === "online" ? (room?.status === "paused" ? "RECONNECTING" : "● LIVE SERVER") : "● LOCAL"}</span>
            </div>
            <div className="toolbar-actions">
              <button className="icon-button" onClick={fullscreen}>⛶ FULLSCREEN</button>
              <button className="small-button" onClick={exitGame}>{gameMode === "online" ? "RETURN TO LOBBY" : "EXIT MATCH"}</button>
              <button className="small-button" onClick={goHome}>← BACK TO PIXEL GAME</button>
            </div>
          </div>
          <Suspense fallback={<div className="game-loading">LOADING GAME ENGINE…</div>}>
            <GameCanvas
              key={`${gameMode}-${gameKey}`}
              mode={gameMode}
              characterId={profile.characterId}
              cosmetics={profile.cosmetics}
              dropDownKey={profile.dropDownKey}
              stage={stage}
              socket={gameMode === "online" ? socket : null}
              initialMatch={gameMode === "online" ? matchState : null}
              seat={seat}
              quality={profile.quality}
              difficulty={profile.difficulty}
              cameraZoom={profile.cameraZoom}
              cameraMode={profile.cameraMode}
              onResult={reportResult}
            />
          </Suspense>
          {gameMode === "online" && room?.status === "paused" && (
            <div className="game-overlay"><div className="result-card"><h2>CONNECTION PAUSED</h2><p>Waiting for the other player to reconnect.</p></div></div>
          )}
          {gameResult !== undefined && (
            <div className="game-overlay">
              <div className="result-card">
                <span className="section-label">MATCH COMPLETE</span>
                <h2>{gameResult === null ? "DRAW" : gameResult === (gameMode === "online" ? seat : 0) ? "VICTORY" : "DEFEAT"}</h2>
                <p>{gameResult === (gameMode === "online" ? seat : 0) ? "+50 XP SAVED" : "Good fight. Try again?"}</p>
                {gameMode === "online" ? (
                  <>
                    <button className="primary-button" onClick={() => sendRoomAction("room:rematch", { ready: true })}>REQUEST REMATCH</button>
                    <button className="secondary-button" onClick={() => setPage("lobby")}>RETURN TO ROOM</button>
                  </>
                ) : (
                  <>
                    <button className="primary-button" onClick={restartLocalGame}>{gameMode === "adventure" && gameResult === 0 ? "CONTINUE ADVENTURE" : "REMATCH"}</button>
                    <button className="secondary-button" onClick={exitGame}>MAIN MENU</button>
                  </>
                )}
              </div>
            </div>
          )}
        </section>
      )}
      {!profile.displayName && (
        <div className="game-overlay nickname-overlay">
          <form className="result-card nickname-card" onSubmit={saveNickname}>
            <span className="section-label">PLAYER IDENTITY</span>
            <h2>CHOOSE A NICKNAME</h2>
            <p>Pick a name that will appear above your fighter in online arenas.</p>
            <label className="field-label">NICKNAME
              <input autoFocus value={nicknameDraft} maxLength={16} onChange={(event) => setNicknameDraft(event.target.value)} />
            </label>
            {nicknameError && <p className="error-message">{nicknameError}</p>}
            <button className="primary-button" type="submit">SAVE NICKNAME</button>
          </form>
        </div>
      )}
      <footer className="site-footer"><span>ORIGINAL GAMES · LOCAL SAVE · PIXEL ART</span><span>© PIXEL GAME</span></footer>
    </main>
  );
}

function MenuButton({ title, detail, icon, onClick }: { title: string; detail: string; icon: string; onClick: () => void }) {
  return <button className="menu-item" onClick={onClick}><span>{icon}</span><b>{title}</b><small>{detail}</small><i>↗</i></button>;
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="color-field"><span>{label}</span><input type="color" value={value} onChange={(event) => onChange(event.target.value)} /></label>;
}

function FighterPortrait({ characterId, cosmetics, compact = false, large = false, displayName }: {
  characterId: string;
  cosmetics: Cosmetics;
  compact?: boolean;
  large?: boolean;
  displayName?: string;
}) {
  const character = CHARACTERS.find((item) => item.id === characterId) ?? CHARACTERS[0];
  return (
    <div className={`fighter-portrait ${compact ? "compact" : ""} ${large ? "large" : ""}`}>
      <div className="portrait-aura" style={{ background: `radial-gradient(ellipse, ${cosmetics.accent}55, transparent 70%)` }} />
      <div className="portrait-sprite" style={{ transform: `scaleY(${cosmetics.height})` }}>
        <div className="portrait-shadow" />
        <div className={`portrait-leg leg-left ${cosmetics.pantsStyle}`} style={{ background: cosmetics.pants }} />
        <div className={`portrait-leg leg-right ${cosmetics.pantsStyle}`} style={{ background: cosmetics.pants }} />
        <div className="portrait-shoe shoe-left" style={{ background: cosmetics.shoes }} />
        <div className="portrait-shoe shoe-right" style={{ background: cosmetics.shoes }} />
        <div className={`portrait-body ${cosmetics.outfitStyle}`} style={{ background: cosmetics.primary }}>
          <div className="portrait-belt" style={{ background: cosmetics.accent }} />
        </div>
        <div className="portrait-arm arm-left" style={{ background: cosmetics.primary }} />
        <div className="portrait-arm arm-right" style={{ background: cosmetics.primary }} />
        {cosmetics.gloves && <><div className="portrait-glove glove-left" style={{ background: cosmetics.accent }} /><div className="portrait-glove glove-right" style={{ background: cosmetics.accent }} /></>}
        <div className="portrait-face" style={{ background: cosmetics.skin }}>
          <div className={`portrait-hair ${cosmetics.hairStyle}`} style={{ background: cosmetics.hair }} />
          {cosmetics.headband && <div className="portrait-headband" style={{ background: cosmetics.accent }} />}
          {cosmetics.mask && <div className="portrait-mask" style={{ background: cosmetics.primary }} />}
        </div>
      </div>
      {!compact && <div className="portrait-caption"><b>{displayName || character.name}</b><span>{character.special}</span></div>}
    </div>
  );
}

export default App;
