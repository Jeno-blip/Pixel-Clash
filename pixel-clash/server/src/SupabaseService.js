import { createClient } from "@supabase/supabase-js";

const GAME_MODES = new Set(["pixel_clash", "pixel_reaction", "pixel_tank_battle", "pixel_imposter"]);

function databaseMode(gameType) {
  if (gameType === "online") return "pixel_clash";
  if (gameType === "reaction" || gameType === "tank" || gameType === "imposter") {
    return `pixel_${gameType === "tank" ? "tank_battle" : gameType}`;
  }
  return GAME_MODES.has(gameType) ? gameType : null;
}

export function matchResult(room, gameType = "online") {
  const mode = databaseMode(gameType);
  if (!mode) throw new Error(`Unsupported match game type: ${gameType}`);
  const sourcePlayers = room.players ?? [];
  const gamePlayers = gameType === "online"
    ? room.match?.fighters ?? []
    : gameType === "tank"
      ? room.game?.tanks ?? []
      : room.game?.players ?? [];
  const winnerTeam = gameType === "online" ? room.match?.winnerTeam
    : gameType === "tank" ? room.game?.winnerTeam
      : null;
  const winnerPlayerId = gameType === "online" ? null
    : gameType === "imposter" ? null
      : room.game?.winnerPlayerId ?? null;
  const imposterWinner = gameType === "imposter" ? room.game?.winner : null;

  const participants = sourcePlayers.map((player) => {
    const gamePlayer = gamePlayers.find((entry) => entry.playerId === player.playerId);
    let outcome = "draw";
    if (gameType === "imposter" && (imposterWinner === "normal" || imposterWinner === "imposter")) {
      outcome = Boolean(gamePlayer?.isImposter) === (imposterWinner === "imposter") ? "win" : "loss";
    } else if (winnerTeam) {
      outcome = gamePlayer?.team === winnerTeam ? "win" : "loss";
    } else if (winnerPlayerId) {
      outcome = player.playerId === winnerPlayerId ? "win" : "loss";
    } else if (gameType === "online" && room.match?.winner !== null && room.match?.winner !== undefined) {
      outcome = player.seat === room.match.winner ? "win" : "loss";
    }

    return {
      player_id: player.playerId,
      user_id: player.userId ?? null,
      display_name: player.name,
      outcome,
      kills: Number.isInteger(gamePlayer?.kills) ? gamePlayer.kills : 0,
      deaths: Number.isInteger(gamePlayer?.deaths) ? gamePlayer.deaths : 0,
    };
  });

  return {
    matchId: room.matchId,
    gameMode: mode,
    roomCode: room.code,
    startedAt: new Date(room.matchStartedAt).toISOString(),
    endedAt: new Date(room.matchEndedAt ?? Date.now()).toISOString(),
    participants,
  };
}

export class SupabaseService {
  constructor(env = process.env) {
    const url = env.SUPABASE_URL?.trim();
    const secretKey = (env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
    if (Boolean(url) !== Boolean(secretKey)) {
      throw new Error("Set both SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY).");
    }
    this.enabled = Boolean(url && secretKey);
    this.client = this.enabled
      ? createClient(url, secretKey, {
        auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      })
      : null;
    this.lobbyCache = new Map();
    this.lobbyWrites = new Map();
  }

  async verifyAccessToken(accessToken) {
    if (!this.client) throw new Error("Supabase account service is not configured.");
    const { data, error } = await this.client.auth.getUser(accessToken);
    if (error) throw error;
    return data.user;
  }

  async recordMatch(result) {
    if (!this.client) return { recorded: false, disabled: true };
    if (!result.participants.some((participant) => participant.user_id)) return { recorded: false, guestsOnly: true };
    let lastError;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const { data, error } = await this.client.rpc("record_match_result", {
        p_match_id: result.matchId,
        p_game_mode: result.gameMode,
        p_room_code: result.roomCode,
        p_started_at: result.startedAt,
        p_ended_at: result.endedAt,
        p_participants: result.participants,
      });
      if (!error) return data;
      lastError = error;
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 250 * (2 ** attempt)));
    }
    throw lastError;
  }

  syncLobbyRoom(room) {
    if (!this.client) return Promise.resolve();
    const open = ["waiting", "lobby"].includes(room.status) &&
      !room.hasPassword &&
      room.players.length < room.maxPlayers;
    if (!open) return this.removeLobbyRoom(room.code);

    const row = {
      room_code: room.code,
      game_mode: databaseMode(room.gameType),
      room_name: room.roomName,
      host_user_id: room.hostUserId ?? null,
      player_count: room.players.length,
      max_players: room.maxPlayers,
      room_status: room.status,
      has_password: false,
      joinable: true,
      updated_at: new Date().toISOString(),
    };
    const fingerprint = JSON.stringify({ ...row, updated_at: undefined });
    const cached = this.lobbyCache.get(room.code);
    if (cached?.fingerprint === fingerprint && Date.now() - cached.updatedAt < 60_000) return Promise.resolve();
    this.lobbyCache.set(room.code, { fingerprint, updatedAt: Date.now() });
    return this.enqueueLobbyWrite(room.code, async () => {
      const { error } = await this.client.from("lobby_rooms").upsert(row);
      if (error) {
        if (this.lobbyCache.get(room.code)?.fingerprint === fingerprint) this.lobbyCache.delete(room.code);
        throw error;
      }
    });
  }

  removeLobbyRoom(roomCode) {
    if (!this.client || !this.lobbyCache.has(roomCode)) return Promise.resolve();
    this.lobbyCache.delete(roomCode);
    return this.enqueueLobbyWrite(roomCode, async () => {
      const { error } = await this.client.from("lobby_rooms").delete().eq("room_code", roomCode);
      if (error) throw error;
    });
  }

  enqueueLobbyWrite(roomCode, operation) {
    const previous = this.lobbyWrites.get(roomCode) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(operation);
    this.lobbyWrites.set(roomCode, next);
    void next.finally(() => {
      if (this.lobbyWrites.get(roomCode) === next) this.lobbyWrites.delete(roomCode);
    }).catch(() => {});
    return next;
  }
}
