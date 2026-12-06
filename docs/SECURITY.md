# CARTEX security model

What protects the site, layer by layer, and why. Before a change goes live,
check it doesn't undo any of these.

## 1. Network layer (hides the IP and blocks direct access)

| Protection | Where | What it stops |
|---|---|---|
| Cloudflare Tunnel | `docker-compose.yml` → `cloudflared` | Server IP never appears in DNS or the browser. Cloudflare absorbs DDoS. |
| No published ports | `docker-compose.yml` (no `ports:` anywhere) | Nothing to connect to on the server's IP. |
| Firewall: deny all inbound except SSH | `infra/server/harden.sh` | Port scans find nothing. |
| `internal: true` Docker network | `docker-compose.yml` | A hacked `api`/`web` container can't reach the internet, so it can't exfiltrate data or reveal the IP. |
| SSH keys only + fail2ban | `infra/server/harden.sh` | Password brute-forcing. |

## 2. Container layer (limits the damage if something is breached)

- Non-root users in every container (`USER node`, `nginx-unprivileged`).
- `read_only` filesystems, `cap_drop: ALL`, `no-new-privileges`.
- Memory/CPU limits, so one container can't starve the server.
- Multi-stage builds: no compilers or source code in the running image.
- Log rotation, so logs can't fill the disk.

## 3. Web layer (nginx)

- Strict **Content-Security-Policy**: the browser only runs our own scripts.
- `X-Frame-Options: DENY`: stops clickjacking.
- HSTS: forces HTTPS.
- Hidden files (`.env`, `.git`) are blocked.
- 2 MB request-body cap, request timeouts, per-IP rate limit (20 req/s).
- `server_tokens off`: hides the nginx version.

## 4. Application layer (Node API)

- **Fail-fast config** (`backend/src/config.ts`): won't start misconfigured.
- **All input validated** with zod; unknown fields are rejected.
- Helmet security headers; CORS locked to `PUBLIC_ORIGIN`.
- Rate limits: global plus a stricter limit on write routes.
- 1 MB JSON body limit; server timeouts against slow-connection attacks.
- **Error handler** never sends stack traces to visitors.
- **Logs redact** cookies, auth headers and visitor IPs.
- Crash → log → exit → Docker restarts a clean process.

## 5. Code & secrets

- Secrets live only in `.env` on the machine that needs them (git-ignored).
- `npm ci` with committed lockfiles, so installs are reproducible.
- Run `npm audit` in both `backend/` and `frontend/` regularly.
- Frontend uses `textContent`, never `innerHTML`, with any user data.

## Still to do (as features arrive)

- [x] **User accounts**: scrypt hashes (Node crypto), random 256-bit session tokens stored hashed,
      cookies `HttpOnly; Secure; SameSite=Lax` with the `__Host-` prefix in production.
- [x] **CSRF protection**: Origin/Sec-Fetch-Site check + JSON-only bodies (`middleware/csrf.ts`).
- [x] **Login brute-force limit**: 10 failed attempts / 15 min per IP; same error + timing for unknown emails.
- [ ] **Password reset** by email (needs a mail service).
- [x] **Database**: SQLite with parameterised queries only. **Still to do:** nightly
      encrypted **off-server backups**, and test restoring them (README → Backups).
- [x] **Map data validation**: opened files (`frontend/src/editor/validate.ts`) and API uploads (`backend/src/schemas/mapDoc.ts`) are type-checked and size-limited; user text is never rendered as HTML.
- [ ] **Cloudflare WAF / Bot Fight Mode** turned on in the dashboard.
- [ ] Optional: put SSH behind Tailscale or Cloudflare Access so even port 22 closes.
- [ ] Uptime monitoring (e.g. UptimeRobot on the public URL).
