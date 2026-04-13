# Pocket Codex

Pocket Codex is a Windows-first remote bridge for Codex CLI. It keeps Codex logged in on the desktop machine, exposes the official Codex app-server over a local websocket, and gives you two client surfaces:

- an Expo Android app
- a React landing page that also acts as a browser cockpit

## Why this repo exists

The current remote-control tools around Codex are selling the same promise: monitor the session, approve work, and stay in the same flow when you leave your desk. Pocket Codex takes the stronger path:

- it wraps Codex's built-in `app-server` transport instead of scraping PTY text
- it keeps the control plane local-first
- it ships a reusable launch site with stronger SEO hooks and deploys cleanly to Surge

## Repo layout

- `apps/host`: Windows bridge that spawns `codex app-server`, pairs devices, and forwards JSON-RPC
- `apps/mobile`: Expo Android client
- `apps/site`: Vite marketing site plus browser cockpit
- `packages/protocol`: shared types and brand constants

## Quick start

```bash
npm install
npm run dev:host
npm run dev:site
npm run dev:mobile
```

Then open the browser cockpit, or launch the Expo app on Android, and connect using the websocket URL and token printed by the host.

## Free deploy

Build and deploy the landing site for free with either GitHub Pages or Surge:

```bash
npm --workspace @pocket-codex/site run build
surge ./docs pocket-codex.surge.sh
```

The default GitHub Pages path for this repo is branch-based publishing from `main` using `/docs`, which avoids GitHub Actions entirely.

## SEO wedge

These are the search terms this repo is targeting from day one:

- `codex remote control`
- `control codex from phone`
- `codex android app`
- `codex websocket bridge`
- `windows codex remote`
- `codex cli android bridge`

## Next milestones

1. Implement QR scan and deep link pairing in the Expo client.
2. Add a richer approvals renderer for command, file-change, and MCP prompts.
3. Add macOS host and iPhone client support after the Windows + Android flow is stable.
