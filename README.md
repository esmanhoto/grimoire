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
bun run dev        # Vite dev server on :5173, proxies /api and /ws to :8010
```

Backend (uv):

```sh
cd backend
uv sync
uv run grimoire    # FastAPI on :8010 (GRIMOIRE_PORT to change); serves frontend/dist if built
                   # player-only server on :8011 (GRIMOIRE_PLAYER_PORT) in the same process
```

Production-ish local run: `cd frontend && bun run build`, then start the backend
and open `http://localhost:8010`.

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

**Same Wi-Fi:** nothing to set up. The QR points at `http://<your-lan-ip>:8011`.

**No shared Wi-Fi (players on mobile data):** expose the player port with
[Tailscale Funnel](https://tailscale.com/kb/1223/funnel) (free):

1. Install Tailscale and sign in. On macOS the CLI is
   `/Applications/Tailscale.app/Contents/MacOS/Tailscale` unless you installed the
   `tailscale` launcher from its settings.
2. Run `tailscale funnel --bg 8011`. The first time, it opens a page to enable
   Funnel and HTTPS for your tailnet (MagicDNS must be on). It then prints your
   public address, e.g. `https://my-mac.tail1234.ts.net`, and keeps serving it
   across reboots. Check with `tailscale funnel status`; stop with
   `tailscale funnel reset`.
3. Start Grimoire with that address so the QR uses it:
   `export GRIMOIRE_PLAYER_URL=https://my-mac.tail1234.ts.net` (put it in your shell
   profile).

Pairing is tied to the address the phone scanned, so once you use Funnel, keep
using it, even on nights with Wi-Fi. Players should keep the page as a browser
tab or bookmark: an iPhone Home Screen icon doesn't share Safari's cookies, so
it would not be paired.

| Variable | Default | |
| --- | --- | --- |
| `GRIMOIRE_PLAYER_PORT` | `8011` | player-only server port |
| `GRIMOIRE_PLAYER_HOST` | `0.0.0.0` | set `127.0.0.1` to allow only the tunnel, not the LAN |
| `GRIMOIRE_PLAYER_URL` | LAN address | public address put in the QR code |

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
