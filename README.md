# CARTEX

**Custom topographic maps for anybody who wants their own professional looking map.** CARTEX is a 2D map *builder*.
You don't pick a real place: you start with a blank sheet of paper and
construct your own terrain. Lay roads, rivers, tree lines, woods, lakes,
buildings and contour lines, and it's all drawn in a classic printed-topo
style. Measure distances and bearings, call out grid references, and export
the finished map. Use it for tabletop campaigns, airsoft and milsim games,
game-world planning, and more.

> Status: **editor MVP.** Drawing tools, measuring, undo/redo, autosave,
> file export/import and PNG export all work in the browser. Server-side
> saving and accounts come next.

---

## Contents

0. [Using the editor](#0-using-the-editor)
1. [How it fits together](#1-how-it-fits-together)
2. [Folder layout](#2-folder-layout)
3. [Run it on your PC (development)](#3-run-it-on-your-pc-development)
4. [Deploy to the dedicated server](#4-deploy-to-the-dedicated-server)
5. [How the server IP is hidden](#5-how-the-server-ip-is-hidden)
6. [Security & fail-safes](#6-security--fail-safes)
7. [Theme](#7-theme)
8. [Roadmap](#8-roadmap)

---

## 0. Using the editor

| Tool | Key | How |
|---|---|---|
| Select | `V` | Click a feature to select. Drag to move it. Drag a square handle to reshape. Double-click an edge to add a point. `Delete` removes the feature (or just the highlighted point). |
| Road | `R` | Click points, then double-click or `Enter` to finish. Pick main road / secondary / minor / track / footpath in the panel. |
| River | `S` | Click along the course of the river. |
| Tree line / hedge | `H` | Click along the line; trees are spaced automatically. |
| Contour | `C` | Draw a line of equal height. Click the first point to close a loop round a hill. Every 50 m is drawn bold. |
| Woodland | `F` | Click around the edge. Click the first point or press `Enter` to close. |
| Lake | `L` | Click around the shore. |
| Building | `B` | Drag a rectangle (`Shift` = square). Its size shows while you drag. |
| Text | `T` | Click to place a label, then type its text. |
| Measure | `M` | Click points to see each leg's distance and **compass bearing**, plus the total. |

- **Live measurements:** while drawing, each segment shows its length, the total length and, for areas, the area.
  Select any feature to see its length, area, perimeter or grid reference in the panel.
- **Pan:** right-drag, middle-drag or `Space` + drag. **Zoom:** mouse wheel, `+`/`−`, or `0` to fit.
- **Snapping:** new points snap to existing points, so roads join cleanly. Optional grid snap.
  Hold `Shift` while drawing to lock angles to 15° steps.
- **Grid & grid refs:** squares are numbered from the bottom-left, like a real map. The status bar
  shows a 6-figure grid reference (10 m precision) under the cursor.
- **Saving:** everything autosaves in your browser. **Export file** downloads a `.cartex.json`
  you can **Open** later; **Export PNG** renders the whole sheet with title, scale bar and north arrow.
- **Undo / Redo:** `Ctrl+Z` / `Ctrl+Y`.

## 1. How it fits together

```
 Browser ──HTTPS──► Cloudflare ◄──tunnel── cloudflared ─► nginx ─► Node API
                    (public IPs)          (on YOUR server, no open ports)
```

| Part | Tech | Job |
|---|---|---|
| **Website** (`frontend/`) | TypeScript, Vite, HTML canvas | The map editor. Runs entirely in the browser with no outside services. |
| **Editor** (`frontend/src/editor/`) | Plain TypeScript | Data model, drawing tools, topo renderer, undo/redo, autosave, file import/export. |
| **API** (`backend/`) | Node 22, Express 5, zod, pino | Saves and loads users' maps. Validates everything. |
| **Reverse proxy** (`frontend/nginx.conf`) | nginx (unprivileged) | Serves the site, forwards `/api`, adds security headers. |
| **Tunnel** (`docker-compose.yml`) | Cloudflare Tunnel | Puts the site on the internet **without exposing the server's IP**. |

**Why these choices**
- **A custom canvas editor, not a mapping library.** CARTEX maps are made-up
  places measured in metres, not real-world latitude/longitude, so a
  lightweight 2D editor fits better than a mapping library. It has no
  dependencies and needs no API keys or external tile servers, and we control
  every pixel of the topo look.
- **Metres everywhere.** Distances, areas and grid references are real
  numbers players can use ("enemy at grid 034 127, 450 m on bearing 072°").
- **One renderer** draws both the live editor and the PNG export, so what you
  see is what you get. Every map colour is in `frontend/src/editor/palette.ts`.
- **Docker Compose** runs the same stack on any server with one command, and
  every container is locked down.

## 2. Folder layout

```
CARTEX/
├── README.md               ← you are here
├── .env.example            ← template for secrets/settings (copy to .env)
├── docker-compose.yml      ← production stack (api + web + tunnel)
├── .github/workflows/      ← CI checks + GitHub Pages preview deploy
├── .devcontainer/          ← GitHub Codespaces setup
├── docs/
│   └── SECURITY.md         ← full security model & checklist
├── infra/
│   ├── server/harden.sh    ← one-time server lockdown script
│   └── cloudflared/README.md ← step-by-step tunnel setup
├── backend/                ← API
│   ├── Dockerfile
│   └── src/
│       ├── server.ts       ← starts server, graceful shutdown, crash handling
│       ├── app.ts          ← wires middleware + routes together
│       ├── config.ts       ← validates .env, refuses to start if wrong
│       ├── lib/logger.ts   ← logging with sensitive data redacted
│       ├── middleware/     ← security (headers, CORS, rate limits), errors
│       ├── routes/         ← /api/health, /api/v1/maps
│       └── services/       ← data storage (in-memory now, database later)
└── frontend/               ← website
    ├── Dockerfile
    ├── nginx.conf          ← production web server + security headers
    ├── index.html          ← page layout
    └── src/
        ├── main.ts         ← starts everything
        ├── api/client.ts   ← the only code that talks to the API
        ├── editor/
        │   ├── types.ts    ← the map data model (features, sheet, limits)
        │   ├── store.ts    ← map state, undo/redo, browser autosave
        │   ├── editor.ts   ← canvas, mouse/keyboard, pan/zoom, snapping
        │   ├── tools.ts    ← select, road, river, wood, building, measure…
        │   ├── render.ts   ← draws the map in topo style
        │   ├── palette.ts  ← map colours
        │   ├── geometry.ts ← distances, areas, bearings, grid refs
        │   ├── hit.ts      ← "what did I click on?"
        │   ├── validate.ts ← safety checks for opened files
        │   ├── io.ts       ← export/import file, export PNG
        │   └── sample.ts   ← example map shown on first visit
        ├── ui/             ← toolbar, side panel, status bar
        └── styles/theme.css← cream/brown theme (CSS variables)
```

Every source file starts with a comment explaining what it does and why.

## 3. Run it on your PC (development)

**You need:** [Node.js 22 LTS](https://nodejs.org) (tick "add to PATH" during install).

```bash
# 1. Settings: copy the template. The defaults work for local dev.
cp .env.example .env

# 2. Install dependencies (first time only). This also creates
#    package-lock.json files: COMMIT THEM, the Docker builds need them.
cd backend  && npm install && cd ..
cd frontend && npm install && cd ..

# 3. Start the API (terminal 1)
cd backend && npm run dev

# 4. Start the website (terminal 2)
cd frontend && npm run dev
```
Open **http://localhost:5173**. On a first visit you should see the example map
"Kestrel Valley" in the editor, and "Server connected" in the side panel.
Lake District with brown contours, and "Server connected" in the sidebar.

### 3b. Test on GitHub (current stage: no domain or server needed)

**Option A: GitHub Pages (shareable link, website only)**
1. Push to `main`.
2. One time only: repo **Settings → Pages → Source: GitHub Actions**.
3. After the "Deploy preview to GitHub Pages" action finishes (Actions tab),
   the site is live at **https://cjwl11.github.io/CARTEX/**.

Pages only hosts static files, so the backend isn't there. The sidebar says
"Preview mode" and Save points you to Export. The whole editor works, and maps autosave in your browser.

**Option B: Codespaces (full site + API, in your browser)**
1. On GitHub: **Code → Codespaces → Create codespace on main**.
2. Setup runs automatically: it creates `.env` and installs dependencies.
3. Open two terminals: `cd backend && npm run dev` and `cd frontend && npm run dev`.
4. Open the "Website" port (5173) from the **Ports** tab. Leave ports *Private*.

Codespaces is free for a limited number of hours a month, and stops on its own when idle.

**CI:** every push runs `.github/workflows/ci.yml`, which type-checks and builds
both apps and runs a security audit. A red ✗ in the Actions tab means fix it first.

| Command | Where | Does |
|---|---|---|
| `npm run dev` | backend / frontend | Run with auto-reload on save |
| `npm run typecheck` | backend / frontend | Check for type errors |
| `npm run build` | backend / frontend | Production build |
| `npm audit` | backend / frontend | Check dependencies for known vulnerabilities |

## 4. Deploy to the dedicated server

Do this once. Afterwards, updating is just steps 4–5.

1. **Lock down the server.** Read `infra/server/harden.sh` first, then:
   ```bash
   sudo SSH_PORT=22 bash infra/server/harden.sh
   ```
   It closes every inbound port except SSH, turns off password logins,
   and turns on fail2ban and automatic security updates.
2. **Install Docker**: https://docs.docker.com/engine/install/ (Engine + Compose plugin).
3. **Set up the Cloudflare Tunnel**: follow [`infra/cloudflared/README.md`](infra/cloudflared/README.md).
4. **Get the code and configure it:**
   ```bash
   git clone <your-repo-url> cartex && cd cartex
   cp .env.example .env
   nano .env   # NODE_ENV=production, PUBLIC_ORIGIN=https://your-domain, tunnel token
   ```
5. **Start it:**
   ```bash
   docker compose up -d --build
   docker compose ps        # all three should become "healthy"/"running"
   docker compose logs -f   # watch logs (Ctrl+C to stop watching)
   ```

**Updating later:** `git pull && docker compose up -d --build`

## 5. How the server IP is hidden

1. **No open ports.** The firewall blocks all inbound web traffic, and
   Docker publishes no ports. A port scan of the IP finds no website.
2. **Outbound tunnel.** `cloudflared` dials *out* to Cloudflare and
   visitor traffic comes back down that connection. DNS for your domain
   points at Cloudflare, never at your server.
3. **No IP in the code.** The website calls `/api/...` (a relative path), so the
   server address never appears in the page source.
4. **No outbound calls from the app.** The `api` and `web` containers sit
   on an `internal` Docker network with no internet route, so they can't
   leak the IP by contacting other sites.

See the "Don't leak the IP by accident" list in
[`infra/cloudflared/README.md`](infra/cloudflared/README.md). Old DNS records
and emails sent from the server are the usual ways an IP leaks.

## 6. Security & fail-safes

Summary below. Full details: [`docs/SECURITY.md`](docs/SECURITY.md).

- **Fail-fast startup:** bad or missing config → the API refuses to start.
- **Crash recovery:** any crash → logged → process exits → Docker restarts it.
- **Health checks:** Docker restarts containers that stop responding.
- **Graceful shutdown:** in-flight requests finish before the server stops.
- **Input validation** on every API route. Oversized bodies are rejected.
- **Rate limiting** in nginx and in the API, plus Cloudflare's DDoS protection.
- **Hardened containers:** non-root users, read-only filesystems, no Linux
  capabilities, CPU and memory limits.
- **Strict browser security headers** (CSP, HSTS, no framing).
- **Privacy:** visitor IPs and cookies are redacted from logs.

## 7. Theme

White/cream paper with a pop of brown, like a printed map sheet.

| Token | Hex | Use |
|---|---|---|
| `--cream-50` | `#FDFBF6` | panels, top bar |
| `--cream-100` | `#F8F3E8` | page & map background |
| `--brown-500` | `#8B5A2B` | buttons, accent bar, index contours |
| `--brown-700` | `#5C3A1B` | headings, pressed states |
| `--ink` | `#2E2419` | body text |

UI colours: `frontend/src/styles/theme.css`. Map colours: `frontend/src/editor/palette.ts`.

## 8. Roadmap

- [x] **Core builder:** roads, rivers, tree lines, contours, woods, lakes, buildings, text.
- [x] **Measuring:** distance, bearing, area, grid references.
- [x] **Export:** `.cartex.json` file and PNG with title, scale bar and north arrow.
- [x] **CI:** GitHub Actions to typecheck, audit and build on every push.
- [x] **Preview hosting:** GitHub Pages + Codespaces (section 3b).
- [ ] **Gaming markers:** objectives, spawn points, rally points and custom icons.
- [ ] **More terrain:** cliffs, marsh, rock, fields, fences, walls, bridges, spot heights.
- [ ] **Smarter editing:** multi-select, copy/paste, rotate buildings, curved roads, layers panel.
- [ ] **Map collar:** legend/key, printable sheet layout, PDF export.
- [ ] **Database + accounts:** save maps to the server, share links.
