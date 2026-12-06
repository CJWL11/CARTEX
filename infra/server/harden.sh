#!/usr/bin/env bash
# =================================================================
# harden.sh: one-time security setup for the dedicated server.
#
# Target: Ubuntu 22.04 / 24.04 or Debian 12. Run as root (or with sudo).
#
# ⚠️  READ THIS BEFORE RUNNING
#   - This changes the firewall. Make sure SSH_PORT below matches the port
#     you actually use, or you WILL lock yourself out.
#   - Before running it, make sure you can log in with an SSH KEY, because
#     it turns password login off.
#   - Keep your current SSH session open and test a NEW login in a second
#     terminal before you close the first one.
#
# Usage:  sudo bash infra/server/harden.sh
# =================================================================
set -euo pipefail

SSH_PORT="${SSH_PORT:-22}"

echo "==> Updating packages"
apt-get update -y
apt-get upgrade -y

echo "==> Installing firewall, brute-force protection, automatic security updates"
apt-get install -y ufw fail2ban unattended-upgrades

# -----------------------------------------------------------------
# Firewall: deny ALL inbound traffic except SSH.
# Web traffic does not need an open port: it arrives through the
# Cloudflare Tunnel, which is an OUTBOUND connection.
# So ports 80/443 stay CLOSED, and scanning the server's IP finds no website.
# -----------------------------------------------------------------
echo "==> Configuring firewall (allowing only SSH on port ${SSH_PORT})"
ufw default deny incoming
ufw default allow outgoing
ufw limit "${SSH_PORT}/tcp" comment "SSH (rate-limited)"
ufw --force enable
ufw status verbose

# NOTE: Docker can bypass ufw for ports published with `ports:`.
# docker-compose.yml publishes NO ports, so this doesn't apply. Keep it that way.

# -----------------------------------------------------------------
# SSH: keys only, no root login, no passwords.
# -----------------------------------------------------------------
echo "==> Hardening SSH"
cat > /etc/ssh/sshd_config.d/99-cartex-hardening.conf <<EOF
Port ${SSH_PORT}
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
MaxAuthTries 3
X11Forwarding no
EOF
sshd -t && systemctl reload ssh || systemctl reload sshd

# -----------------------------------------------------------------
# fail2ban: temporarily bans IPs that repeatedly fail SSH login.
# -----------------------------------------------------------------
echo "==> Enabling fail2ban"
systemctl enable --now fail2ban

# -----------------------------------------------------------------
# Automatic security updates.
# -----------------------------------------------------------------
echo "==> Enabling unattended security upgrades"
dpkg-reconfigure -f noninteractive unattended-upgrades

echo ""
echo "✅ Done. Test a NEW SSH login in another terminal before closing this one."
