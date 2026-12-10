# PIXEL CLASH: ADVENTURE ARENA

A self-contained 2D pixel-art fighting game built with Python and Pygame.

The desktop Python game remains available as a reference. A browser version
now lives in `web/`, with shared combat rules in `shared/` and a Socket.IO
multiplayer service in `server/`.

The browser build includes Adventure, Solo VS AI, Training, articulated
fighter poses, saved cosmetic customization, fixed-step combat, private rooms,
quick match, server-validated attacks, reconnection grace, and rematch voting.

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

Open `http://localhost:5173`. Solo, Adventure, and Training work offline;
online rooms require the multiplayer service to be running.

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

## Deploy online multiplayer

1. Push this project to a Git repository.
2. In Render, create a Blueprint from the repository using `render.yaml`.
   Set `ALLOWED_ORIGINS` to the exact Vercel site origin, for example
   `https://pixel-clash-yourname.vercel.app` (no trailing slash).
3. In Vercel, import the same repository with the project root set to the
   repository root. `vercel.json` builds `web/dist`.
4. Add `VITE_SOCKET_URL` to Vercel's build environment, using the Render
   service URL such as `https://pixel-clash-realtime.onrender.com` (no
   `/health` path and no trailing slash).
5. Redeploy Vercel after setting the environment variable.
6. Confirm `https://your-render-service.onrender.com/health` returns JSON with
   `"status":"ok"`, then open the Vercel site in two separate browser sessions
   to create/join a room.

`VITE_SOCKET_URL` is embedded into the client at build time. The production
client intentionally does not fall back to the Vercel origin: doing so sends
Socket.IO polling requests to the static site instead of the Render server,
which commonly appears as `xhr poll error`. If multiplayer reports a missing
or invalid server URL, set the Vercel variable and redeploy. If the client has
the correct Render URL but still cannot connect, check that the Render service
is healthy and `ALLOWED_ORIGINS` exactly matches the Vercel origin.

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
