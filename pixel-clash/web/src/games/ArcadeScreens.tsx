import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { applySoloTankShot, tankActionForCode, tankFireAllowed } from "../game/tankInput";

export type ArcadeGameType = "reaction" | "imposter" | "tank";
export type ArcadePlayer = {
  seat: number;
  playerId: string;
  name: string;
  isHost: boolean;
  ready: boolean;
  connected: boolean;
  eliminated: boolean;
  isAI?: boolean;
};
export type ArcadeRoom = {
  roomCode: string;
  roomName: string;
  gameType: ArcadeGameType;
  hostPlayerId: string;
  maxPlayers: number;
  settings: Record<string, string | number | boolean>;
  hasPassword: boolean;
  status: string;
  players: ArcadePlayer[];
};
export type ReactionGameState = {
  status: string;
  gameType: "reaction";
  rows: number;
  columns: number;
  cells: Array<{ ownerId: string | null; orbs: number }>;
  players: Array<{ playerId: string; name: string; connected: boolean; color: string; symbol: string; eliminated: boolean; hasPlaced: boolean; isAI?: boolean }>;
  turnPlayerId: string | null;
  turnDeadline: number;
  turnSeconds?: number;
  turnOrder?: string[];
  firstPlacementComplete: boolean;
  winnerPlayerId: string | null;
  selfPlayerId: string;
  revision: number;
  solo?: boolean;
  difficulty?: "EASY" | "NORMAL" | "HARD";
  humanVoteTarget?: string;
  reactionEvents?: Array<{ type: "place" | "explode" | "capture"; byPlayerId?: string; sourceIndex?: number; index: number; row: number; column: number; orbs?: number; capacity?: number }>;
  lastMove?: { byPlayerId: string; row: number; column: number; explosions: number };
  initialCells?: Array<{ ownerId: string | null; orbs: number }>;
};

function tankPointLocal(x: number, y: number, radius: number, obstacles: Array<{ x: number; y: number; width: number; height: number }>) {
  return obstacles.some((obstacle) =>
    x + radius > obstacle.x && x - radius < obstacle.x + obstacle.width &&
    y + radius > obstacle.y && y - radius < obstacle.y + obstacle.height);
}
export type TankGameState = {
  status: string;
  gameType: "tank";
  mode: "free" | "team" | "practice";
  mapId: string;
  friendlyFire: boolean;
  respawn: boolean;
  matchSeconds: number;
  endAt: number;
  obstacles: Array<{ x: number; y: number; width: number; height: number }>;
  tanks: Array<{ playerId: string; name: string; team: string; x: number; y: number; angle: number; turretAngle: number; hp: number; alive: boolean; kills: number; deaths: number; damageDealt: number; weapon: string }>;
  projectiles: Array<{ id: string; ownerId: string; team: string; weapon: string; x: number; y: number; radius: number; vx?: number; vy?: number; damage?: number }>;
  effects: Array<{ type: string; x: number; y: number; radius?: number; angle?: number; createdAt: number }>;
  killFeed: Array<{ attackerName: string; victimName: string }>;
  teamScore: { red: number; blue: number };
  winnerTeam: "red" | "blue" | null;
  winnerPlayerId: string | null;
  winnerName: string | null;
  revision: number;
  selfPlayerId: string;
  solo?: boolean;
  difficulty?: "EASY" | "NORMAL" | "HARD";
};
export type ImposterGameState = {
  status: string;
  gameType: "imposter";
  phase: string;
  round: number;
  maxRounds: number;
  category: string;
  players: Array<{ playerId: string; name: string; connected: boolean; eliminated: boolean; hasClue: boolean; isAI?: boolean }>;
  clues: Array<{ playerId: string; name: string; text: string; round: number }>;
  chat: Array<{ messageId: string; playerId: string; name: string; text: string; createdAt: number; round: number }>;
  clueTurnPlayerId: string | null;
  phaseDeadline: number;
  lastVotedOut: string | null;
  lastVotedWasImposter: boolean | null;
  winner: "normal" | "imposter" | null;
  revision: number;
  secretWord: string | null;
  selfPlayerId: string;
  selfIsImposter: boolean | null;
  voted: boolean;
  discussionSkipVotes: number;
  discussionSkipRequired: number;
  selfSkippedDiscussion: boolean;
  votingSkipVotes: number;
  votingSkipRequired: number;
  selfSkippedVoting: boolean;
  voteSkipped: boolean;
  voteCounts?: Record<string, number>;
  voteDetails?: Array<{ voterId: string; targetPlayerId: string }>;
  roles?: Array<{ playerId: string; isImposter: boolean; word: string }>;
  normalWord?: string;
  solo?: boolean;
  difficulty?: "EASY" | "NORMAL" | "HARD";
  humanVoteTarget?: string;
};

type ArcadeLobbyProps = {
  gameType: ArcadeGameType;
  initialMode?: "solo" | "online";
  initialRoomCode?: string;
  connected: boolean;
  room: ArcadeRoom | null;
  error: string;
  notice: string;
  playerId: string | null;
  onCreate: (options: { roomName: string; password: string; settings: Record<string, string | number | boolean> }) => void;
  onJoin: (code: string, password: string) => void;
  onReady: (ready: boolean) => void;
  onSettings: (settings: Record<string, string | number | boolean>) => void;
  onStart: () => void;
  onCopyCode: () => void;
  onCopyLink: () => void;
  onLeave: () => void;
  onBack: () => void;
  onStartSolo: (settings: Record<string, string | number | boolean>) => void;
};

const REACTION_SETTINGS: Record<string, string | number | boolean> = { maxPlayers: 12, boardSize: "auto", turnSeconds: 60 };
const IMPOSTER_SETTINGS: Record<string, string | number | boolean> = {
  maxPlayers: 10,
  imposters: 2,
  clueSeconds: 30,
  votingSeconds: 30,
  rounds: 5,
  category: "",
  filterProfanity: true,
};
const TANK_SETTINGS: Record<string, string | number | boolean> = {
  maxPlayers: 12,
  mode: "free",
  mapId: "desert",
  matchSeconds: 180,
  friendlyFire: false,
  respawn: false,
  respawnSeconds: 3,
};

