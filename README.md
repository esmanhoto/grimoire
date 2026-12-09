# Grimoire

A personal, local-first, open-source web app for running in-person D&D 5e (2024)
sessions: prep, fast in-session reference, live combat tracking with a table-side
player view, and post-session AI recaps — all running locally, no accounts, no cloud.

Not a VTT. Built for a single DM at a physical table.

## Screenshots

Combat is a panel, never a takeover — lookup and stat blocks stay on screen while
the tracker runs. Here the round is live: a concentration save is prompted inline
(no modal), Bless is ticking down on two PCs, and a goblin is hidden from the
players' view.

![Combat tracker with the monster stat block beside it](docs/images/combat.webp)

The Exploration board: universal lookup over SRD content and campaign entities,
the party bar, this session's NPCs, locations, scenes and secrets.

![Exploration dashboard](docs/images/dashboard.webp)

The Player View on a phone across the table. Players edit their own HP, AC,
conditions and initiative; enemies stay in the turn order but show only
Healthy / Bloodied / Down, and hidden enemies don't appear at all.

<img src="docs/images/player.webp" alt="Player View on a phone" width="360">

Session Prep, structured as the eight Lazy DM steps — monsters added here feed
the combat tracker, NPCs and locations become wiki entities.

![Session Prep](docs/images/prep.webp)

The campaign wiki: Markdown files on disk, cross-referenced with `[[wikilinks]]`.

![Campaign wiki](docs/images/campaign.webp)

*Screenshots use the sample campaign the app seeds on first run.*

## Architecture

- **`frontend/`** — React + Vite + TypeScript + Tailwind CSS v4 + shadcn/ui (SPA).
- **`backend/`** — Python + FastAPI. Serves the built SPA, the API, and the
  WebSocket that syncs live combat state between the DM dashboard and paired
  player phones, which use a separate player-only port (see below).
- **Storage** — campaign data as plain Markdown files on disk with `[[wikilinks]]`
  (an Obsidian-compatible vault, no Obsidian dependency).
- **AI (later milestones)** — local Whisper transcription + Ollama summarization.

See [docs/plan.md](docs/plan.md) for the full project plan.

## Development

Settings live in `.env` (see [Configuration](#configuration)); the defaults work
without one.

One command for both, with auto-reload (Vite hot reload; backend restarts on
Python or `content/*.json` changes; campaign Markdown is always read live):

```sh
scripts/dev.sh     # open http://localhost:5173 — Ctrl-C stops both
```

Or run them separately:

Frontend (bun):

```sh
cd frontend
bun install
bun run dev        # Vite dev server on :5173, proxies /api and /ws to GRIMOIRE_PORT (:8010)
```

Backend (uv):

```sh
cd backend
uv sync
uv run grimoire    # DM server on :8010 and player-only server on :8011; reads .env
```

Production-ish local run: `cd frontend && bun run build`, then start the backend
and open `http://localhost:8010`.

## Configuration

Copy the example and adjust what you need; every setting is optional:

```sh
cp .env.example .env
```

`.env` is gitignored. Both `uv run grimoire` and `scripts/dev.sh` read it, and a
variable already set in your shell wins over the file. Relative paths count from
the repo root.

| Variable | Default | |
| --- | --- | --- |
| `GRIMOIRE_HOST` | `0.0.0.0` | DM server address |
| `GRIMOIRE_PORT` | `8010` | DM server port (dashboard, API, DM socket) |
| `GRIMOIRE_CAMPAIGN_DIR` | `campaign` | campaign wiki folder; seeded with a sample campaign if missing |
| `GRIMOIRE_LISTENER_DIR` | `~/DnD Listener/sessions` | session folders that Post-Session imports digests from |
| `GRIMOIRE_PLAYER_HOST` | `0.0.0.0` | player server address; `127.0.0.1` allows a tunnel but not the LAN |
| `GRIMOIRE_PLAYER_PORT` | `8011` | player server port, the only one to expose |
| `GRIMOIRE_PLAYER_URL` | LAN address | public tunnel address used in the pairing QR |

## Player phones

Open **Player View** in the top bar and have each player scan the QR code once and
pick their character. Their phone stays paired for the whole campaign: the page
waits quietly outside combat and shows the tracker as soon as you start one, and
the player can edit only their own character. The same dialog lists paired phones
(and who is online) and unpairs them. A join code stops working 10 minutes after
the dialog closes.

Phones talk to a separate player-only server on `:8011` that serves the player
pages and nothing else: no dashboard, no campaign wiki, no DM controls. Paired
devices are stored as token hashes in `<campaign>/.grimoire/player-devices.json`.

The player server serves the built frontend, so run `bun run build` in
`frontend/` first, and again after frontend changes. That holds even when you
develop with `scripts/dev.sh`: the QR always points at the player server, not Vite.

> [!WARNING]
> Only ever expose the player port (`GRIMOIRE_PLAYER_PORT`, 8011). The DM server
> on 8010 has no login: anyone who reaches it can read your whole campaign and
> run the tracker.

**Same Wi-Fi:** nothing to set up. The QR points at `http://<your-lan-ip>:8011`.

**No shared Wi-Fi (players on mobile data):** put the player port behind an HTTPS
tunnel and set its address as `GRIMOIRE_PLAYER_URL`. Any tunnel that forwards
HTTPS and WebSockets to port 8011 works. These steps use
[Tailscale Funnel](https://tailscale.com/kb/1223/funnel), which is free and shows
players no warning page:

1. Install Tailscale and sign in. On macOS the CLI is
   `/Applications/Tailscale.app/Contents/MacOS/Tailscale` unless you installed the
   `tailscale` launcher from its settings.
2. Run `tailscale funnel --bg 8011` (on Linux you may need `sudo`). The first
   time, it prints a link to enable Funnel and HTTPS for your tailnet (MagicDNS
   must be on). It then prints your public address, e.g.
   `https://my-mac.tail1234.ts.net`, and keeps serving it across reboots. Check
   with `tailscale funnel status`; stop with `tailscale funnel reset`.
3. Put that address in `.env` and restart Grimoire:
   `GRIMOIRE_PLAYER_URL=https://my-mac.tail1234.ts.net`. The Player View dialog
   then says the QR works over mobile data.

Pairing is tied to the address the phone scanned, so once you use Funnel, keep
using it, even on nights with Wi-Fi. Players should keep the page as a browser
tab or bookmark: an iPhone Home Screen icon doesn't share Safari's cookies, so
it would not be paired.

## Content

Only SRD content (CC-licensed) is committed. Homebrew and non-SRD content loads
from local folders that are gitignored and never committed.

## License

The code is [MIT licensed](LICENSE).

Game content under `content/srd/` is from the System Reference Document 5.2.1
by Wizards of the Coast LLC, licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/legalcode) — see
[content/srd/ATTRIBUTION.md](content/srd/ATTRIBUTION.md). This project is not
affiliated with or endorsed by Wizards of the Coast.
