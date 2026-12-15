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
4. The production client defaults to the deployed Render service. To override
   it, set `VITE_SOCKET_URL` in Vercel's build environment to the Render
   service URL (no `/health` path or trailing slash).
5. Redeploy Vercel after setting the environment variable.
6. Confirm `https://your-render-service.onrender.com/health` returns JSON with
   `"status":"ok"`, then open the Vercel site in two separate browser sessions
   to create/join a room.

`VITE_SOCKET_URL` is embedded into the client at build time. If it is unset,
the production client uses the configured Render service rather than the
Vercel origin. If you override it, redeploy Vercel after changing the variable.
If the client cannot connect, check that the Render service is healthy and
`ALLOWED_ORIGINS` exactly matches the Vercel origin.

Socket.IO uses HTTPS/WSS automatically when the Vercel page and Render URL
use HTTPS. The Render service currently stores rooms in memory; a Render
restart ends active rooms, and the browser will ask players to create or join
again. Use one Render instance for this version because room state is not
shared between instances.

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