export function ArcadeLobby({
  gameType, initialMode = "solo", initialRoomCode, connected, room, error, notice, playerId, onCreate, onJoin, onReady, onSettings, onStart, onCopyCode, onCopyLink, onLeave, onBack, onStartSolo,
}: ArcadeLobbyProps) {
  const isReaction = gameType === "reaction";
  const isTank = gameType === "tank";
  const minimumPlayers = isReaction || isTank ? 2 : 4;
  const [roomName, setRoomName] = useState(isReaction ? "Pixel Reaction Room" : isTank ? "Pixel Tank Arena" : "Pixel Imposter Room");
  const [password, setPassword] = useState("");
  const [joinCode, setJoinCode] = useState(initialRoomCode ?? new URLSearchParams(window.location.search).get("room")?.toUpperCase() ?? "");
  const [joinPassword, setJoinPassword] = useState("");
  const [settings, setSettings] = useState({ ...(isReaction ? REACTION_SETTINGS : isTank ? TANK_SETTINGS : IMPOSTER_SETTINGS) });
  const [playMode, setPlayMode] = useState<"solo" | "online">(initialMode);
  const mine = room?.players.find((player) => player.playerId === playerId);
  const everyoneReady = Boolean(room && room.players.length >= minimumPlayers && room.players.every((player) => player.ready && player.connected));
  const updateSetting = (key: string, value: string | number | boolean) => {
    const updated = { ...settings, [key]: value };
    setSettings(updated);
    onSettings({ [key]: value });
  };
  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onCreate({ roomName, password, settings });
  };
  const join = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onJoin(joinCode, joinPassword);
  };

  return (
    <section className="content-card arcade-lobby">
      <div className="section-label">{isReaction ? "TURN-BASED STRATEGY" : isTank ? "REAL-TIME TANK COMBAT" : "SOCIAL DEDUCTION"} · MULTIPLAYER</div>
      <h2>{isReaction ? "PIXEL REACTION" : isTank ? "PIXEL TANK BATTLE" : "PIXEL IMPOSTER"}</h2>
      <p className="muted">{isReaction
        ? "Take turns placing orbs, trigger chain reactions, and outlast every rival."
        : isTank
          ? "Move, aim, and battle in a real-time pixel-art tank arena."
          : "Give clues, discuss the secret word, and vote out the players who received a different word."}</p>
      <div className={`connection-line ${connected ? "connected" : ""}`}><span className="status-dot" />{connected ? "SERVER CONNECTED" : "CONNECTING TO MULTIPLAYER"}</div>
      {error && <p className="error-message" role="alert">{error}</p>}
      {notice && <p className="notice-message" role="status">{notice}</p>}
      {room ? (
        <div className="room-panel">
          <div className="room-heading">
            <div><span className="eyebrow">{room.players.length}/{room.maxPlayers} PLAYERS · {room.status.toUpperCase()}</span><h3>{room.roomName}</h3></div>
            <span className="room-map">{isReaction ? "CHAIN REACTION" : isTank ? `${String(room.settings.mode).toUpperCase()} · ${String(room.settings.mapId).toUpperCase()}` : `${room.settings.imposters} IMPOSTER(S) · ${room.settings.rounds} ROUNDS`}</span>
          </div>
          <div className="room-code-block">
            <span className="eyebrow">ROOM CODE</span><strong>{room.roomCode}</strong>
            <button className="small-button" onClick={onCopyCode}>COPY CODE</button>
            <button className="small-button" onClick={onCopyLink}>COPY INVITE LINK</button>
          </div>
          <div className="lobby-players">
            {room.players.map((player) => (
              <div className={`lobby-player arcade-player ${player.connected ? "" : "disconnected"}`} key={player.playerId}>
                <span className="arcade-seat">{String(player.seat + 1).padStart(2, "0")}</span>
                <div><b>{player.name}{player.isHost ? " · HOST" : ""}{player.playerId === playerId ? " · YOU" : ""}</b><span>{player.connected ? "CONNECTED" : "RECONNECTING"}</span></div>
                <strong className={player.ready ? "ready-word" : "not-ready"}>{player.ready ? "READY" : "NOT READY"}</strong>
              </div>
            ))}
            {room.players.length < room.maxPlayers && <div className="waiting-player">ROOM OPEN · {room.maxPlayers - room.players.length} OPEN SEATS</div>}
          </div>
          {room.status === "lobby" && mine?.isHost && (
            <div className="room-settings-panel">
              <span className="eyebrow">HOST GAME SETTINGS</span>
              {isReaction ? (
                <div className="arena-room-grid">
                  <label className="field-label">MAX PLAYERS
                    <select value={String(room.settings.maxPlayers)} onChange={(event) => updateSetting("maxPlayers", Number(event.target.value))}>
                      {[2, 4, 6, 8, 10, 12].map((count) => <option value={count} key={count}>{count} PLAYERS</option>)}
                    </select>
                  </label>
                  <label className="field-label">BOARD SIZE
                    <select value={String(room.settings.boardSize)} onChange={(event) => updateSetting("boardSize", event.target.value)}>
                      <option value="auto">AUTO</option><option value="small">SMALL</option><option value="medium">MEDIUM</option><option value="large">LARGE</option>
                    </select>
                  </label>
                  <label className="field-label">TURN TIMER
                    <select value={String(room.settings.turnSeconds)} onChange={(event) => updateSetting("turnSeconds", Number(event.target.value))}>
                      {[30, 45, 60, 90].map((seconds) => <option key={seconds} value={seconds}>{seconds} SECONDS</option>)}
                    </select>
                  </label>
                </div>
              ) : isTank ? (
                <div className="arena-room-grid">
                  <label className="field-label">MAX PLAYERS
                    <select value={String(room.settings.maxPlayers)} onChange={(event) => updateSetting("maxPlayers", Number(event.target.value))}>
                      {[2, 3, 4, 5, 6, 8, 10, 12].map((count) => <option value={count} key={count}>{count} PLAYERS</option>)}
                    </select>
                  </label>
                  <label className="field-label">MODE
                    <select value={String(room.settings.mode)} onChange={(event) => updateSetting("mode", event.target.value)}>
                      <option value="free">FREE FOR ALL</option><option value="team">TEAM DEATHMATCH</option><option value="practice">PRACTICE</option>
                    </select>
                  </label>
                  <label className="field-label">MAP
                    <select value={String(room.settings.mapId)} onChange={(event) => updateSetting("mapId", event.target.value)}>
                      {["desert", "neon", "forest", "snow", "volcanic"].map((map) => <option value={map} key={map}>{map.toUpperCase()}</option>)}
                    </select>
                  </label>
                  <label className="field-label">MATCH TIME
                    <select value={String(room.settings.matchSeconds)} onChange={(event) => updateSetting("matchSeconds", Number(event.target.value))}>
                      {[60, 120, 180, 300].map((seconds) => <option value={seconds} key={seconds}>{seconds / 60} MINUTES</option>)}
                    </select>
                  </label>
                  <label className="check-field"><input type="checkbox" checked={Boolean(room.settings.friendlyFire)} onChange={(event) => updateSetting("friendlyFire", event.target.checked)} /> FRIENDLY FIRE</label>
                  <label className="check-field"><input type="checkbox" checked={Boolean(room.settings.respawn)} onChange={(event) => updateSetting("respawn", event.target.checked)} /> RESPAWN</label>
                </div>
              ) : (
                <div className="arena-room-grid">
                  <label className="field-label">MAX PLAYERS
                    <select value={String(room.settings.maxPlayers)} onChange={(event) => updateSetting("maxPlayers", Number(event.target.value))}>
                      {[4, 5, 6, 7, 8, 9, 10, 11, 12].map((count) => <option value={count} key={count}>{count} PLAYERS</option>)}
                    </select>
                  </label>
                  <label className="field-label">IMPOSTERS
                    <select value={String(room.settings.imposters)} onChange={(event) => updateSetting("imposters", Number(event.target.value))}>
                      {[1, 2].map((count) => <option value={count} key={count} disabled={count === 2 && Number(room.settings.maxPlayers) < 7}>{count} IMPOSTER{count > 1 ? "S" : ""}</option>)}
                    </select>
                  </label>
                  <label className="field-label">CLUE TIMER
                    <select value={String(room.settings.clueSeconds)} onChange={(event) => updateSetting("clueSeconds", Number(event.target.value))}>
                      {[15, 20, 30, 45].map((seconds) => <option key={seconds} value={seconds}>{seconds} SECONDS</option>)}
                    </select>
                  </label>
                  <label className="field-label">VOTING TIMER
                    <select value={String(room.settings.votingSeconds)} onChange={(event) => updateSetting("votingSeconds", Number(event.target.value))}>
                      {[15, 30, 45, 60].map((seconds) => <option key={seconds} value={seconds}>{seconds} SECONDS</option>)}
                    </select>
                  </label>
                  <label className="field-label">ROUND LIMIT
                    <select value={String(room.settings.rounds)} onChange={(event) => updateSetting("rounds", Number(event.target.value))}>
                      {[3, 4, 5, 6, 8, 10].map((count) => <option value={count} key={count}>{count} ROUNDS</option>)}
                    </select>
                  </label>
                  <label className="field-label">WORD CATEGORY
                    <select value={String(room.settings.category)} onChange={(event) => updateSetting("category", event.target.value)}>
                      <option value="">RANDOM</option>
                      {["Food", "Animals", "Technology", "Places", "Nature", "Entertainment", "Everyday Objects"].map((category) => <option value={category} key={category}>{category.toUpperCase()}</option>)}
                    </select>
                  </label>
                  <label className="check-field"><input type="checkbox" checked={Boolean(room.settings.filterProfanity)} onChange={(event) => updateSetting("filterProfanity", event.target.checked)} /> FILTER PROFANITY IN CHAT</label>
                </div>
              )}
              {room.hasPassword && <p className="muted">This room is private. Share the password with invited players.</p>}
            </div>
          )}
          {room.status === "lobby" && (
            <div className="lobby-actions">
              <button className="primary-button" disabled={!mine || !connected} onClick={() => onReady(!mine?.ready)}>{mine?.ready ? "CANCEL READY" : "READY"}</button>
              {mine?.isHost && <button className="secondary-button" disabled={!everyoneReady} onClick={onStart}>START MATCH</button>}
              {!mine?.isHost && <span className="muted">{room.players.length < minimumPlayers ? `Waiting for ${minimumPlayers - room.players.length} more player(s).` : "Waiting for the host to start."}</span>}
            </div>
          )}
          {room.status !== "lobby" && <div className="countdown-message">{room.status === "finished" ? "MATCH COMPLETE" : "MATCH IN PROGRESS"}</div>}
          <button className="text-button" onClick={onLeave}>LEAVE ROOM</button>
        </div>
      ) : (
        <div className="arcade-room-forms">
          <div className="arcade-mode-select">
            <button className={playMode === "solo" ? "primary-button" : "secondary-button"} onClick={() => setPlayMode("solo")}>PLAY SOLO VS AI</button>
            <button className={playMode === "online" ? "primary-button" : "secondary-button"} onClick={() => setPlayMode("online")}>PLAY MULTIPLAYER</button>
          </div>
          {playMode === "solo" ? (
            <div className="arcade-form">
              <span className="eyebrow">SOLO VS AI CONFIGURATION</span>
              {isReaction ? (
                <div className="arena-room-grid">
                  <label className="field-label">AI OPPONENTS
                    <select value={settings.aiCount as number ?? 1} onChange={(event) => setSettings({ ...settings, aiCount: Number(event.target.value) })}>
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((count) => <option value={count} key={count}>{count} AI</option>)}
                    </select>
                  </label>
                  <label className="field-label">DIFFICULTY
                    <select value={settings.difficulty as string ?? "NORMAL"} onChange={(event) => setSettings({ ...settings, difficulty: event.target.value })}>
                      <option value="EASY">EASY</option><option value="NORMAL">NORMAL</option><option value="HARD">HARD</option>
                    </select>
                  </label>
                  <label className="field-label">BOARD SIZE
                    <select value={settings.boardSize as string ?? "auto"} onChange={(event) => setSettings({ ...settings, boardSize: event.target.value })}>
                      <option value="auto">AUTO</option><option value="small">SMALL</option><option value="medium">MEDIUM</option><option value="large">LARGE</option>
                    </select>
                  </label>
                  <label className="field-label">TURN TIMER
                    <select value={settings.turnSeconds as number ?? 60} onChange={(event) => setSettings({ ...settings, turnSeconds: Number(event.target.value) })}>
                      {[30, 45, 60, 90].map((seconds) => <option value={seconds} key={seconds}>{seconds} SECONDS</option>)}
                    </select>
                  </label>
                </div>
              ) : isTank ? (
                <div className="arena-room-grid">
                  <label className="field-label">AI TANKS
                    <select value={settings.aiCount as number ?? 3} onChange={(event) => setSettings({ ...settings, aiCount: Number(event.target.value) })}>
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((count) => <option value={count} key={count}>{count} AI</option>)}
                    </select>
                  </label>
                  <label className="field-label">DIFFICULTY
                    <select value={settings.difficulty as string ?? "NORMAL"} onChange={(event) => setSettings({ ...settings, difficulty: event.target.value })}>
                      <option value="EASY">EASY</option><option value="NORMAL">NORMAL</option><option value="HARD">HARD</option>
                    </select>
                  </label>
                  <label className="field-label">MAP
                    <select value={settings.mapId as string ?? "desert"} onChange={(event) => setSettings({ ...settings, mapId: event.target.value })}>
                      {["desert", "neon", "forest", "snow", "volcanic"].map((map) => <option value={map} key={map}>{map.toUpperCase()}</option>)}
                    </select>
                  </label>
                  <label className="field-label">MATCH TIME
                    <select value={settings.matchSeconds as number ?? 180} onChange={(event) => setSettings({ ...settings, matchSeconds: Number(event.target.value) })}>
                      {[60, 120, 180, 300].map((seconds) => <option value={seconds} key={seconds}>{seconds / 60} MINUTES</option>)}
                    </select>
                  </label>
                  <label className="field-label">MODE
                    <select value={settings.mode as string ?? "free"} onChange={(event) => setSettings({ ...settings, mode: event.target.value })}>
                      <option value="free">FREE FOR ALL</option><option value="practice">PRACTICE</option>
                    </select>
                  </label>
                </div>
              ) : (
                <div className="arena-room-grid">
                  <label className="field-label">AI PLAYERS
                    <select value={settings.aiCount as number ?? 3} onChange={(event) => setSettings({ ...settings, aiCount: Number(event.target.value) })}>
                      {[3, 5, 7, 9, 11].map((count) => <option value={count} key={count}>{count} AI</option>)}
                    </select>
                  </label>
                  <label className="field-label">DIFFICULTY
                    <select value={settings.difficulty as string ?? "NORMAL"} onChange={(event) => setSettings({ ...settings, difficulty: event.target.value })}>
                      <option value="EASY">EASY</option><option value="NORMAL">NORMAL</option><option value="HARD">HARD</option>
                    </select>
                  </label>
                  <label className="field-label">IMPOSTERS
                    <select value={settings.imposters as number ?? 1} onChange={(event) => setSettings({ ...settings, imposters: Number(event.target.value) })}>
                      <option value={1}>1 IMPOSTER</option><option value={2}>2 IMPOSTERS</option>
                    </select>
                  </label>
                </div>
              )}
              <button className="primary-button" onClick={() => onStartSolo(settings)}>START SOLO VS AI</button>
            </div>
          ) : (
          <>
          <form className="arcade-form" onSubmit={create}>
            <span className="eyebrow">CREATE A ROOM</span>
            <label className="field-label">ROOM NAME<input value={roomName} maxLength={32} onChange={(event) => setRoomName(event.target.value)} /></label>
            <label className="field-label">ROOM PASSWORD · OPTIONAL<input type="password" maxLength={64} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
            {isReaction ? (
              <div className="arena-room-grid">
                <label className="field-label">MAX PLAYERS
                  <select value={settings.maxPlayers as number} onChange={(event) => setSettings({ ...settings, maxPlayers: Number(event.target.value) })}>
                    {[2, 4, 6, 8, 10, 12].map((count) => <option value={count} key={count}>{count} PLAYERS</option>)}
                  </select>
                </label>
                <label className="field-label">BOARD SIZE
                  <select value={settings.boardSize as string} onChange={(event) => setSettings({ ...settings, boardSize: event.target.value })}>
                    <option value="auto">AUTO</option><option value="small">SMALL</option><option value="medium">MEDIUM</option><option value="large">LARGE</option>
                  </select>
                </label>
                <label className="field-label">TURN TIMER
                  <select value={settings.turnSeconds as number} onChange={(event) => setSettings({ ...settings, turnSeconds: Number(event.target.value) })}>
                    {[30, 45, 60, 90].map((seconds) => <option key={seconds} value={seconds}>{seconds} SECONDS</option>)}
                  </select>
                </label>
              </div>
            ) : isTank ? (
              <div className="arena-room-grid">
                <label className="field-label">MAX PLAYERS
                  <select value={settings.maxPlayers as number} onChange={(event) => setSettings({ ...settings, maxPlayers: Number(event.target.value) })}>
                    {[2, 3, 4, 5, 6, 8, 10, 12].map((count) => <option value={count} key={count}>{count} PLAYERS</option>)}
                  </select>
                </label>
                <label className="field-label">MODE
                  <select value={settings.mode as string} onChange={(event) => setSettings({ ...settings, mode: event.target.value })}>
                    <option value="free">FREE FOR ALL</option><option value="team">TEAM DEATHMATCH</option><option value="practice">PRACTICE</option>
                  </select>
                </label>
                <label className="field-label">MAP
                  <select value={settings.mapId as string} onChange={(event) => setSettings({ ...settings, mapId: event.target.value })}>
                    {["desert", "neon", "forest", "snow", "volcanic"].map((map) => <option value={map} key={map}>{map.toUpperCase()}</option>)}
                  </select>
                </label>
                <label className="field-label">MATCH TIME
                  <select value={settings.matchSeconds as number} onChange={(event) => setSettings({ ...settings, matchSeconds: Number(event.target.value) })}>
                    {[60, 120, 180, 300].map((seconds) => <option value={seconds} key={seconds}>{seconds / 60} MINUTES</option>)}
                  </select>
                </label>
                <label className="check-field"><input type="checkbox" checked={Boolean(settings.friendlyFire)} onChange={(event) => setSettings({ ...settings, friendlyFire: event.target.checked })} /> FRIENDLY FIRE</label>
                <label className="check-field"><input type="checkbox" checked={Boolean(settings.respawn)} onChange={(event) => setSettings({ ...settings, respawn: event.target.checked })} /> RESPAWN</label>
              </div>
            ) : (
              <div className="arena-room-grid">
                <label className="field-label">MAX PLAYERS
                  <select value={settings.maxPlayers as number} onChange={(event) => setSettings({ ...settings, maxPlayers: Number(event.target.value) })}>
                    {[4, 5, 6, 7, 8, 9, 10, 11, 12].map((count) => <option value={count} key={count}>{count} PLAYERS</option>)}
                  </select>
                </label>
                <label className="field-label">IMPOSTERS
                  <select value={settings.imposters as number} onChange={(event) => setSettings({ ...settings, imposters: Number(event.target.value) })}>
                    <option value={1}>1 IMPOSTER</option><option value={2} disabled={(settings.maxPlayers as number) < 7}>2 IMPOSTERS</option>
                  </select>
                </label>
                <label className="field-label">CLUE TIMER
                  <select value={settings.clueSeconds as number} onChange={(event) => setSettings({ ...settings, clueSeconds: Number(event.target.value) })}>
                    {[15, 20, 30, 45].map((seconds) => <option key={seconds} value={seconds}>{seconds} SECONDS</option>)}
                  </select>
                </label>
                <label className="field-label">VOTING TIMER
                  <select value={settings.votingSeconds as number} onChange={(event) => setSettings({ ...settings, votingSeconds: Number(event.target.value) })}>
                    {[15, 30, 45, 60].map((seconds) => <option key={seconds} value={seconds}>{seconds} SECONDS</option>)}
                  </select>
                </label>
                <label className="field-label">ROUND LIMIT
                  <select value={settings.rounds as number} onChange={(event) => setSettings({ ...settings, rounds: Number(event.target.value) })}>
                    {[3, 4, 5, 6, 8, 10].map((count) => <option value={count} key={count}>{count} ROUNDS</option>)}
                  </select>
                </label>
                <label className="field-label">WORD CATEGORY
                  <select value={settings.category as string} onChange={(event) => setSettings({ ...settings, category: event.target.value })}>
                    <option value="">RANDOM</option>
                    {["Food", "Animals", "Technology", "Places", "Nature", "Entertainment", "Everyday Objects"].map((category) => <option value={category} key={category}>{category.toUpperCase()}</option>)}
                  </select>
                </label>
                <label className="check-field"><input type="checkbox" checked={Boolean(settings.filterProfanity)} onChange={(event) => setSettings({ ...settings, filterProfanity: event.target.checked })} /> FILTER PROFANITY IN CHAT</label>
              </div>
            )}
            <button className="primary-button" type="submit" disabled={!connected}>CREATE ROOM</button>
          </form>
          <form className="arcade-form join-card" onSubmit={join}>
            <span className="eyebrow">JOIN A ROOM</span>
            <label className="field-label">INVITE CODE<input value={joinCode} maxLength={8} placeholder={isReaction ? "PR-72841" : "PI-72841"} onChange={(event) => setJoinCode(event.target.value.toUpperCase())} /></label>
            <label className="field-label">PASSWORD · IF REQUIRED<input type="password" maxLength={64} value={joinPassword} onChange={(event) => setJoinPassword(event.target.value)} /></label>
            <button className="secondary-button" type="submit" disabled={!connected}>JOIN ROOM</button>
          </form>
          </>
          )}
        </div>
      )}
      <button className="back-button" onClick={room ? onLeave : onBack}>{room ? "← LEAVE ROOM" : "← GAME LIBRARY"}</button>
    </section>
  );
}

