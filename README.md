# 100 Day Year Tracker

A mobile-first, installable PWA for three 100-day challenges, their breaks, and a permanent year-by-year record.

## Self-host on Ubuntu

The app and its SQLite database run on your Ubuntu machine. Docker publishes the app on port `8080` on all network interfaces. This repository does not configure a domain, HTTPS, firewall, reverse proxy, or network access policy.

1. Push this repository to GitHub. From an SSH session on Ubuntu, clone it (configure a GitHub SSH deploy key first if the repository is private):

   ```sh
   sudo apt-get update && sudo apt-get install -y git
   git clone git@github.com:cryptic-scribbles/LifeStyleExprerement.git
   cd LifeStyleExprerement
   sudo bash deploy-ubuntu.sh
   ```

2. Open `http://<server-address>:8080` from a device that can reach the server. Provide HTTPS separately if you want browser installation and service-worker offline support over a remote connection.

The central database lives in the Docker volume `100-day-year-tracker_tracker_data`. Each browser keeps its own local offline copy. When the server is reachable, edits sync automatically; each successful sync also updates a separate latest-data snapshot for that browser/device in the server database. If the server is offline while the app is open, it retries periodically and syncs when the server responds; if the app is closed, it syncs the next time it is opened. Back up the database volume and use **Settings → Export JSON** for an additional portable backup.

Anyone who can reach port `8080` can read and modify tracker data; the API does not provide app-level login. Restrict access to trusted devices using your network firewall or an HTTPS reverse proxy. The SQLite database is not end-to-end encrypted, and anyone with root access or access to the Docker volume can read it.

After pulling app updates, rerun `sudo bash deploy-ubuntu.sh` from the repository directory to rebuild. Docker Compose keeps the SQLite volume when recreating the app container.

## Run locally

```sh
npm install
npm run dev
```

The local Vite development server has no `/api` backend, so it uses browser-local storage only. The self-hosted Docker image runs the API and SQLite database alongside the production frontend.

## Data and privacy

No hosted database, analytics, or external font service is used. Tracker records are stored in SQLite on the Ubuntu machine and cached in each device's browser for offline use. The JSON import/export tools are available under **Settings**. Imports merge records instead of removing existing entries.
