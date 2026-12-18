import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { accountRequest } from "./accountApi";
import { supabase, supabaseConfigError } from "./supabase";

export type LocalProfile = {
  displayName: string;
  characterId: string;
  cosmetics: object;
  savedCharacters: unknown[];
  dropDownKey: string;
  difficulty: string;
  quality: string;
  audioSettings: object;
  cameraZoom: string;
  cameraMode: string;
};
type AccountProfile = {
  id: string;
  username: string;
  display_name: string;
  character_id: string;
  cosmetics: Record<string, unknown>;
};
export type AccountPayload = {
  profile: AccountProfile;
  settings: Record<string, unknown>;
  progress: { xp: number; level: number };
  statistics: Array<{ game_mode: string; matches_played: number; wins: number; losses: number; draws: number; kills: number; deaths: number }>;
  achievements: Array<{ achievement_id: string; awarded_at: string; achievements?: { title?: string; description?: string } }>;
};
type LeaderboardEntry = {
  user_id: string;
  xp?: number;
  level?: number;
  wins?: number;
  matches_played?: number;
  profiles?: { username?: string; display_name?: string } | null;
  player_progress?: { xp?: number; level?: number } | null;
};
type LobbyEntry = { room_code: string; game_mode: string; room_name: string; player_count: number; max_players: number };
type Invitation = {
  id: string;
  room_code: string;
  game_mode: string;
  expires_at: string;
  profiles?: { username?: string; display_name?: string } | null;
};
type HistoryEntry = {
  match_id: string;
  outcome: string;
  xp_earned: number;
  matches?: { game_mode: string; room_code: string; ended_at: string };
};
type OnlinePlayer = { userId: string; displayName: string };

function readOnlinePlayers(value: Record<string, unknown[]>): OnlinePlayer[] {
  const players = new Map<string, OnlinePlayer>();
  for (const entry of Object.values(value).flat()) {
    if (!entry || typeof entry !== "object") continue;
    const presence = entry as Record<string, unknown>;
    if (typeof presence.userId === "string" && typeof presence.displayName === "string") {
      players.set(presence.userId, { userId: presence.userId, displayName: presence.displayName });
    }
  }
  return [...players.values()];
}

function gameLabel(gameMode: string) {
  return ({
    pixel_clash: "PIXEL CLASH",
    pixel_reaction: "PIXEL REACTION",
    pixel_tank_battle: "PIXEL TANK BATTLE",
    pixel_imposter: "PIXEL IMPOSTER",
  } as Record<string, string>)[gameMode] ?? gameMode.replace(/_/g, " ").toUpperCase();
}