type ArcadeMatchProps = {
  room: ArcadeRoom;
  state: ReactionGameState | ImposterGameState | TankGameState | null;
  error: string;
  onReactionMove: (row: number, column: number) => void;
  onTankInput: (input: Record<string, number | boolean | null>) => void;
  onTankShoot: (aimAngle: number, weapon: string) => void;
  onClue: (text: string) => void;
  onVote: (playerId: string) => void;
  onChat: (text: string) => void;
  onSkipDiscussion: () => void;
  onSkipVoting: () => void;
  onReport: (playerId: string) => void;
  onLeave: () => void;
  onRestart: () => void;
  onBackToLobby: () => void;
};

export function ArcadeMatch({ room, state, error, onReactionMove, onTankInput, onTankShoot, onClue, onVote, onChat, onSkipDiscussion, onSkipVoting, onReport, onLeave, onRestart, onBackToLobby }: ArcadeMatchProps) {
  if (!state) return <section className="content-card arcade-match"><div className="game-loading">SYNCING AUTHORITATIVE MATCH STATE…</div></section>;
  if (state.gameType === "reaction") return <ReactionMatch room={room} state={state} error={error} onMove={onReactionMove} onLeave={onLeave} />;
  if (state.gameType === "tank") return <TankMatch room={room} state={state} error={error} onInput={onTankInput} onShoot={onTankShoot} onLeave={onLeave} onRestart={onRestart} />;
  return <ImposterMatch room={room} state={state} error={error} onClue={onClue} onVote={onVote} onChat={onChat} onSkipDiscussion={onSkipDiscussion} onSkipVoting={onSkipVoting} onReport={onReport} onLeave={onLeave} onBackToLobby={onBackToLobby} />;
}

