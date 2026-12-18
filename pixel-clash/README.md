# PIXEL GAME

PIXEL GAME is a browser game hub with four games: Pixel Clash, Pixel Reaction,
Pixel Imposter, and Pixel Tank Battle. Pixel Clash is a 2D pixel-art fighting game; a desktop
Python/Pygame reference is also included.

The desktop Python game remains available as a reference. A browser version
now lives in `web/`, with shared combat rules in `shared/` and a Socket.IO
multiplayer service in `server/`.

The browser build includes Adventure, Solo VS AI, Training, and online team
arenas configurable from 1v1 through 6v6. Choose from six original fighters
(Blaze, Ryuen, Volt, Viper, Shadow, and Titan), or create and save up to eight
custom visual looks locally. Rooms support nicknames, team
selection, host-managed maps and match rules, optional passwords, private
invites, quick match, reconnection grace, and team rematches. Online combat,
energy, scoring, respawns, and one-way arena platforms are server-simulated;
the client renders large arenas with a player-follow camera and minimap.
Online camera framing adapts to team size, with Near/Normal/Wide zoom,
Follow/Combat/Wide focus, off-screen teammate/enemy indicators, and a minimap
that marks platforms and the current camera view. Jump over opponents with
`W` plus `A`/`D`; press `S` while standing on a one-way platform to drop through
it (S crouches on the main ground). The default `X` drop key can be changed to
`C` or Arrow Down in Settings; `S+W` and `S+Space` are also alternatives.
Touch controls include a
dedicated Drop button.
Developers can toggle the diagnostics panel with `F3` and collision boxes
with `F4`.

Pixel Reaction is a server-authoritative, turn-based chain reaction game for
2-12 players. Room settings support automatic or selected board sizes and turn
timers; each player receives a unique color and symbol. Pixel Imposter is a
4-12 player social deduction game with private word-pair assignments, timed
clues and discussion, real-time chat, voting, elimination, and server-resolved
win conditions. Create a room and share its invite code or link to play either
game with friends.
Pixel Tank Battle is a 2-12 player real-time tank arena with Free for All,
Team Deathmatch, and Practice modes, five selectable maps, server-validated
movement and shooting, projectiles, armor damage, respawning, and match results.

Pixel Reaction, Pixel Imposter, and Pixel Tank Battle also provide offline
Solo VS AI sessions with Easy, Normal, and Hard difficulty. AI opponents use
the same board reactions, word-phase rules, and tank movement/collision system;
no multiplayer server or paid external API is required for solo play.

Combat combos work in Solo, Adventure, Training, and online matches: press
`J, J, K` for Dragon Strike, `K, K, U` for Lightning Kick, `Shift+J+K` for
Shadow Rush, `O` for Spirit Blast, and `P` for the secondary skill. `I` uses
the ultimate; `S+J+U` performs Sky Breaker. Spirit Blast costs 40 energy, has
a six-second cooldown, and is simulated by the authoritative match rules.
The on-screen skill bar and touch controls provide one-tap abilities.
Online movement has a small visual prediction offset; health, hits, and
projectiles remain server-authoritative with a fixed 60 Hz simulation. The
fight HUD reports measured RTT.
In the browser game, `U` activates the character special, `P` the secondary
skill, `O` Spirit Blast, and `I` the ultimate.
The browser game synthesizes original lobby/battle music and combat sounds
with Web Audio; synchronized match events trigger hit, block, projectile,
movement, and knockout effects. Audio and camera preferences are saved in
the browser's local profile. Audio starts after the first user interaction;
all volume levels and mute controls are available under Settings.

## Run the browser game

Install Node.js LTS if it is not already installed, then close and reopen
PowerShell so `node` and `npm` are available:

```powershell
winget install -e --id OpenJS.NodeJS.LTS
```

In the project directory, install dependencies once:

```powershell
cd "$HOME\G-X\pixel-clash"
npm install
```

Start the multiplayer service in one PowerShell window:

```powershell
npm run dev:server
```

Start the browser client in a second window:

```powershell
cd "$HOME\G-X\pixel-clash"
npm run dev
```

Open `http://localhost:5173`. Solo, Adventure, and Training in Pixel Clash work
offline. Pixel Reaction and Pixel Imposter, and Pixel Clash online rooms, need
the multiplayer service to be running.

For same-Wi-Fi testing, find the host computer's LAN IPv4 address, then set
the server's allowed browser origins before starting it:

```powershell
$env:ALLOWED_ORIGINS = "http://localhost:5173,http://192.168.1.42:5173"
npm run dev:server
```

In the client window, point the browser at that host's LAN address:

```powershell
$env:VITE_SOCKET_URL = "http://192.168.1.42:3001"
npm run dev
```

Replace `192.168.1.42` with the host's actual LAN address and allow ports
5173 and 3001 through the host firewall. If Vite is configured to use another
port, add that exact client origin to `ALLOWED_ORIGINS` as well. For play
across different networks, deploy the client and server as described below.

Run tests and create a production client bundle:

```powershell
npm test
npm run build
```

## Multiplayer performance diagnostics

In Vite development mode, the online Pixel Clash screen shows a lightweight
performance overlay with Phaser FPS/frame timing, sampled RTT, connected player
count, server tick average/P95, snapshot rates and sizes, estimated snapshot
traffic, CPU, and connection status. The server collects tick, event, snapshot,
CPU, memory, disconnect, reconnection, and client-reported RTT metrics. Snapshot
payload sizes are sampled once per ten emitted/received snapshots to limit
serialization overhead. RTT and tick percentiles use bounded recent samples.
The existing F3 panel remains available for additional local diagnostics.

The Socket.IO performance-stats event is available only when the server is not
running with `NODE_ENV=production`. Render is explicitly configured for
production, so the development overlay and remote stats event do not expose
server resource information there. Production monitoring is therefore not
available from this implementation.

For an authorized local load test, start the development server and run:

```powershell
npm run load-test -- --players 5 --duration 30 --url http://localhost:3001
```

The utility supports 2, 5, 10, or 20 simulated players and 5-600 seconds. It
creates actual rooms, starts matches, sends movement inputs, and reports RTT,
snapshot throughput/size, tick duration, CPU, memory, and disconnects. It does
not run automatically. Remote targets are rejected unless their exact origin
is explicitly listed in `LOAD_TEST_ALLOWED_ORIGINS`, for example:

```powershell
$env:LOAD_TEST_ALLOWED_ORIGINS = "https://your-authorized-staging-server.onrender.com"
npm run load-test -- --players 10 --duration 30 --url https://your-authorized-staging-server.onrender.com
```

Only list environments for which you have permission to generate load. The
server must allow development metrics; Render's production configuration
intentionally does not. Do not point load tests at production.

## Deploy online multiplayer

1. Push this project to a Git repository.
2. In Render, create a Blueprint from the repository using `render.yaml`.
   Set `ALLOWED_ORIGINS` to the exact Vercel site origin, for example
   `https://pixel-clash-yourname.vercel.app` (no trailing slash).
3. In Vercel, import the same repository with the project root set to the
   repository root. `vercel.json` builds `web/dist`.
4. The production client defaults to the existing Render service. To select a
   backend explicitly, set `VITE_SERVER_URL` in Vercel's build environment to
   that service's base URL (no `/health` path or trailing slash). The legacy
   `VITE_SOCKET_URL` variable is still supported as a fallback.
5. Redeploy Vercel after setting the environment variable.
6. Confirm `https://your-render-service.onrender.com/health` returns JSON with
   `"status":"ok"`, then open the Vercel site in two separate browser sessions
   to create/join a room.

`VITE_SERVER_URL` is embedded into the client at build time. If it and
`VITE_SOCKET_URL` are unset, the production client continues to use the current
Render service rather than switching traffic to another provider. If you
override it, redeploy Vercel after changing the variable. If the client cannot
connect, check that the selected service is healthy and `ALLOWED_ORIGINS`
includes the Vercel origin.

Socket.IO uses HTTPS/WSS automatically when the Vercel page and backend URL
use HTTPS. The Render service currently stores rooms in memory; a Render
restart ends active rooms, and the browser will ask players to create or join
again. Use one instance per provider for this version because room state is not
shared between instances.

## Prepare a Railway backend

Railway can run the existing realtime backend as a separate service without
changing or removing the Render service:

1. Create a new Railway service from this repository and leave its **Root
   Directory** at the repository root (`/`). The server imports shared combat
   rules from `shared/`, so the repository root must remain available. The
   Railway configuration is in `railway.json`.
2. The Railway build command is `npm ci --omit=dev --workspace=server`; the
   start command is `npm run start --workspace server` (runs
   `node server/src/index.js`). These commands select the Node.js backend, not
   the Vite frontend. The service uses Railway's injected `PORT`, binds to
   `0.0.0.0`, and provides `GET /health`.
3. Set `NODE_ENV=production` and `ALLOWED_ORIGINS` to the exact Vercel site
   origin(s), comma-separated with no trailing slashes. Railway supplies
   `PORT`; do not set a fixed port in the Railway service.