export function AccountDashboard({
  visible,
  session,
  profile,
  activeRoomCode,
  onAccountLoaded,
  onJoinRoom,
}: {
  visible: boolean;
  session: Session | null;
  profile: LocalProfile;
  activeRoomCode: string | null;
  onAccountLoaded: (account: AccountPayload) => void;
  onJoinRoom: (gameMode: string, roomCode: string) => void;
}) {
  const [account, setAccount] = useState<AccountPayload | null>(null);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [lobbies, setLobbies] = useState<LobbyEntry[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [onlinePlayers, setOnlinePlayers] = useState<OnlinePlayer[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [leaderboardMode, setLeaderboardMode] = useState("");

  const refresh = useCallback(async (currentSession: Session, isCurrent: () => boolean = () => true) => {
    const [accountData, historyData, leaderboardData, lobbyData, invitationData] = await Promise.all([
      accountRequest<AccountPayload>(currentSession, "/me"),
      accountRequest<{ matches: HistoryEntry[] }>(currentSession, "/me/matches"),
      accountRequest<{ entries: LeaderboardEntry[] }>(currentSession, `/leaderboard${leaderboardMode ? `?gameMode=${leaderboardMode}` : ""}`),
      accountRequest<{ rooms: LobbyEntry[] }>(currentSession, "/lobbies"),
      accountRequest<{ invitations: Invitation[] }>(currentSession, "/invitations"),
    ]);
    if (!isCurrent()) return;
    setAccount(accountData);
    setUsername(accountData.profile.username);
    setDisplayName(accountData.profile.display_name);
    setHistory(historyData.matches);
    setLeaderboard(leaderboardData.entries);
    setLobbies(lobbyData.rooms);
    setInvitations(invitationData.invitations);
    onAccountLoaded(accountData);
    setError("");
  }, [leaderboardMode, onAccountLoaded]);

  useEffect(() => {
    const client = supabase;
    if (!session || !client) {
      setAccount(null);
      setOnlinePlayers([]);
      return;
    }
    let active = true;
    const reportRefreshError = (reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Could not load account data.");
    };
    let refreshTimer: number | undefined;
    const channels: Array<ReturnType<typeof client.channel>> = [];
    const updateAccount = () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        void refresh(session, () => active).catch(reportRefreshError);
      }, 250);
    };
    void refresh(session, () => active).catch(reportRefreshError);
    const configureRealtime = async () => {
      await client.realtime.setAuth(session.access_token);
      if (!active) return;

      const presence = client.channel("presence:global", {
        config: { private: true, presence: { key: session.user.id } },
      });
      channels.push(presence);
      presence.on("presence", { event: "sync" }, () => {
        setOnlinePlayers(readOnlinePlayers(presence.presenceState()));
      });
      presence.subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          try {
            const trackStatus = await presence.track({
              userId: session.user.id,
              displayName: account?.profile.display_name ?? profile.displayName ?? "Player",
            });
            if (trackStatus !== "ok") reportRefreshError(new Error("Could not publish online presence."));
          } catch (trackError) {
            reportRefreshError(trackError);
          }
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          reportRefreshError(new Error("Realtime presence is unavailable."));
        }
      });

      const userUpdates = client.channel(`user:${session.user.id}`, { config: { private: true } });
      channels.push(userUpdates);
      userUpdates
        .on("postgres_changes", { event: "*", schema: "public", table: "invitations", filter: `recipient_id=eq.${session.user.id}` }, updateAccount)
        .on("postgres_changes", { event: "*", schema: "public", table: "player_progress", filter: `user_id=eq.${session.user.id}` }, updateAccount)
        .on("postgres_changes", { event: "*", schema: "public", table: "player_achievements", filter: `user_id=eq.${session.user.id}` }, updateAccount)
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reportRefreshError(new Error("Account notifications are unavailable."));
        });

      const lobbyUpdates = client.channel("lobby:public", { config: { private: true } });
      channels.push(lobbyUpdates);
      lobbyUpdates
        .on("postgres_changes", { event: "*", schema: "public", table: "lobby_rooms" }, updateAccount)
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reportRefreshError(new Error("Lobby updates are unavailable."));
        });

      const leaderboardUpdates = client.channel("leaderboard:public", { config: { private: true } });
      channels.push(leaderboardUpdates);
      leaderboardUpdates
        .on("broadcast", { event: "leaderboard:changed" }, updateAccount)
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reportRefreshError(new Error("Leaderboard updates are unavailable."));
        });
    };
    void configureRealtime().catch(reportRefreshError);

    return () => {
      active = false;
      window.clearTimeout(refreshTimer);
      for (const channel of channels) void client.removeChannel(channel);
    };
  }, [session, refresh, account?.profile.display_name, profile.displayName]);

  const signIn = async () => {
    if (!supabase) return;
    setBusy(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin },
      });
      if (signInError) setError(signInError.message);
    } catch (signInError) {
      setError(signInError instanceof Error ? signInError.message : "Could not start Google sign-in.");
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    if (!supabase) return;
    setBusy(true);
    try {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) setError(signOutError.message);
      else {
        setNotice("Signed out. Guest play and this device's local profile remain available.");
        setAccount(null);
      }
    } catch (signOutError) {
      setError(signOutError instanceof Error ? signOutError.message : "Could not sign out.");
    } finally {
      setBusy(false);
    }
  };

  const saveAccount = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (!session) return;
    if (displayName.trim().length < 3 || displayName.trim().length > 16 ||
        !/^[a-zA-Z0-9 _.-]+$/.test(displayName.trim())) {
      setError("Display name must be 3-16 letters, numbers, spaces, dots, underscores, or hyphens.");
      return;
    }
    setBusy(true);
    try {
      await Promise.all([
        accountRequest(session, "/me/profile", {
          method: "PATCH",
          body: JSON.stringify({
            username,
            displayName: displayName.trim(),
            characterId: profile.characterId,
            cosmetics: profile.cosmetics,
          }),
        }),
        accountRequest(session, "/me/settings", {
          method: "PATCH",
          body: JSON.stringify({
            dropDownKey: profile.dropDownKey,
            savedCharacters: profile.savedCharacters,
            difficulty: profile.difficulty,
            quality: profile.quality,
            audioSettings: profile.audioSettings,
            cameraZoom: profile.cameraZoom,
            cameraMode: profile.cameraMode,
          }),
        }),
      ]);
      await refresh(session);
      setNotice("Account profile and settings saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save your account.");
    } finally {
      setBusy(false);
    }
  };

  const respondToInvitation = async (invitation: Invitation, status: "accepted" | "declined") => {
    if (!session) return;
    setBusy(true);
    try {
      await accountRequest(session, `/invitations/${invitation.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      if (status === "accepted") onJoinRoom(invitation.game_mode, invitation.room_code);
      else setNotice("Invitation declined.");
      await refresh(session);
    } catch (responseError) {
      setError(responseError instanceof Error ? responseError.message : "Could not respond to invitation.");
    } finally {
      setBusy(false);
    }
  };

  const sendInvitation = async (recipientId: string) => {
    if (!session || !activeRoomCode) return;
    setBusy(true);
    try {
      await accountRequest(session, "/invitations", {
        method: "POST",
        body: JSON.stringify({ recipientId, roomCode: activeRoomCode }),
      });
      setNotice("Invitation sent.");
      setError("");
    } catch (inviteError) {
      setError(inviteError instanceof Error ? inviteError.message : "Could not send invitation.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="account-dashboard" hidden={!visible} aria-label="Account and social dashboard">
      <div className="account-heading">
        <div>
          <span className="section-label">CLOUD PROFILE · PROGRESSION · SOCIAL</span>
          <h2>{session ? "PLAYER ACCOUNT" : "PLAY AS GUEST"}</h2>
        </div>
        {session
          ? <button className="secondary-button" onClick={() => void signOut()} disabled={busy}>SIGN OUT</button>
          : <button className="primary-button" onClick={() => void signIn()} disabled={busy || !supabase}>SIGN IN WITH GOOGLE</button>}
      </div>
      {!session && (
        <p className="muted">{supabaseConfigError || (!supabase
          ? "Guest play works without a Supabase account. Configure the public VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to enable Google sign-in and cloud saves."
          : "Guest play is available now. Sign in with Google to save your profile, progression, statistics, and match history across devices.")}</p>
      )}
      {session && (
        <>
          <div className="account-summary">
            <span>CONNECTED AS <b>{session.user.email ?? session.user.id}</b></span>
            <span>LEVEL <b>{account?.progress.level ?? 1}</b> · XP <b>{account?.progress.xp ?? 0}</b></span>
          </div>
          <form className="account-profile-form" onSubmit={(event) => void saveAccount(event)}>
            <label className="field-label">USERNAME
              <input value={username} maxLength={24} minLength={3} pattern="[a-zA-Z0-9_]{3,24}" onChange={(event) => setUsername(event.target.value)} />
            </label>
            <label className="field-label">GAME NAME
              <input value={displayName} maxLength={16} minLength={3} onChange={(event) => setDisplayName(event.target.value)} />
            </label>
            <button className="small-button" type="submit" disabled={busy}>SAVE DEVICE PROFILE TO ACCOUNT</button>
          </form>

          <div className="account-columns">
            <div className="account-section">
              <h3>ONLINE PLAYERS</h3>
              <p className="muted">Realtime presence uses account IDs, not game snapshots. An invitation requires your open public lobby.</p>
              {onlinePlayers.filter((player) => player.userId !== session.user.id).map((player) => (
                <div className="account-row" key={player.userId}>
                  <span>{player.displayName}</span>
                  <button className="small-button" disabled={busy || !activeRoomCode} onClick={() => void sendInvitation(player.userId)}>INVITE</button>
                </div>
              ))}
              {onlinePlayers.length <= 1 && <span className="muted">No other signed-in players are online.</span>}
            </div>
            <div className="account-section">
              <h3>INVITATIONS</h3>
              {invitations.map((invitation) => (
                <div className="account-row" key={invitation.id}>
                  <span>{invitation.profiles?.display_name ?? invitation.profiles?.username ?? "PLAYER"} · {gameLabel(invitation.game_mode)} · {invitation.room_code}</span>
                  <button className="small-button" disabled={busy} onClick={() => void respondToInvitation(invitation, "accepted")}>JOIN</button>
                  <button className="small-button" disabled={busy} onClick={() => void respondToInvitation(invitation, "declined")}>DECLINE</button>
                </div>
              ))}
              {!invitations.length && <span className="muted">No pending invitations.</span>}
            </div>
            <div className="account-section">
              <h3>OPEN PUBLIC LOBBIES</h3>
              {lobbies.map((lobby) => (
                <div className="account-row" key={lobby.room_code}>
                  <span>{lobby.room_name} · {gameLabel(lobby.game_mode)} · {lobby.player_count}/{lobby.max_players}</span>
                  <button className="small-button" onClick={() => onJoinRoom(lobby.game_mode, lobby.room_code)}>JOIN</button>
                </div>
              ))}
              {!lobbies.length && <span className="muted">No open public lobbies.</span>}
            </div>
            <div className="account-section">
              <h3>LEADERBOARD</h3>
              <label className="field-label">RANK BY
                <select value={leaderboardMode} onChange={(event) => setLeaderboardMode(event.target.value)}>
                  <option value="">ALL GAMES · XP</option>
                  <option value="pixel_clash">PIXEL CLASH</option>
                  <option value="pixel_reaction">PIXEL REACTION</option>
                  <option value="pixel_tank_battle">PIXEL TANK BATTLE</option>
                  <option value="pixel_imposter">PIXEL IMPOSTER</option>
                </select>
              </label>
              {leaderboard.map((entry, index) => (
                <div className="account-row" key={entry.user_id}>
                  <span>#{index + 1} {entry.profiles?.display_name ?? entry.profiles?.username ?? "PLAYER"}</span>
                  <b>{leaderboardMode ? `${entry.wins ?? 0} W` : `${entry.xp ?? entry.player_progress?.xp ?? 0} XP`}</b>
                </div>
              ))}
            </div>
            <div className="account-section">
              <h3>RECENT MATCHES</h3>
              {history.slice(0, 8).map((match) => (
                <div className="account-row" key={`${match.match_id}-${match.outcome}`}>
                  <span>{gameLabel(match.matches?.game_mode ?? "")} · {match.outcome.toUpperCase()}</span>
                  <b>+{match.xp_earned} XP</b>
                </div>
              ))}
              {!history.length && <span className="muted">Online match history will appear here.</span>}
            </div>
            <div className="account-section">
              <h3>ACHIEVEMENTS · {account?.achievements.length ?? 0}</h3>
              {(account?.achievements ?? []).map((achievement) => (
                <div className="account-row" key={achievement.achievement_id}>
                  <span>{achievement.achievements?.title ?? achievement.achievement_id}</span>
                  <span>{achievement.achievements?.description ?? ""}</span>
                </div>
              ))}
              {!account?.achievements.length && <span className="muted">Complete online matches to earn achievements.</span>}
            </div>
          </div>
        </>
      )}
      {error && <p className="error-message" role="alert">{error}</p>}
      {notice && <p className="notice-message" role="status">{notice}</p>}
    </section>
  );
}