function ReactionMatch({ room, state, error, onMove, onLeave }: {
  room: ArcadeRoom;
  state: ReactionGameState;
  error: string;
  onMove: (row: number, column: number) => void;
  onLeave: () => void;
}) {
  const [now, setNow] = useState(Date.now());
  const [reactionEventIndex, setReactionEventIndex] = useState(-1);
  const [displayCells, setDisplayCells] = useState(state.cells);
  const [travellingOrbs, setTravellingOrbs] = useState<Array<{ id: string; sourceIndex: number; destinationIndex: number; color: string }>>([]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!state.reactionEvents?.length) {
      setReactionEventIndex(-1);
      setDisplayCells(state.cells);
      setTravellingOrbs([]);
      return;
    }
    const events = state.reactionEvents;
    let cancelled = false;
    const timers: number[] = [];
    const schedule = (callback: () => void, delay: number) => {
      const timer = window.setTimeout(callback, delay);
      timers.push(timer);
    };
    setDisplayCells(state.initialCells?.map((cell) => ({ ...cell })) ?? state.cells.map((cell) => ({ ...cell })));
    let stageDelay = 0;
    events.forEach((event, eventIndex) => {
      schedule(() => {
        if (cancelled) return;
        setReactionEventIndex(eventIndex);
        const player = state.players.find((entry) => entry.playerId === event.byPlayerId);
        if (event.type === "place") {
          setDisplayCells((cells) => cells.map((cell, index) => index === event.index
            ? { ownerId: event.byPlayerId ?? cell.ownerId, orbs: cell.orbs + 1 }
            : cell));
        } else if (event.type === "explode") {
          setDisplayCells((cells) => cells.map((cell, index) => index === event.index
            ? { ownerId: cell.orbs - (event.capacity ?? 0) === 0 ? null : event.byPlayerId ?? cell.ownerId, orbs: Math.max(0, cell.orbs - (event.capacity ?? 0)) }
            : cell));
        } else if (event.type === "capture") {
          const sourceIndex = event.sourceIndex ?? event.index;
          const orbId = `${state.revision}-${eventIndex}-${event.index}`;
          setTravellingOrbs((orbs) => [...orbs, { id: orbId, sourceIndex, destinationIndex: event.index, color: player?.color ?? "#66d8ee" }]);
          schedule(() => {
            if (cancelled) return;
            setTravellingOrbs((orbs) => orbs.filter((orb) => orb.id !== orbId));
            setDisplayCells((cells) => cells.map((cell, index) => index === event.index
              ? { ownerId: event.byPlayerId ?? player?.playerId ?? cell.ownerId, orbs: (cell.orbs ?? 0) + 1 }
              : cell));
          }, 180);
        }
      }, stageDelay);
      stageDelay += event.type === "capture" ? 260 : event.type === "explode" ? 180 : 100;
    });
    schedule(() => {
      if (cancelled) return;
        setReactionEventIndex(-1);
      setTravellingOrbs([]);
      setDisplayCells(state.cells);
    }, stageDelay + 220);
    return () => {
      cancelled = true;
      timers.forEach((timer) => window.clearTimeout(timer));
      setTravellingOrbs([]);
    };
  }, [state.revision, state.reactionEvents]);
  useEffect(() => {
    if (!state.solo || state.status !== "playing") return;
    const current = state.players.find((player) => player.playerId === state.turnPlayerId);
    if (!current?.isAI) return;
    const timer = window.setTimeout(() => {
      const legal: Array<{ row: number; column: number; score: number }> = [];
      for (let row = 0; row < state.rows; row += 1) {
        for (let column = 0; column < state.columns; column += 1) {
          const index = row * state.columns + column;
          const cell = state.cells[index];
          if (cell.ownerId && cell.ownerId !== current.playerId) continue;
          let neighbors = 0;
          if (row > 0) neighbors += 1;
          if (row < state.rows - 1) neighbors += 1;
          if (column > 0) neighbors += 1;
          if (column < state.columns - 1) neighbors += 1;
          const after = cell.orbs + 1;
          const enemyNeighbors = [
            row > 0 ? state.cells[(row - 1) * state.columns + column] : null,
            row < state.rows - 1 ? state.cells[(row + 1) * state.columns + column] : null,
            column > 0 ? state.cells[row * state.columns + column - 1] : null,
            column < state.columns - 1 ? state.cells[row * state.columns + column + 1] : null,
          ].filter((neighbor) => neighbor && neighbor.ownerId && neighbor.ownerId !== current.playerId).length;
          const score = after >= neighbors ? neighbors * 25 + enemyNeighbors * 10 : enemyNeighbors * 4 + neighbors;
          legal.push({ row, column, score });
        }
      }
      if (!legal.length) return;
      const difficulty = state.difficulty ?? "NORMAL";
      const choice = difficulty === "EASY"
        ? legal[Math.floor(Math.random() * legal.length)]
        : difficulty === "HARD"
          ? [...legal].sort((a, b) => b.score - a.score)[0]
          : [...legal].sort((a, b) => b.score - a.score)[Math.floor(Math.random() * Math.min(3, legal.length))];
      onMove(choice.row, choice.column);
    }, state.difficulty === "EASY" ? 900 : state.difficulty === "HARD" ? 420 : 650);
    return () => window.clearTimeout(timer);
  }, [state, onMove]);
  const isMyTurn = state.turnPlayerId === state.selfPlayerId && state.status === "playing";
  const remaining = Math.max(0, Math.ceil((state.turnDeadline - now) / 1000));
  const currentPlayer = state.players.find((player) => player.playerId === state.turnPlayerId);
  const winningPlayer = state.players.find((player) => player.playerId === state.winnerPlayerId);
  return (
    <section className="content-card arcade-match">
      <div className="game-toolbar">
        <div><span className="section-label">PIXEL REACTION · {state.rows} × {state.columns}</span><span className="connection-indicator">{isMyTurn ? `YOUR TURN · ${remaining}S` : `${currentPlayer?.name ?? "MATCH"} · ${remaining}S`}</span></div>
        <button className="small-button" onClick={onLeave}>LEAVE MATCH</button>
      </div>
      {error && <p className="error-message" role="alert">{error}</p>}
      <div className="reaction-scoreboard">
        {state.players.map((player) => (
          <div className={`reaction-player ${player.playerId === state.turnPlayerId ? "active" : ""} ${player.eliminated ? "eliminated" : ""}`} key={player.playerId} style={{ "--player-color": player.color } as CSSProperties}>
            <span className="reaction-symbol">{player.symbol}</span><b>{player.name}</b>
            <small>{player.eliminated ? "OUT" : player.playerId === state.selfPlayerId ? "YOU" : player.connected ? "IN" : "OFFLINE"}</small>
          </div>
        ))}
      </div>
      <p className="muted">{state.firstPlacementComplete ? "Own territory, build orbs, and trigger chain reactions to take cells." : "Opening turns: every player must place at least one orb before eliminations begin."}</p>
      <div className="reaction-board-scroll">
        <div className="reaction-board" style={{ gridTemplateColumns: `repeat(${state.columns}, minmax(27px, 1fr))`, minWidth: `${state.columns * 31}px` }}>
          {travellingOrbs.map((orb) => {
            const sourceRow = Math.floor(orb.sourceIndex / state.columns);
            const sourceColumn = orb.sourceIndex % state.columns;
            const destinationRow = Math.floor(orb.destinationIndex / state.columns);
            const destinationColumn = orb.destinationIndex % state.columns;
            const dx = ((destinationColumn - sourceColumn) / state.columns) * 100;
            const dy = ((destinationRow - sourceRow) / state.rows) * 100;
            return (
              <i
                aria-hidden="true"
                className="reaction-travel-orb"
                key={orb.id}
                style={{
                  "--orb-x": `${sourceColumn * (100 / state.columns) + (100 / state.columns) / 2}%`,
                  "--orb-y": `${sourceRow * (100 / state.rows) + (100 / state.rows) / 2}%`,
                  "--orb-dx": `${dx}%`,
                  "--orb-dy": `${dy}%`,
                  "--travel-color": orb.color,
                } as CSSProperties}
              />
            );
          })}
          {displayCells.map((cell, index) => {
            const row = Math.floor(index / state.columns);
            const column = index % state.columns;
            const owner = state.players.find((player) => player.playerId === cell.ownerId);
            const disabled = !isMyTurn || Boolean(cell.ownerId && cell.ownerId !== state.selfPlayerId);
            const activeEvent = reactionEventIndex >= 0 ? state.reactionEvents?.[reactionEventIndex] : undefined;
            const eventClass = activeEvent?.index === index
              ? activeEvent.type === "explode" ? " reaction-explode" : activeEvent.type === "capture" ? " reaction-capture" : " reaction-place"
              : "";
            return (
              <button
                type="button"
                key={`${row}-${column}`}
                className={`reaction-cell ${cell.orbs ? "occupied" : ""} ${disabled ? "locked" : ""}${eventClass}`}
                style={owner ? { "--cell-color": owner.color } as CSSProperties : undefined}
                onClick={() => onMove(row, column)}
                disabled={disabled}
                aria-label={`Row ${row + 1}, column ${column + 1}${owner ? `, ${owner.name}, ${cell.orbs} orbs` : ", empty"}`}
              >
                {cell.orbs > 0 && <span className={`reaction-orbs orb-count-${Math.min(cell.orbs, 4)}`}>{Array.from({ length: Math.min(cell.orbs, 4) }, (_, orb) => <i key={orb} />)}</span>}
              </button>
            );
          })}
        </div>
      </div>
      {state.status === "finished" && <div className="arcade-result"><span className="eyebrow">MATCH COMPLETE</span><h3>{winningPlayer ? `${winningPlayer.name} WINS` : "MATCH DRAWN"}</h3><button className="primary-button" onClick={onLeave}>RETURN TO GAME LIBRARY</button></div>}
    </section>
  );
}