4. Confirm the Railway service's `/health` endpoint responds successfully.
   To test the Railway backend from Vercel, set `VITE_SERVER_URL` to its
   assigned HTTPS base URL and redeploy the Vercel frontend.

The frontend is not switched automatically: until `VITE_SERVER_URL` is set,
the existing Render fallback remains in use. No traffic is switched and no
deployment is performed by this configuration. Railway and Render keep
independent in-memory rooms; players connected to one backend do not share
rooms with the other. Do not run both backends as one shared deployment or
expect active matches to migrate between them.

## Supabase accounts and progression

Supabase is optional. Players can continue as guests with the existing local
profile and multiplayer rooms. Google sign-in enables cloud profile/settings,
online match history, server-awarded XP and achievements, statistics,
leaderboards, open-lobby discovery, invitations, and online presence. Supabase
Realtime is used only for presence and social/progression notifications; live
game state and combat remain authoritative on the Socket.IO server.

1. Create a Supabase project and configure Google under **Authentication →
   Providers**. Add the deployed frontend origin and local development URL to
   the Supabase Auth site URL/redirect allow-list.
2. Apply [`supabase/migrations/20261218000000_game_accounts.sql`](./supabase/migrations/20261218000000_game_accounts.sql)
   once in the Supabase SQL Editor (or through your normal migration pipeline).
   It creates profile/progression/history/social tables, RLS policies,
   Realtime publication/policies, the auth profile trigger, and the
   service-role-only idempotent match reward function.
3. Configure the Vite build environment (local `web/.env` or Vercel) with
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. The older public
   `VITE_SUPABASE_ANON_KEY` name is also accepted. These are public client
   settings, not secrets.
4. Configure the multiplayer server process separately from the Vite frontend
   (local server environment, Render, or Railway) with `SUPABASE_URL` and
   `SUPABASE_SECRET_KEY`. `web/.env` is loaded by Vite and does not pass these
   server credentials to Node. The Render Blueprint declares both variables as
   unsynced settings so their secret values are entered in Render. The legacy
   `SUPABASE_SERVICE_ROLE_KEY` name is supported. This privileged key must
   remain server-only; never add it to a `VITE_` variable or commit it.
   Keep the existing `ALLOWED_ORIGINS` set to the frontend origin(s).
   For local Node development, put these server-only values in the repository
   root `.env` (based on `.env.example`); the backend loads that file when it
   exists. Keep the privileged key out of `web/.env`.
5. Redeploy the frontend and backend after setting their variables. Google
   OAuth, cloud account APIs, Socket.IO account verification, match rewards,
   and Realtime require the migration and matching project credentials. With
   those settings absent, guest play remains available and account endpoints
   report that accounts are not configured.

The browser sends its Supabase access token to protected `/api` endpoints and
the Socket.IO handshake. The backend verifies it with Supabase Auth and uses
the service key only in server code. Match rewards are committed by a
transactional database function with a unique match ID, so retries do not
double-award XP or statistics. Disconnects, local/AI games, and frame updates
do not write match progression. Public lobby discovery excludes password
rooms; invite links continue to use the existing game room codes.

## Desktop Python reference

## Requirements

- Windows 11
- Python 3.13

## Install and run

```powershell
cd "$HOME\G-X\pixel-clash"
& "$env:LOCALAPPDATA\Programs\Python\Python313\python.exe" -m venv .venv
& .\.venv\Scripts\python.exe -m pip install --upgrade pip
& .\.venv\Scripts\python.exe -m pip install -r requirements.txt
& .\.venv\Scripts\python.exe main.py
```

These commands use the Python executable directly, so they work even when
`python` and `py` are not on `PATH`. If that Python 3.13 installation is missing:

```powershell
winget install -e --id Python.Python.3.13
```

Close and reopen PowerShell after installation, then run the setup commands above.

## Controls

- `A` / `D`: move
- `W`: jump
- `S`: crouch
- `Shift`: dash (`Shift+J` performs a dash attack)
- `J`: light punch (rapid follow-up performs a fast punch)
- `K`: heavy punch
- `L`: kick (`S+L` sweep, airborne `L` jump attack, `Shift+L` heavy kick)
- `Space`: block
- `U`: character special (Shadow dashes; Titan sweeps)
- `I`: ultimate attack (charge the purple meter by landing hits)
- `Tab` / `C`: controls and skills screen
- `R`: restart match
- `Esc`: pause or return

Use the Controls & Skills screen to rebind controls. Bindings and difficulty
are saved locally. Character selection includes Blaze, Shadow, and Titan.
## Testing

```powershell
& .\.venv\Scripts\python.exe -m pytest
```
