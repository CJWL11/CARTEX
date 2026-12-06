#!/usr/bin/env bash
# =================================================================
# First-time setup for GitHub Codespaces (runs automatically).
#   1. Creates .env from the template.
#   2. Points PUBLIC_ORIGIN at this Codespace's website address, so
#      logins work (the API only accepts requests from its own site).
#   3. Installs dependencies for the API and the website.
# =================================================================
set -euo pipefail

[ -f .env ] || cp .env.example .env

if [ -n "${CODESPACE_NAME:-}" ]; then
  domain="${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
  origin="https://${CODESPACE_NAME}-5173.${domain}"
  sed -i "s|^PUBLIC_ORIGIN=.*|PUBLIC_ORIGIN=${origin}|" .env
  echo "PUBLIC_ORIGIN set to ${origin}"
fi

(cd backend && npm install)
(cd frontend && npm install)
