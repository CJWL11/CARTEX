# CARTEX

**Custom topographic maps for anybody who wants their own professional looking map.** CARTEX is a 2D map *builder*.
You don't pick a real place: you start with a blank sheet of paper and
construct your own terrain. Lay roads, rivers, tree lines, woods, lakes,
buildings and contour lines, and it's all drawn in a classic printed-topo
style. Measure distances and bearings, call out grid references, and export
the finished map. Use it for tabletop campaigns, airsoft and milsim games,
game-world planning, and more.

> Status: **MVP.** Home page, map builder, accounts with saved maps, and
> feedback / update sign-up forms. The builder runs fully in the browser;
> accounts and forms need the server (or Codespaces) to be running.

---

## Contents

0. [Using the editor](#0-using-the-editor)
1. [How it fits together](#1-how-it-fits-together)
2. [Folder layout](#2-folder-layout)
3. [Run it on your PC (development)](#3-run-it-on-your-pc-development)
4. [Deploy to the dedicated server](#4-deploy-to-the-dedicated-server)
5. [How the server IP is hidden](#5-how-the-server-ip-is-hidden)
6. [Security & fail-safes](#6-security--fail-safes)
7. [Design](#7-design)
8. [Roadmap](#8-roadmap)

---

## 0. Using the editor

| Tool | Key | How |
|---|---|---|
| Select | `1` | Click a feature to select. Drag to move it. Drag a square handle to reshape. Double-click an edge to add a point. |
| Road | `2` | Click points, then double-click, `Enter` or right-click to finish. |
| River | `3` | Click along the course of the river. |
| Tree line | `4` | Click along the line; trees are spaced automatically. |
| Contour | `5` | Draw a line of equal height. Click the first point to close a loop round a hill. Every 50 m is drawn bold. |
| Woodland | `6` | Click around the edge. Click the first point, press `Enter` or right-click to close. |
| Lake | `7` | Click around the shore. Click the first point, press `Enter` or right-click to close. |
| Building | `8` | Drag a rectangle (`Shift` = square). Its size shows while you drag. |
| Text | `9` | Click to place a label, then type its text in the panel. |
| Measure | `0` | Click points to see each leg's distance and **compass bearing**, plus the total. |

- **Select:** left-drag on empty space to draw a selection box. `Shift`+click adds or removes a feature.
  Dragging moves everything selected. Arrow keys nudge (`Shift` = 10 m). `Delete` removes the selection.
- **Types:** roads (main, secondary, minor, track, footpath), rivers (stream, river, major river),
  tree lines (hedge, tree line, tree belt) and woodland (deciduous, coniferous, mixed, scrub/heath, orchard).
  Choose the type in the side panel before drawing, or change it afterwards in the properties panel.
- **Finishing:** right-click without dragging finishes what you're drawing (keeping the points placed so far)
  and returns to Select. Every tool also goes back to Select automatically after it makes something.
- **Measure:** works like a ruler, with a ticked scale and the distance and bearing along each leg.
  Finished measurements stay on the map until you clear them with **Clear measurements** in the Measure panel
  (or `Esc` in the Measure tool). They are not saved in the map.
- **Copy / paste:** `Ctrl+C`, `Ctrl+X`, `Ctrl+V` (pastes at the cursor), `Ctrl+D` or the Duplicate button.
  `Ctrl+A` selects all. The clipboard is kept in the browser, so it works across tabs.
- **New maps** are titled "Untitled".
- **Live measurements:** while drawing, each segment shows its length, the total length and, for areas, the area.
  Select any feature to see its length, area, perimeter or grid reference in the panel.
- **Pan:** right-drag, middle-drag or `Space` + drag. **Zoom:** mouse wheel or `+`/`−`. `Home` fits the map to the window.
- **Snapping:** new points snap to existing points, so roads join cleanly. Optional grid snap.
  Hold `Shift` while drawing to lock angles to 15° steps.
- **Grid & grid refs:** squares are numbered from the bottom-left, like a real map. A small readout
  in the bottom-right corner of the map shows a 6-figure grid reference (10 m precision) under the cursor, plus the scale.
- **Help:** click the **?** button in the bottom-right corner (or press `?`) for a list of all controls and
  shortcuts. `Esc` or a click elsewhere closes it.
- **Saving:** everything autosaves in your browser. **Save** stores the map in your account
  (log in first; your saved maps are listed on the home page). **Export file** downloads a
  `.cartex.json` you can **Open** later; **Export PNG** renders the whole sheet with title, scale bar and north arrow.
- **Undo / Redo:** `Ctrl+Z` / `Ctrl+Y`.
- **Click sounds:** soft tick on every button; switch off with the speaker icon in the header.

### Pages

| Page | File | What's on it |
|---|---|---|
| Home | `frontend/index.html` | Hero, features, your saved maps, feedback & update sign-up, privacy notice |
| Builder | `frontend/editor.html` | The map editor. `editor.html?map=<id>` opens a map from your account |

### Accounts & data

- **Log in / sign up** from the header on either page. Passwords are hashed with scrypt; logins use a
  secure HttpOnly cookie that lasts 30 days (`SESSION_DAYS`).
- **Saved maps** are private to the account (max 200 per account).
- **Feedback form:** email optional. **Update emails:** only with the consent box ticked.
- **Delete account** (account menu) removes the account and all its maps.
- Everything is stored in one SQLite file: `backend/data/cartex.db` in development,
  the `cartex-data` Docker volume in production. See [Backups](#backups).

## 1. How it fits together

```
 Browser ──HTTPS──► Cloudflare ◄──tunnel── cloudflared ─► nginx ─► Node API
                    (public IPs)          (on YOUR server, no open ports)
```

| Part | Tech | Job |
|---|---|---|
| **Website** (`frontend/`) | TypeScript, Vite, HTML canvas | The map editor. Runs entirely in the browser with no outside services. |
| **Editor** (`frontend/src/editor/`) | Plain TypeScript | Data model, drawing tools, topo renderer, undo/redo, autosave, file import/export. |
| **API** (`backend/`) | Node 22, Express 5, zod, pino | Accounts, saved maps, feedback and sign-ups. Validates everything. |
| **Database** (`backend/src/lib/db.ts`) | SQLite (built into Node) | One file, no database server to run or secure. |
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
│       ├── lib/            ← database, password hashing, logger
│       ├── middleware/     ← security headers, rate limits, CSRF, login cookie, errors
│       ├── routes/         ← /auth, /maps, /feedback, /subscribe
│       ├── schemas/        ← what a valid map looks like
│       └── services/       ← users, sessions, maps, feedback (database queries)
│   └── test/               ← end-to-end API tests (run in CI)
└── frontend/               ← website
    ├── Dockerfile
    ├── nginx.conf          ← production web server + security headers
    ├── index.html          ← home page
    ├── editor.html         ← map builder page
    └── src/
        ├── home.ts         ← home page behaviour
        ├── editor-main.ts  ← starts the builder
        ├── api/client.ts   ← the only code that talks to the API
        ├── shared/         ← logo, click sound, login dialog, account menu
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
        └── styles/         ← theme.css (shared + builder), home.css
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

### 3b. Test on GitHub (current stage: no domain or server needed)

**Option A: GitHub Pages (shareable link, website only)**
1. Push to `main`.
2. One time only: repo **Settings → Pages → Source: GitHub Actions**.
3. After the "Deploy preview to GitHub Pages" action finishes (Actions tab),
   the site is live at **https://cjwl11.github.io/CARTEX/**.

Pages only hosts static files, so the backend isn't there. The sidebar says
"Preview mode": the builder works fully and autosaves in your browser, but log in, saving to an account and the forms explain that they need the server.

**Option B: Codespaces (full site + API, in your browser)**
1. On GitHub: **Code → Codespaces → Create codespace on main**.
2. Setup runs automatically: it creates `.env` (with this Codespace's address, so logins work) and installs dependencies.
3. Open two terminals: `cd backend && npm run dev` and `cd frontend && npm run dev`.
4. Open the "Website" port (5173) from the **Ports** tab. Leave ports *Private*. Accounts, saved maps and forms all work here (data resets if the Codespace is deleted).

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
- **Accounts:** scrypt password hashes, hashed session tokens in HttpOnly cookies,
  brute-force limits on login, CSRF protection, per-user data isolation (all covered by tests).

### Backups

All accounts and maps live in one file inside the `cartex-data` Docker volume. Back it up regularly
and keep copies **off the server**:

```bash
# on the server, from the cartex folder: writes cartex-YYYY-MM-DD.db
docker compose exec api rm -f /data/backup.db
docker compose exec api node -e "new (require('node:sqlite').DatabaseSync)('/data/cartex.db').exec(\"VACUUM INTO '/data/backup.db'\")"
docker compose cp api:/data/backup.db ./cartex-$(date +%F).db
```

## 7. Design

A dimly lit room: a dark green-teal backdrop, with a faint green tint only where light falls (light from above and window light across the home page), corners falling into shadow, and the home page deepening to a darker green further down. Home page sections slide in as you scroll.
Panels float on it as squarer, frosted-glass surfaces with bright top edges. Text is cream and the "pop" is vermillion (primary buttons, focus rings, active tools, accent lines).
Buttons press in and spring back, with a quiet click.

| Token | Hex | Use |
|---|---|---|
| `--teal-950` / `--teal-900` (dark teals) | `#040d0e` / `#081a1b` | room shadows, backdrop |
| `--teal-850` / `--teal-800` | `#0d2526` / `#12302f` | panels, cards |
| `--cream-50` / `--cream-100` | `#FBF6EA` / `#F3EAD6` | headings / body text |
| `--cream-400` | `#A8A08A` | muted text |
| `--verm-500` | `#E34F2C` | primary buttons, active tool, highlights |

**Fonts: Archivo (titles) and Inter (body text and labels).** Archivo is a free grotesque and Inter a free sans-serif, both under the SIL Open Font License, self-hosted in
`frontend/src/styles/fonts/` (licences alongside). Archivo is a stand-in for Folio: `"Folio"` is first in the
font stack (`--font-display`), so a licensed copy of Folio takes over automatically once it is installed. Body text uses `--font-body`.
Font loading is set up in `frontend/src/styles/fonts.css`.

**Logo:** two contour lines with a vermillion point on a dark teal tile. The CARTEX wordmark is plain cream.
**Home page:** privacy notes are a slim bar at the bottom of the page.

UI colours: `frontend/src/styles/theme.css`. Map colours: `frontend/src/editor/palette.ts`.
Logo: `frontend/src/shared/logo.ts` + `frontend/public/favicon.svg`.

## 8. Roadmap

- [x] **Core builder:** roads, rivers, tree lines, contours, woods, lakes, buildings, text.
- [x] **Measuring:** distance, bearing, area, grid references.
- [x] **Export:** `.cartex.json` file and PNG with title, scale bar and north arrow.
- [x] **CI:** GitHub Actions to typecheck, audit and build on every push.
- [x] **Preview hosting:** GitHub Pages + Codespaces (section 3b).
- [ ] **Gaming markers:** objectives, spawn points, rally points and custom icons.
- [ ] **More terrain:** cliffs, marsh, rock, fields, fences, walls, bridges, spot heights.
- [x] **Multi-select and copy/paste** (box select, Ctrl+C/X/V/D).
- [ ] **Smarter editing:** rotate buildings, curved roads, layers panel.
- [ ] **Map collar:** legend/key, printable sheet layout, PDF export.
- [x] **Accounts:** log in, saved maps, delete account.
- [x] **Home page, feedback form and update sign-up.**
- [ ] **Sharing:** share links / view-only maps.
- [ ] **Email sending:** password reset, sending the update emails (via a mail service, never from the server, which would leak its IP).
- [ ] **Admin view:** read feedback and export the subscriber list.