function TankMatch({ room, state: incomingState, error, onInput, onShoot, onLeave, onRestart }: {
  room: ArcadeRoom;
  state: TankGameState;
  error: string;
  onInput: (input: Record<string, number | boolean | null>) => void;
  onShoot: (aimAngle: number, weapon: string) => void;
  onLeave: () => void;
  onRestart: () => void;
}) {
  const [state, setState] = useState(incomingState);
  const matchKeyRef = useRef(incomingState.solo
    ? `solo:${incomingState.endAt}:${incomingState.mapId}`
    : `online:${incomingState.revision}`);
  useEffect(() => {
    if (!incomingState.solo) {
      setState(incomingState);
      return;
    }
    const nextMatchKey = `solo:${incomingState.endAt}:${incomingState.mapId}`;
    if (matchKeyRef.current !== nextMatchKey) {
      matchKeyRef.current = nextMatchKey;
      setState(incomingState);
    }
  }, [incomingState]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const keysRef = useRef(new Set<string>());
  const aimRef = useRef(0);
  const weaponRef = useRef("cannon");
  const seqRef = useRef(0);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const lastFireAtRef = useRef(0);
  const [restartConfirm, setRestartConfirm] = useState(false);
  const restartConfirmRef = useRef(false);
  const matchActiveRef = useRef(state.status === "playing");
  const onShootRef = useRef(onShoot);
  const onRestartRef = useRef(onRestart);
  useEffect(() => { onShootRef.current = onShoot; }, [onShoot]);
  useEffect(() => { onRestartRef.current = onRestart; }, [onRestart]);
  useEffect(() => { pausedRef.current = paused; }, [paused]);
  useEffect(() => { restartConfirmRef.current = restartConfirm; }, [restartConfirm]);
  useEffect(() => { matchActiveRef.current = state.status === "playing"; }, [state.status]);
  useEffect(() => {
    canvasRef.current?.focus();
    if (document.activeElement instanceof HTMLElement && document.activeElement !== canvasRef.current) {
      document.activeElement.blur();
      canvasRef.current?.focus();
    }
    const clearHeldKeys = () => keysRef.current.clear();
    const down = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      const action = tankActionForCode(event.code);
      if (action) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      if (action === "pause") {
        if (!event.repeat) setPaused((value) => !value);
        return;
      }
      if (action === "restart") {
        if (!event.repeat) {
          setRestartConfirm(true);
        }
        return;
      }
      if (action === "forward") keysRef.current.add("w");
      if (action === "backward") keysRef.current.add("s");
      if (action === "tankLeft") keysRef.current.add("a");
      if (action === "tankRight") keysRef.current.add("d");
      if (action === "turretLeft") keysRef.current.add("arrowleft");
      if (action === "turretRight") keysRef.current.add("arrowright");
      if (action === "boost") keysRef.current.add("shift");
      if (event.key === "1") weaponRef.current = "cannon";
      if (event.key === "2") weaponRef.current = "rapid";
      if (event.key === "3") weaponRef.current = "heavy";
      if (event.key === "4") weaponRef.current = "explosive";
      if (action === "fire" && !pausedRef.current) {
        if (restartConfirmRef.current || !matchActiveRef.current) return;
        if (event.repeat) return;
        const now = Date.now();
        if (tankFireAllowed(lastFireAtRef.current, now, weaponRef.current)) {
          lastFireAtRef.current = now;
          if (state.solo) {
            setState((current) => applySoloTankShot(current, aimRef.current, weaponRef.current));
          } else {
            onShootRef.current(aimRef.current, weaponRef.current);
          }
        }
      }
    };
    const up = (event: KeyboardEvent) => {
      const action = tankActionForCode(event.code);
      if (action) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      if (action === "forward") keysRef.current.delete("w");
      if (action === "backward") keysRef.current.delete("s");
      if (action === "tankLeft") keysRef.current.delete("a");
      if (action === "tankRight") keysRef.current.delete("d");
      if (action === "turretLeft") keysRef.current.delete("arrowleft");
      if (action === "turretRight") keysRef.current.delete("arrowright");
      if (action === "boost") keysRef.current.delete("shift");
    };
    document.addEventListener("keydown", down, true);
    document.addEventListener("keyup", up, true);
    window.addEventListener("blur", clearHeldKeys);
    document.addEventListener("visibilitychange", clearHeldKeys);
    return () => {
      document.removeEventListener("keydown", down, true);
      document.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", clearHeldKeys);
      document.removeEventListener("visibilitychange", clearHeldKeys);
      clearHeldKeys();
    };
  }, []);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (pausedRef.current) return;
      const keys = keysRef.current;
      seqRef.current += 1;
      if (keys.has("arrowleft")) aimRef.current -= 0.07;
      if (keys.has("arrowright")) aimRef.current += 0.07;
      if (keys.has("arrowup")) aimRef.current -= 0.025;
      if (keys.has("arrowdown")) aimRef.current += 0.025;
      const input = {
        forward: (keys.has("w") ? 1 : 0) - (keys.has("s") ? 1 : 0),
        turn: (keys.has("d") ? 1 : 0) - (keys.has("a") ? 1 : 0),
        aimAngle: aimRef.current,
        shoot: false,
        secondary: false,
        boost: keys.has("shift"),
        seq: seqRef.current,
      };
      onInput(input);
      if (state.solo) {
        setState((current) => {
          if (current.status !== "playing") return current;
          const tanks = current.tanks.map((tank) => ({ ...tank }));
          const self = tanks.find((tank) => tank.playerId === current.selfPlayerId);
          if (!self?.alive) return current;
          self.angle += Number(input.turn) * 0.105;
          self.turretAngle = Number(input.aimAngle);
          const speed = input.boost ? 13 : 8;
          const distance = Number(input.forward) * speed;
          const nextX = Math.max(24, Math.min(1176, self.x + Math.cos(self.angle) * distance));
          const nextY = Math.max(24, Math.min(676, self.y + Math.sin(self.angle) * distance));
          const blocked = current.obstacles.some((obstacle) =>
            nextX + 22 > obstacle.x && nextX - 22 < obstacle.x + obstacle.width &&
            nextY + 22 > obstacle.y && nextY - 22 < obstacle.y + obstacle.height);
          if (!blocked) {
            self.x = nextX;
            self.y = nextY;
          }
          return { ...current, tanks, revision: current.revision + 1 };
        });
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [onInput]);
  useEffect(() => {
    if (!state.solo) return;
    let shootClock = 0;
    const timer = window.setInterval(() => {
      if (pausedRef.current) return;
      shootClock += 100;
      setState((current) => {
        if (current.status !== "playing") return current;
        const now = Date.now();
        if (now >= current.endAt) {
          const ranked = [...current.tanks].sort((a, b) => b.kills - a.kills);
          return { ...current, status: "finished", winnerPlayerId: ranked[0]?.playerId ?? null, winnerName: ranked[0]?.name ?? null, revision: current.revision + 1 };
        }
        const tanks = current.tanks.map((tank) => ({ ...tank }));
        const projectiles = current.projectiles.map((projectile) => ({ ...projectile }));
        for (const projectile of projectiles) {
          if (projectile.vx !== undefined) projectile.x += projectile.vx * 0.1;
          if (projectile.vy !== undefined) projectile.y += projectile.vy * 0.1;
        }
        for (const tank of tanks) {
          if (!tank.alive || !tank.name.startsWith("BOT_")) continue;
          const target = tanks.find((candidate) => candidate.alive && candidate.playerId !== tank.playerId && !candidate.name.startsWith("BOT_"))
            ?? tanks.find((candidate) => candidate.alive && candidate.playerId !== tank.playerId);
          if (!target) continue;
          const dx = target.x - tank.x;
          const dy = target.y - tank.y;
          const distance = Math.hypot(dx, dy);
          const aim = Math.atan2(dy, dx);
          const accuracy = current.difficulty === "HARD" ? 0.08 : current.difficulty === "NORMAL" ? 0.18 : 0.32;
          tank.turretAngle = aim + (Math.random() - 0.5) * accuracy;
          tank.angle = distance > 260 ? aim : aim + Math.PI;
          const moveDistance = current.difficulty === "EASY" ? 3 : current.difficulty === "HARD" ? 7 : 5;
          const direction = distance > 260 ? 1 : distance < 150 ? -1 : 0;
          const nextX = Math.max(24, Math.min(1176, tank.x + Math.cos(tank.angle) * moveDistance * direction));
          const nextY = Math.max(24, Math.min(676, tank.y + Math.sin(tank.angle) * moveDistance * direction));
          const blocked = current.obstacles.some((obstacle) =>
            nextX + 22 > obstacle.x && nextX - 22 < obstacle.x + obstacle.width &&
            nextY + 22 > obstacle.y && nextY - 22 < obstacle.y + obstacle.height);
          if (!blocked) {
            tank.x = nextX;
            tank.y = nextY;
          }
          const shotDelay = current.difficulty === "EASY" ? 1400 : current.difficulty === "NORMAL" ? 900 : 650;
          if (shootClock >= shotDelay && distance < 650) {
            const speed = current.difficulty === "HARD" ? 540 : 470;
            projectiles.push({
              id: `ai-${tank.playerId}-${now}-${Math.random()}`,
              ownerId: tank.playerId,
              team: "none",
              weapon: "cannon",
              x: tank.x + Math.cos(tank.turretAngle) * 31,
              y: tank.y + Math.sin(tank.turretAngle) * 31,
              radius: 4,
              vx: Math.cos(tank.turretAngle) * speed,
              vy: Math.sin(tank.turretAngle) * speed,
              damage: 20,
            });
          }
        }
        if (shootClock >= 1400) shootClock = 0;
        const survivingProjectiles = projectiles.filter((projectile) => projectile.x > 0 && projectile.x < 1200 && projectile.y > 0 && projectile.y < 700);
        for (const projectile of [...survivingProjectiles]) {
          if (tankPointLocal(projectile.x, projectile.y, projectile.radius, current.obstacles)) {
            survivingProjectiles.splice(survivingProjectiles.indexOf(projectile), 1);
          }
          for (const target of tanks) {
            if (!target.alive || target.playerId === projectile.ownerId) continue;
            if (Math.hypot(target.x - projectile.x, target.y - projectile.y) <= 29) {
              target.hp = Math.max(0, target.hp - (projectile.damage ?? 20));
              if (target.hp === 0) {
                target.alive = false;
                target.deaths += 1;
                const attacker = tanks.find((tank) => tank.playerId === projectile.ownerId);
                if (attacker) attacker.kills += 1;
              }
              survivingProjectiles.splice(survivingProjectiles.indexOf(projectile), 1);
              break;
            }
          }
        }
        const aliveCount = tanks.filter((tank) => tank.alive).length;
        if (current.mode === "free" && aliveCount <= 1) {
          const winner = tanks.find((tank) => tank.alive);
          return { ...current, tanks, projectiles: survivingProjectiles, status: "finished", winnerPlayerId: winner?.playerId ?? null, winnerName: winner?.name ?? null, revision: current.revision + 1 };
        }
        return { ...current, tanks, projectiles: survivingProjectiles, revision: current.revision + 1 };
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [state.solo]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const draw = () => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      const mapColors: Record<string, string> = { desert: "#c79b62", neon: "#19243a", forest: "#4d7044", snow: "#dce8ef", volcanic: "#5a3a32" };
      context.fillStyle = mapColors[state.mapId] ?? mapColors.desert;
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.strokeStyle = "rgba(255,255,255,.12)";
      context.lineWidth = 1;
      for (let x = 0; x < canvas.width; x += 50) { context.beginPath(); context.moveTo(x, 0); context.lineTo(x, canvas.height); context.stroke(); }
      for (let y = 0; y < canvas.height; y += 50) { context.beginPath(); context.moveTo(0, y); context.lineTo(canvas.width, y); context.stroke(); }
      for (const obstacle of state.obstacles) {
        context.fillStyle = state.mapId === "neon" ? "#26385a" : state.mapId === "snow" ? "#91aabd" : "#6f5d49";
        context.fillRect(obstacle.x, obstacle.y, obstacle.width, obstacle.height);
        context.strokeStyle = "rgba(255,255,255,.22)";
        context.strokeRect(obstacle.x, obstacle.y, obstacle.width, obstacle.height);
      }
      for (const projectile of state.projectiles) {
        context.beginPath();
        context.fillStyle = projectile.weapon === "explosive" ? "#ff914d" : projectile.weapon === "rapid" ? "#66d8ee" : "#ffd166";
        context.arc(projectile.x, projectile.y, projectile.radius, 0, Math.PI * 2);
        context.fill();
      }
      for (const tank of state.tanks) {
        if (!tank.alive) continue;
        const teamColor = tank.team === "red" ? "#f45b69" : tank.team === "blue" ? "#42c8e8" : tank.playerId === state.selfPlayerId ? "#ffd166" : "#9b7dea";
        context.save();
        context.translate(tank.x, tank.y);
        context.rotate(tank.angle);
        context.fillStyle = "#26303d";
        context.fillRect(-24, -18, 48, 36);
        context.fillStyle = teamColor;
        context.fillRect(-18, -14, 36, 28);
        context.strokeStyle = "#101523";
        context.strokeRect(-18, -14, 36, 28);
        context.restore();
        context.save();
        context.translate(tank.x, tank.y);
        context.rotate(tank.turretAngle);
        context.fillStyle = teamColor;
        context.fillRect(0, -5, 34, 10);
        context.beginPath();
        context.arc(0, 0, 11, 0, Math.PI * 2);
        context.fill();
        context.restore();
        context.fillStyle = "#101523";
        context.fillRect(tank.x - 24, tank.y - 34, 48, 5);
        context.fillStyle = "#55d69e";
        context.fillRect(tank.x - 24, tank.y - 34, 48 * tank.hp / 100, 5);
        context.textAlign = "center";
        context.fillStyle = "#ffffff";
        context.font = "11px monospace";
        context.fillText(tank.name, tank.x, tank.y - 40);
      }
    };
    let frame = 0;
    frame = window.requestAnimationFrame(function animate() {
      draw();
      frame = window.requestAnimationFrame(animate);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [state]);
  const remaining = Math.max(0, Math.ceil((state.endAt - Date.now()) / 1000));
  const selfTank = state.tanks.find((tank) => tank.playerId === state.selfPlayerId);
  const shoot = () => {
    if (pausedRef.current || restartConfirmRef.current || !matchActiveRef.current) return;
    const now = Date.now();
    if (!tankFireAllowed(lastFireAtRef.current, now, weaponRef.current)) return;
    lastFireAtRef.current = now;
    if (state.solo) {
      setState((current) => applySoloTankShot(current, aimRef.current, weaponRef.current));
    } else {
      onShootRef.current(aimRef.current, weaponRef.current);
    }
  };
  return (
    <section className="content-card arcade-match tank-match">
      <div className="game-toolbar">
        <div><span className="section-label">PIXEL TANK BATTLE · {state.mapId.toUpperCase()}</span><span className="connection-indicator">{remaining}s · {state.mode.toUpperCase()}</span></div>
        <button className="small-button" onClick={onLeave}>LEAVE MATCH</button>
      </div>
      {error && <p className="error-message" role="alert">{error}</p>}
      <div className="tank-hud">
        <div><b>{selfTank?.name ?? "TANK"}</b><span>HP {selfTank?.hp ?? 0}</span></div>
        <div><b>{weaponRef.current.toUpperCase()}</b><span>K {selfTank?.kills ?? 0} · D {selfTank?.deaths ?? 0}</span></div>
        {state.mode === "team" && <div><b>RED {state.teamScore.red}</b><b>BLUE {state.teamScore.blue}</b></div>}
      </div>
      <canvas
        ref={canvasRef}
        className="tank-canvas"
        width={1200}
        height={700}
        tabIndex={0}
        onPointerDown={(event) => event.currentTarget.focus()}
      />
      <div className="tank-action-row">
        <button type="button" tabIndex={-1} className="primary-button" onClick={shoot}>FIRE</button>
        <button type="button" tabIndex={-1} className="secondary-button" onClick={() => setPaused((value) => !value)}>{paused ? "RESUME" : "PAUSE"}</button>
        <button type="button" tabIndex={-1} className="secondary-button" onClick={() => setRestartConfirm(true)}>RESTART</button>
      </div>
      {paused && <div className="tank-pause"><span className="eyebrow">MATCH PAUSED</span><button type="button" className="primary-button" onClick={() => setPaused(false)}>RESUME</button></div>}
      {restartConfirm && (
        <div className="tank-pause tank-restart-confirm" role="dialog" aria-modal="true" aria-label="Restart match confirmation">
          <span className="eyebrow">RESTART MATCH?</span>
          <div>
            <button type="button" tabIndex={-1} className="secondary-button" onClick={() => setRestartConfirm(false)}>CANCEL</button>
            <button type="button" tabIndex={-1} className="primary-button" onClick={() => {
              setRestartConfirm(false);
              onRestartRef.current();
            }}>RESTART</button>
          </div>
        </div>
      )}
      <div className="tank-controls">W/S MOVE · A/D ROTATE TANK · LEFT/RIGHT ROTATE TURRET · SPACE FIRE · R RESTART · 1-4 WEAPON · SHIFT BOOST · ESC PAUSE</div>
      {state.status === "finished" && <div className="arcade-result"><span className="eyebrow">MATCH COMPLETE</span><h3>{state.winnerName ?? (state.winnerTeam ? `${state.winnerTeam.toUpperCase()} TEAM WINS` : "MATCH DRAW")}</h3><button className="primary-button" onClick={onLeave}>RETURN TO GAME LIBRARY</button></div>}
    </section>
  );
}

function ImposterMatch({ room, state, error, onClue, onVote, onChat, onSkipDiscussion, onSkipVoting, onReport, onLeave, onBackToLobby }: {
  room: ArcadeRoom;
  state: ImposterGameState;
  error: string;
  onClue: (text: string) => void;
  onVote: (playerId: string) => void;
  onChat: (text: string) => void;
  onSkipDiscussion: () => void;
  onSkipVoting: () => void;
  onReport: (playerId: string) => void;
  onLeave: () => void;
  onBackToLobby: () => void;
}) {
  const [clue, setClue] = useState("");
  const [message, setMessage] = useState("");
  const [muted, setMuted] = useState<string[]>([]);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);
  const remaining = Math.max(0, Math.ceil((state.phaseDeadline - now) / 1000));
  const currentPlayer = state.players.find((player) => player.playerId === state.clueTurnPlayerId);
  const canGiveClue = state.phase === "clues" && state.clueTurnPlayerId === state.selfPlayerId;
  const me = state.players.find((player) => player.playerId === state.selfPlayerId);
  const submitClue = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onClue(clue);
    setClue("");
  };
  const submitChat = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onChat(message);
    setMessage("");
  };
  const winnerTitle = state.winner === "normal" ? "NORMAL PLAYERS WIN" : state.winner === "imposter" ? "IMPOSTERS WIN" : null;
  const votedPlayer = state.players.find((player) => player.playerId === state.lastVotedOut);
  const phaseStatus = state.phase === "discussion"
    ? `DISCUSSION · ${state.discussionSkipVotes}/${state.discussionSkipRequired} SKIPS`
    : `${state.phase.toUpperCase()} · ${remaining > 0 ? `${remaining}S` : "WAITING"}`;
  return (
    <section className="content-card arcade-match imposter-match">
      <div className="game-toolbar">
        <div><span className="section-label">PIXEL IMPOSTER · ROUND {state.round}/{state.maxRounds}</span><span className="connection-indicator">{phaseStatus}</span></div>
        <button className="small-button" onClick={onLeave}>LEAVE MATCH</button>
      </div>
      {error && <p className="error-message" role="alert">{error}</p>}
      {state.phase !== "finished" && (state.selfIsImposter || state.secretWord) && (
        <div className={`secret-word-card ${state.selfIsImposter ? "secret-imposter" : ""}`}>
          <span className="eyebrow">{state.selfIsImposter ? "YOUR ROLE · CATEGORY CLUE" : `YOUR SECRET WORD · ${state.category.toUpperCase()}`}</span>
          <strong>{state.selfIsImposter ? state.category : state.secretWord}</strong>
          <small>{state.selfIsImposter ? "You are the imposter. You have no secret word; use the category to blend in." : "Give clues without saying the word."}</small>
        </div>
      )}
      <div className="imposter-layout">
        <div className="imposter-main-panel">
          <div className="imposter-phase-heading">
            <span className="eyebrow">{state.phase === "reveal" ? "MEMORIZE YOUR WORD" : state.phase === "clues" ? `CLUE TURN · ${currentPlayer?.name ?? "COMPLETE"}` : state.phase === "discussion" ? "OPEN DISCUSSION" : state.phase === "voting" ? "CAST YOUR VOTE" : "ROUND RESULTS"}</span>
            <h3>{state.phase === "reveal" ? "Keep it secret." : state.phase === "clues" ? "Give a subtle clue." : state.phase === "discussion" ? "Who sounds suspicious?" : state.phase === "voting" ? "Who is the imposter?" : winnerTitle ?? (votedPlayer ? `${votedPlayer.name} was voted out` : "The vote was tied")}</h3>
          </div>
          {state.phase === "clues" && (
            <div>
              <div className="clue-history">
                {state.clues.length ? state.clues.map((entry, index) => <div className="clue-entry" key={`${entry.playerId}-${index}`}><b>{entry.name} · ROUND {entry.round}</b><span>{entry.text}</span></div>) : <p className="muted">No clues yet. Clues are visible to everyone once submitted.</p>}
              </div>
              {canGiveClue && !me?.hasClue && <form className="arcade-chat-form" onSubmit={submitClue}><input value={clue} maxLength={100} minLength={2} placeholder="Give a short clue…" onChange={(event) => setClue(event.target.value)} /><button className="primary-button">SUBMIT CLUE</button></form>}
              {!canGiveClue && <p className="muted">{currentPlayer ? `Waiting for ${currentPlayer.name} to submit a clue…` : "All clues are in."}</p>}
            </div>
          )}
          {state.phase === "discussion" && (
            <div className="imposter-chat">
              <p className="muted">{state.round <= 2 ? "No elimination vote in Rounds 1–2. Everyone can vote to continue to the next round." : "Discussion has no timer. Everyone can vote to skip to the normal vote."}</p>
              <button
                className="secondary-button"
                disabled={state.selfSkippedDiscussion || Boolean(me?.eliminated)}
                onClick={onSkipDiscussion}
              >
                {state.selfSkippedDiscussion ? "WAITING FOR OTHER PLAYERS" : state.round <= 2 ? "VOTE TO CONTINUE" : "VOTE TO SKIP DISCUSSION"}
              </button>
              <div className="chat-log">
                {state.chat.filter((entry) => !muted.includes(entry.playerId)).map((entry) => (
                  <div className="chat-message" key={entry.messageId}><b>{entry.name} · R{entry.round}</b><span>{entry.text}</span>{entry.playerId !== state.selfPlayerId && <button title="Mute player" onClick={() => setMuted((current) => [...current, entry.playerId])}>MUTE</button>}</div>
                ))}
                {!state.chat.some((entry) => !muted.includes(entry.playerId)) && <p className="muted">Discuss the clues here. Avoid typing secret words into chat.</p>}
              </div>
              <form className="arcade-chat-form" onSubmit={submitChat}><input value={message} maxLength={240} placeholder="Message everyone…" onChange={(event) => setMessage(event.target.value)} /><button className="primary-button">SEND</button></form>
            </div>
          )}
          {state.phase === "voting" && (
            <div className="vote-grid">
              {state.round >= 3 && state.players.filter((player) => !player.eliminated && player.playerId !== state.selfPlayerId).map((player) => (
                <button className="vote-player" key={player.playerId} disabled={state.voted} onClick={() => onVote(player.playerId)}><span>{player.name}</span><small>{state.voted ? "VOTE LOCKED" : "VOTE OUT"}</small></button>
              ))}
              {state.voted && <p className="notice-message">Your vote is locked. Everyone can see your choice.</p>}
              {state.voteDetails && (
                <div className="imposter-live-votes" aria-live="polite">
                  <span className="eyebrow">LIVE VOTES · {state.voteDetails.length}/{state.players.filter((player) => !player.eliminated && player.connected).length}</span>
                  {state.voteDetails.length
                    ? state.voteDetails.map((vote) => (
                      <div key={vote.voterId}>
                        <span>{state.players.find((player) => player.playerId === vote.voterId)?.name ?? "Unknown"}</span>
                        <b>→ {state.players.find((player) => player.playerId === vote.targetPlayerId)?.name ?? "Unknown"}</b>
                      </div>
                    ))
                    : <p className="muted">No votes have been cast yet.</p>}
                </div>
              )}
            </div>
          )}
          {state.phase === "results" && (
            <div className="vote-results">
              {votedPlayer && state.lastVotedWasImposter ? (
                <div className="imposter-found-effect" role="status" aria-live="polite">
                  <span className="eyebrow">IMPOSTER FOUND</span>
                  <strong>{votedPlayer.name}</strong>
                  <span>WAS THE IMPOSTER</span>
                </div>
              ) : state.voteSkipped ? (
                <p>Voting was skipped this round. Nobody was eliminated.</p>
              ) : (
                <p>{votedPlayer ? `${votedPlayer.name} was not an imposter.` : "The vote was tied; nobody was eliminated."}</p>
              )}
              {state.voteCounts && Object.entries(state.voteCounts).map(([id, count]) => <div key={id}><span>{state.players.find((player) => player.playerId === id)?.name ?? "Unknown"}</span><b>{count} vote{count === 1 ? "" : "s"}</b></div>)}
              {state.voteDetails?.length ? <p className="muted">{state.voteDetails.map((vote) => `${state.players.find((player) => player.playerId === vote.voterId)?.name ?? "Unknown"} → ${state.players.find((player) => player.playerId === vote.targetPlayerId)?.name ?? "Unknown"}`).join(" · ")}</p> : null}
              {winnerTitle && <h3 className="winner-announcement">{winnerTitle}</h3>}
            </div>
          )}
          {state.status === "finished" && (
            <div className="final-roles">
              <h3>{winnerTitle}</h3>
              <p className="muted">Roles are now revealed. Imposters receive the category, not a secret word.</p>
              {state.roles?.map((role) => <div key={role.playerId}><span>{state.players.find((player) => player.playerId === role.playerId)?.name}</span><b>{role.isImposter ? "IMPOSTER" : "NORMAL"} · {role.word}</b></div>)}
              {room.hostPlayerId === state.selfPlayerId
                ? <button className="primary-button" onClick={onBackToLobby}>RETURN TO GAME LOBBY</button>
                : <p className="muted">Waiting for the host to open the lobby again.</p>}
              <button className="secondary-button" onClick={onLeave}>RETURN TO GAME LIBRARY</button>
            </div>
          )}
          <div className="imposter-clues-compact">
            {state.phase !== "clues" && state.clues.map((entry, index) => <div className="clue-entry" key={`${entry.playerId}-${index}`}><b>{entry.name} · ROUND {entry.round}</b><span>{entry.text}</span></div>)}
          </div>
        </div>
        <aside className="imposter-player-panel">
          <span className="eyebrow">PLAYERS · {state.players.filter((player) => !player.eliminated).length} ACTIVE</span>
          {state.players.map((player) => (
            <div className={`imposter-player ${player.eliminated ? "eliminated" : ""}`} key={player.playerId}>
              <span className="player-presence" />
              <div><b>{player.name}{player.playerId === state.selfPlayerId ? " · YOU" : ""}</b><small>{player.eliminated ? "SPECTATING" : player.hasClue && state.phase === "clues" ? "CLUE GIVEN" : player.connected ? "ACTIVE" : "OFFLINE"}</small></div>
              {state.phase === "discussion" && player.playerId !== state.selfPlayerId && !player.eliminated && <button onClick={() => onReport(player.playerId)} title={`Report ${player.name}`}>REPORT</button>}
            </div>
          ))}
          <section className="imposter-history-panel">
            <span className="eyebrow">DISCUSSION HISTORY</span>
            <div className="imposter-history-chat" aria-live="polite">
              {state.chat.filter((entry) => !muted.includes(entry.playerId)).map((entry) => (
                <p key={entry.messageId}><b>R{entry.round} · {entry.name}</b><span>{entry.text}</span></p>
              ))}
              {!state.chat.some((entry) => !muted.includes(entry.playerId)) && <p className="muted">No discussion messages yet.</p>}
            </div>
          </section>
          {state.phase === "voting" && state.round >= 3 && (
            <div className="imposter-voting-skip">
              <p className="muted">Everyone active must agree. Skipping ends voting with no elimination.</p>
              <button
                className="secondary-button"
                disabled={state.selfSkippedVoting || state.voted || Boolean(me?.eliminated)}
                onClick={onSkipVoting}
              >
                {state.selfSkippedVoting
                  ? `WAITING · ${state.votingSkipVotes}/${state.votingSkipRequired}`
                  : `SKIP VOTING · ${state.votingSkipVotes}/${state.votingSkipRequired}`}
              </button>
            </div>
          )}
          <p className="muted imposter-rules-note">Normals win by eliminating all imposters. Imposters win by reaching parity or surviving the round limit.</p>
        </aside>
      </div>
      <button className="back-button" onClick={onLeave}>← LEAVE MATCH</button>
    </section>
  );
}
