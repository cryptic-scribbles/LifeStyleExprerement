#!/usr/bin/env bash
set -Eeuo pipefail

fail() {
  printf 'Error: %s\n' "$*" >&2
  exit 1
}

if [[ ${EUID} -ne 0 ]]; then
  fail "Run with sudo from the repository directory: sudo bash deploy-ubuntu.sh"
fi

if [[ ! -r /etc/os-release ]]; then
  fail "Cannot identify this operating system."
fi

. /etc/os-release
[[ ${ID:-} == ubuntu ]] || fail "This script supports Ubuntu only."

REPO_DIR="$(git -C "$PWD" rev-parse --show-toplevel 2>/dev/null)" ||
  fail "Run this script from inside a clone of the tracker repository."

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

cd "$REPO_DIR"
docker compose up -d --build

for attempt in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:8080/api/health >/dev/null; then
    break
  fi
  if [[ "$attempt" -eq 30 ]]; then
    docker compose logs --tail=80 app >&2
    fail "The tracker server did not become healthy."
  fi
  sleep 2
done

cat <<'EOF'

Deployment started.
  The app listens on port 8080 on all network interfaces.
  Open http://<server-address>:8080 from a device that can reach this server.
  The SQLite database is stored in the Docker volume "100-day-year-tracker_tracker_data".

The deployment script does not configure HTTPS, a firewall, or network access controls.
Restrict port 8080 to trusted devices. HTTPS is required for PWA installation and offline
service-worker support when accessing the app remotely.

Useful commands (run from the repository directory):
  sudo docker compose ps
  sudo docker compose logs -f
  sudo docker compose up -d --build
EOF
