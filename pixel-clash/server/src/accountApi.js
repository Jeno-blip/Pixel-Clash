import { Router } from "express";
import { randomUUID } from "node:crypto";
import { CHARACTERS } from "../../shared/combat.js";

const GAME_MODES = new Set(["pixel_clash", "pixel_reaction", "pixel_tank_battle", "pixel_imposter"]);
const CHARACTER_IDS = new Set(CHARACTERS.map((character) => character.id));
const INVITATION_CODE = /^(PX-\d{5}|PR-\d{5}|PI-\d{5}|TK-\d{5})$/;
const UUID = /^[\da-f]{8}-([\da-f]{4}-){3}[\da-f]{12}$/i;
const invitationAttempts = new Map();

function fail(response, error, status = 503) {
  console.error("Supabase account API request failed", error);
  response.status(status).json({ error: "The account service is temporarily unavailable." });
}

function objectBody(value) {
  return value && typeof value === "object" && !Array.isArray(value);
}

export function accountApi(service) {
  const router = Router();

  router.use(async (request, response, next) => {
    if (!service.enabled) {
      response.status(503).json({ error: "Account services are not configured on this server." });
      return;
    }
    const authorization = request.get("authorization") ?? "";
    const match = /^Bearer\s+(.+)$/i.exec(authorization);
    if (!match) {
      response.status(401).json({ error: "Sign in to use account services." });
      return;
    }
    try {
      request.accountUser = await service.verifyAccessToken(match[1]);
      next();
    } catch (error) {
      if (error?.status === 401 || error?.status === 403) {
        response.status(401).json({ error: "Your session is invalid or expired. Sign in again." });
        return;
      }
      fail(response, error);
    }
  });

  router.get("/me", async (request, response) => {
    const userId = request.accountUser.id;
    const [profile, settings, progress, statistics, achievements] = await Promise.all([
      service.client.from("profiles").select("id,username,display_name,character_id,cosmetics").eq("id", userId).single(),
      service.client.from("player_settings").select("settings").eq("user_id", userId).maybeSingle(),
      service.client.from("player_progress").select("xp,level").eq("user_id", userId).maybeSingle(),
      service.client.from("player_statistics").select("game_mode,matches_played,wins,losses,draws,kills,deaths").eq("user_id", userId),
      service.client.from("player_achievements").select("achievement_id,awarded_at,achievements(title,description)").eq("user_id", userId),
    ]);
    const error = profile.error ?? settings.error ?? progress.error ?? statistics.error ?? achievements.error;
    if (error) return fail(response, error);
    response.json({
      profile: profile.data,
      settings: settings.data?.settings ?? {},
      progress: progress.data ?? { xp: 0, level: 1 },
      statistics: statistics.data ?? [],
      achievements: achievements.data ?? [],
    });
  });

  router.patch("/me/profile", async (request, response) => {
    if (!objectBody(request.body)) return response.status(400).json({ error: "A profile object is required." });
    const { username, displayName, characterId, cosmetics } = request.body;
    const update = {};
    if (username !== undefined) {
      if (typeof username !== "string" || !/^[a-zA-Z0-9_]{3,24}$/.test(username)) {
        return response.status(400).json({ error: "Username must be 3-24 letters, numbers, or underscores." });
      }
      update.username = username;
    }
    if (displayName !== undefined) {
      if (typeof displayName !== "string" || displayName.trim().length < 3 || displayName.trim().length > 16 ||
          !/^[a-zA-Z0-9 _.-]+$/.test(displayName.trim())) {
        return response.status(400).json({ error: "Display name must be 3-16 letters, numbers, spaces, dots, underscores, or hyphens." });
      }
      update.display_name = displayName.trim();
    }
    if (characterId !== undefined) {
      if (typeof characterId !== "string" || !CHARACTER_IDS.has(characterId)) {
        return response.status(400).json({ error: "Character selection is invalid." });
      }
      update.character_id = characterId;
    }
    if (cosmetics !== undefined) {
      if (!objectBody(cosmetics) || JSON.stringify(cosmetics).length > 8_000) {
        return response.status(400).json({ error: "Cosmetics must be a small JSON object." });
      }
      update.cosmetics = cosmetics;
    }
    if (!Object.keys(update).length) return response.status(400).json({ error: "No supported profile fields were provided." });
    update.updated_at = new Date().toISOString();
    const { data, error } = await service.client.from("profiles").update(update)
      .eq("id", request.accountUser.id).select("id,username,display_name,character_id,cosmetics").single();
    if (error?.code === "23505") return response.status(409).json({ error: "That username is already in use." });
    if (error) return fail(response, error);
    response.json({ profile: data });
  });

  router.patch("/me/settings", async (request, response) => {
    if (!objectBody(request.body) || JSON.stringify(request.body).length > 8_000) {
      return response.status(400).json({ error: "Settings must be a small JSON object." });
    }
    const { data, error } = await service.client.from("player_settings").upsert({
      user_id: request.accountUser.id,
      settings: request.body,
      updated_at: new Date().toISOString(),
    }).select("settings").single();
    if (error) return fail(response, error);
    response.json({ settings: data.settings });
  });

  router.get("/me/matches", async (request, response) => {
    const limit = Math.max(1, Math.min(50, Number.parseInt(request.query.limit, 10) || 20));
    const offset = Math.max(0, Math.min(10_000, Number.parseInt(request.query.offset, 10) || 0));
    const { data, error } = await service.client.from("match_participants")
      .select("match_id,display_name,outcome,xp_earned,kills,deaths,created_at,matches(game_mode,room_code,started_at,ended_at)")
      .eq("user_id", request.accountUser.id)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) return fail(response, error);
    response.json({ matches: data ?? [] });
  });

  router.get("/leaderboard", async (request, response) => {
    const gameMode = request.query.gameMode;
    if (gameMode && !GAME_MODES.has(gameMode)) return response.status(400).json({ error: "Unsupported game mode." });
    const limit = Math.max(1, Math.min(50, Number.parseInt(request.query.limit, 10) || 20));
    if (gameMode) {
      const { data, error } = await service.client.from("player_statistics")
        .select("user_id,game_mode,matches_played,wins,losses,draws,kills,deaths,profiles(username,display_name)")
        .eq("game_mode", gameMode)
        .order("wins", { ascending: false })
        .order("matches_played", { ascending: false })
        .limit(limit);
      if (error) return fail(response, error);
      return response.json({ entries: data ?? [] });
    }
    const { data, error } = await service.client.from("player_progress")
      .select("user_id,xp,level,profiles(username,display_name)")
      .order("xp", { ascending: false })
      .limit(limit);
    if (error) return fail(response, error);
    response.json({ entries: data ?? [] });
  });

  router.get("/lobbies", async (_request, response) => {
    const freshness = new Date(Date.now() - 120_000).toISOString();
    const { data, error } = await service.client.from("lobby_rooms")
      .select("room_code,game_mode,room_name,player_count,max_players,room_status,updated_at")
      .eq("joinable", true).eq("has_password", false).gte("updated_at", freshness)
      .order("updated_at", { ascending: false }).limit(50);
    if (error) return fail(response, error);
    response.json({ rooms: data ?? [] });
  });

  router.get("/invitations", async (request, response) => {
    const { data, error } = await service.client.from("invitations")
      .select("id,sender_id,recipient_id,room_code,game_mode,status,created_at,expires_at,profiles!invitations_sender_id_fkey(username,display_name)")
      .eq("recipient_id", request.accountUser.id)
      .eq("status", "pending")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false }).limit(30);
    if (error) return fail(response, error);
    response.json({ invitations: data ?? [] });
  });

  router.post("/invitations", async (request, response) => {
    const userId = request.accountUser.id;
    const now = Date.now();
    const previous = invitationAttempts.get(userId) ?? [];
    const recent = previous.filter((stamp) => now - stamp < 60_000);
    if (recent.length >= 8) return response.status(429).json({ error: "Please wait before sending more invitations." });
    invitationAttempts.set(userId, [...recent, now]);

    const { recipientId, roomCode } = request.body ?? {};
    if (typeof recipientId !== "string" || !UUID.test(recipientId) || typeof roomCode !== "string" || !INVITATION_CODE.test(roomCode)) {
      return response.status(400).json({ error: "Choose a valid player and room." });
    }
    if (recipientId === userId) return response.status(400).json({ error: "You cannot invite yourself." });
    const freshness = new Date(Date.now() - 120_000).toISOString();
    const { data: room, error: roomError } = await service.client.from("lobby_rooms")
      .select("room_code,game_mode,host_user_id,joinable,has_password")
      .eq("room_code", roomCode).gt("updated_at", freshness).maybeSingle();
    if (roomError) return fail(response, roomError);
    if (!room || room.host_user_id !== userId || !room.joinable || room.has_password) {
      return response.status(404).json({ error: "That public lobby is no longer available to invite players to." });
    }
    const { data: recipient, error: recipientError } = await service.client.from("profiles")
      .select("id").eq("id", recipientId).maybeSingle();
    if (recipientError) return fail(response, recipientError);
    if (!recipient) return response.status(404).json({ error: "Player account not found." });
    const { data, error } = await service.client.from("invitations").insert({
      id: randomUUID(),
      sender_id: userId,
      recipient_id: recipientId,
      room_code: room.room_code,
      game_mode: room.game_mode,
    }).select("id,status,room_code,game_mode,expires_at").single();
    if (error) return fail(response, error);
    response.status(201).json({ invitation: data });
  });

  router.patch("/invitations/:id", async (request, response) => {
    if (!UUID.test(request.params.id) || !["accepted", "declined"].includes(request.body?.status)) {
      return response.status(400).json({ error: "Choose accept or decline for a valid invitation." });
    }
    const { data, error } = await service.client.from("invitations")
      .update({ status: request.body.status })
      .eq("id", request.params.id)
      .eq("recipient_id", request.accountUser.id)
      .eq("status", "pending")
      .gt("expires_at", new Date().toISOString())
      .select("id,status,room_code,game_mode,expires_at").maybeSingle();
    if (error) return fail(response, error);
    if (!data) return response.status(404).json({ error: "Invitation is no longer available." });
    response.json({ invitation: data });
  });

  return router;
}
