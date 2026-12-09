#!/usr/bin/env bash
set -Eeuo pipefail

fail() {
  printf 'Error: %s\n' "$*" >&2
  exit 1
}

if [[ ${EUID} -ne 0 ]]; then
  fail "Run with sudo, for example: sudo bash deploy-ubuntu.sh tracker.example.com"
fi

if [[ ! -r /etc/os-release ]]; then
  fail "Cannot identify this operating system."
fi

. /etc/os-release
[[ ${ID:-} == ubuntu ]] || fail "This script supports Ubuntu only."

REPO_DIR="$(git -C "$PWD" rev-parse --show-toplevel 2>/dev/null)" ||
  fail "Run this script from inside a clone of the tracker repository."

DOMAIN="${1:-}"
if [[ -z "$DOMAIN" ]]; then
  read -r -p "Domain pointing to this server (e.g. tracker.example.com): " DOMAIN
fi
[[ "$DOMAIN" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ ]] ||
  fail "Enter a valid public domain name (not localhost or an IP address)."
[[ "$DOMAIN" == *.* ]] || fail "Enter a fully qualified domain name, such as tracker.example.com."

printf '\nSupabase is optional for hosting the site, but required for syncing data between devices.\n'
printf 'Use your Supabase Project URL and publishable/anon key. Never use a service-role key.\n'
read -r -p "Supabase Project URL (leave blank for local-only mode): " VITE_SUPABASE_URL
read -r -p "Supabase publishable/anon key (leave blank for local-only mode): " VITE_SUPABASE_ANON_KEY
if [[ -n "$VITE_SUPABASE_URL" && -z "$VITE_SUPABASE_ANON_KEY" ]] ||
   [[ -z "$VITE_SUPABASE_URL" && -n "$VITE_SUPABASE_ANON_KEY" ]]; then
  fail "Enter both Supabase values, or leave both blank for local-only mode."
fi
if [[ -n "$VITE_SUPABASE_URL" && ! "$VITE_SUPABASE_URL" =~ ^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?/?$ ]]; then
  fail "The Supabase URL must be an HTTPS origin, such as https://project.supabase.co."
fi
if [[ -n "$VITE_SUPABASE_ANON_KEY" && ! "$VITE_SUPABASE_ANON_KEY" =~ ^[A-Za-z0-9._-]+$ ]]; then
  fail "The Supabase publishable/anon key contains unexpected characters."
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl gnupg git

if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/ubuntu/gpg" |
    gpg --dearmor --yes -o /etc/apt/keyrings/docker.gpg
  chmod a+r /etc/apt/keyrings/docker.gpg

  printf \
    'deb [arch=%s signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu %s stable\n' \
    "$(dpkg --print-architecture)" \
    "${UBUNTU_CODENAME:-$VERSION_CODENAME}" \
    > /etc/apt/sources.list.d/docker.list

  apt-get update
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
elif ! docker compose version >/dev/null 2>&1; then
  fail "Docker is installed but its Compose v2 plugin is missing. Install Docker Compose v2, then rerun this script."
fi

systemctl enable --now docker

if command -v ufw >/dev/null 2>&1 && ufw status | grep -q '^Status: active'; then
  ufw allow 80/tcp
  ufw allow 443/tcp
  ufw allow 443/udp
fi

cd "$REPO_DIR"
umask 077
{
  printf 'DOMAIN=%s\n' "$DOMAIN"
  printf 'VITE_SUPABASE_URL=%s\n' "$VITE_SUPABASE_URL"
  printf 'VITE_SUPABASE_ANON_KEY=%s\n' "$VITE_SUPABASE_ANON_KEY"
} > .env
chmod 600 .env

docker compose up -d --build

cat <<EOF

Deployment started.
  URL: https://${DOMAIN}
  Project directory: ${REPO_DIR}

Before opening the URL:
  - Point the domain's DNS A/AAAA record at this server.
  - Allow inbound TCP ports 80 and 443 in the server provider's firewall.
  - If using Supabase, run supabase/migration.sql and add https://${DOMAIN} to
    Authentication > URL Configuration > Site URL and Redirect URLs.

The site gets HTTPS from Caddy once DNS points here and ports 80/443 are reachable.
The tracker uses the configured Supabase project for cross-device sync; without it,
data stays in each device's own browser.

Useful commands (run from ${REPO_DIR}):
  sudo docker compose ps
  sudo docker compose logs -f
  sudo docker compose up -d --build
EOF
