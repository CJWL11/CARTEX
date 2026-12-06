# Cloudflare Tunnel setup (hides the server's IP)

The tunnel runs as the `cloudflared` container in `docker-compose.yml`.
It needs one secret, `CLOUDFLARE_TUNNEL_TOKEN`, in the server's `.env` file.

## One-time setup (about 10 minutes)

1. **Domain on Cloudflare.** Add your domain to a free Cloudflare account and
   switch its nameservers to Cloudflare's at your registrar.
2. **Create the tunnel.** Cloudflare dashboard → **Zero Trust** → **Networks**
   → **Tunnels** → **Create a tunnel** → type **Cloudflared** → name it
   `cartex`.
3. **Copy the token.** On the "Install connector" screen choose **Docker**.
   The command shown contains `--token eyJ...`. Copy only the long token value
   into `.env` on the server:
   ```
   CLOUDFLARE_TUNNEL_TOKEN=eyJ...
   ```
   Don't run the command Cloudflare shows you. Our compose file runs it for you.
4. **Add a public hostname.** In the tunnel's **Public Hostname** tab:
   - Subdomain/domain: e.g. `cartex.yourdomain.com` (or the bare domain)
   - Service type: `HTTP`
   - URL: `web:8080`  ← the nginx container name and port inside Docker
5. Start the stack: `docker compose up -d --build`. The tunnel should show
   **HEALTHY** in the dashboard within a minute.

## Don't leak the IP by accident

- **Delete any old DNS `A`/`AAAA` records** that point at the server's IP.
  The tunnel creates a `CNAME` for you. Records that point at the real IP
  defeat the whole setup, and old ones can be found in DNS-history sites.
- **Don't send email directly from the server.** Mail headers include
  the sending IP. Use a mail service (Postmark, Resend, SES, etc.).
- **Don't let the server fetch user-supplied URLs** (e.g. "import a map from
  this link"). The remote site would see the server's IP. Our Docker network
  already blocks outbound traffic from `api`, so this needs a deliberate change.
- **Don't reuse the IP.** If the server's IP was ever public, consider
  asking your host for a new one after the tunnel is live.
- In Cloudflare → SSL/TLS, set mode to **Full** and turn on
  **Always Use HTTPS**.
