"""Grimoire backend: serves the built SPA, the API, and the combat WebSocket.

This server is the DM's: trusted LAN, no auth (see docs/plan.md), and its
/ws/combat socket is always the DM. Player phones pair once by QR and talk to
the player socket, which is also served alone on GRIMOIRE_PLAYER_PORT so that
port can be exposed to the internet (see player_server.py).
"""

from __future__ import annotations

import os
import socket
from collections.abc import Awaitable, Callable
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path

import uvicorn
from fastapi import FastAPI, HTTPException, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from pydantic import BaseModel

from .campaign import CampaignError, CampaignStore
from .combat import CombatEngine, CombatError
from .content import ContentStore
from .hub import Hub
from .pairing import CODE_TTL_SECONDS, PairingStore
from .player_server import create_player_app, player_router, serving
from .seed import seed_if_missing

REPO_ROOT = Path(__file__).resolve().parents[3]
FRONTEND_DIST = REPO_ROOT / "frontend" / "dist"
CAMPAIGN_DIR = Path(os.environ.get("GRIMOIRE_CAMPAIGN_DIR", REPO_ROOT / "campaign"))
PLAYER_HOST = os.environ.get("GRIMOIRE_PLAYER_HOST", "0.0.0.0")
PLAYER_PORT = int(os.environ.get("GRIMOIRE_PLAYER_PORT", "8011"))

engine = CombatEngine()
content = ContentStore(REPO_ROOT / "content")
seed_if_missing(CAMPAIGN_DIR)
campaign = CampaignStore(CAMPAIGN_DIR)
pairing = PairingStore(CAMPAIGN_DIR / ".grimoire" / "player-devices.json")
hub = Hub(engine)
players = player_router(engine, hub, campaign, pairing)
player_app = create_player_app(players, FRONTEND_DIST)


@asynccontextmanager
async def lifespan(_app: FastAPI):  # noqa: ANN201 - async context manager
    async with serving(player_app, PLAYER_HOST, PLAYER_PORT):
        yield


app = FastAPI(title="Grimoire", lifespan=lifespan)
app.include_router(players)


@app.get("/api/health")
async def health() -> dict:
    return {"ok": True, "app": "grimoire"}


def _lan_ip() -> str:
    """The machine's LAN address — what phones on the same network dial."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))  # no packets sent; just picks the route
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


def _player_base_url() -> tuple[str, bool]:
    """Where phones reach the player server, and whether that is a public
    (internet) address rather than this machine's LAN address."""
    public = os.environ.get("GRIMOIRE_PLAYER_URL", "").strip().rstrip("/")
    if public:
        return public, True
    return f"http://{_lan_ip()}:{PLAYER_PORT}", False


@app.post("/api/pairing/code")
async def pairing_code() -> dict:
    base, public = _player_base_url()
    code = pairing.issue_code()
    return {"code": code, "joinUrl": f"{base}/join/{code}", "public": public, "expiresIn": CODE_TTL_SECONDS}


@app.get("/api/pairing/devices")
async def paired_devices() -> dict:
    names = {p["id"]: p["name"] for p in campaign.party()}
    online = hub.connected_devices()
    return {
        "devices": [
            {
                "id": d.id,
                "characterId": d.character_id,
                "characterName": names.get(d.character_id, d.character_id),
                "pairedAt": d.paired_at,
                "lastSeen": d.last_seen,
                "online": d.id in online,
            }
            for d in pairing.devices
        ]
    }


@app.delete("/api/pairing/devices/{device_id}")
async def unpair_device(device_id: str) -> dict:
    if not pairing.revoke(device_id):
        raise HTTPException(status_code=404, detail=f"no paired device '{device_id}'")
    await hub.disconnect_devices({device_id})
    return {"unpaired": [device_id]}


@app.delete("/api/pairing/devices")
async def unpair_all() -> dict:
    ids = pairing.revoke_all()
    await hub.disconnect_devices(set(ids))
    return {"unpaired": ids}


@app.get("/api/combat")
async def combat_state(view: str = "dm") -> dict:
    return engine.player_view() if view == "players" else engine.full_view()


@app.get("/api/content/index")
async def content_index() -> dict:
    return {"entries": content.index, "counts": content.counts()}


@app.get("/api/tables")
async def random_tables() -> dict:
    return {"tables": content.tables}


@app.get("/api/magic-items/pool")
async def magic_items_pool() -> dict:
    from .content import magic_item_pool

    return {"items": magic_item_pool(list(content.entries["item"].values()))}


@app.get("/api/magic-items/tables")
async def magic_item_tables() -> dict:
    from .content import resolve_item_tables

    return {"tables": resolve_item_tables(content.item_tables, list(content.entries["item"].values()))}


@app.get("/api/content-files/{rel:path}")
async def content_image(rel: str) -> FileResponse:
    path = content.image(rel)
    if path is None:
        raise HTTPException(status_code=404, detail=f"no image '{rel}'")
    return FileResponse(path)


@app.get("/api/generators")
async def list_generators() -> dict:
    return {"generators": content.generators}


@app.get("/api/spells/pool")
async def spells_pool() -> dict:
    return {
        "spells": [
            {"id": e["id"], "name": e["name"], "level": e["level"], "classes": e.get("classes", [])}
            for e in content.entries["spell"].values()
        ]
    }


@app.get("/api/books")
async def list_books() -> dict:
    return {"books": [{"id": b["id"], "name": b["name"], "pageOffset": b.get("pageOffset", 0)} for b in content.books]}


@app.get("/api/books/{book_id}/file")
async def book_file(book_id: str) -> FileResponse:
    path = content.book_file(book_id)
    if path is None:
        raise HTTPException(status_code=404, detail=f"no book '{book_id}'")
    return FileResponse(path, media_type="application/pdf")


@app.get("/api/content/{kind}/{entry_id}")
async def content_entry(kind: str, entry_id: str) -> dict:
    entry = content.get(kind, entry_id)
    if entry is None:
        raise HTTPException(status_code=404, detail=f"no {kind} '{entry_id}'")
    return entry


# -- campaign wiki ----------------------------------------------------------


class EntityCreate(BaseModel):
    type: str
    name: str
    fields: dict = {}
    body: str = ""


class EntityUpdate(BaseModel):
    name: str | None = None
    fields: dict | None = None
    body: str | None = None


@app.get("/api/campaign")
async def campaign_index() -> dict:
    return {"entities": campaign.index()}


@app.get("/api/party")
async def party() -> dict:
    return {"party": campaign.party()}


@app.get("/api/campaign/{entity_id}")
async def campaign_entity(entity_id: str) -> dict:
    entity = campaign.get(entity_id)
    if entity is None:
        raise HTTPException(status_code=404, detail=f"no entity '{entity_id}'")
    return entity


@app.get("/api/campaign-files/{rel:path}")
async def campaign_image(rel: str) -> FileResponse:
    path = campaign.image(rel)
    if path is None:
        raise HTTPException(status_code=404, detail=f"no image '{rel}'")
    return FileResponse(path)


@app.get("/api/session/active")
async def session_active() -> dict:
    return {"session": campaign.active_session()}


@app.post("/api/campaign/{entity_id}/arm")
async def session_arm(entity_id: str) -> dict:
    try:
        return campaign.arm_session(entity_id)
    except CampaignError as e:
        raise HTTPException(status_code=400, detail=str(e))


class NoteAdd(BaseModel):
    text: str


@app.post("/api/session/active/notes")
async def session_add_note(req: NoteAdd) -> dict:
    active = campaign.active_session()
    if active is None:
        raise HTTPException(status_code=400, detail="no armed session")
    notes = list(active["fields"].get("notes") or [])
    notes.append({"time": datetime.now().strftime("%H:%M"), "text": req.text.strip()})
    return campaign.update(active["id"], fields={"notes": notes})


class DdbImport(BaseModel):
    idOrUrl: str


@app.post("/api/import/dndbeyond")
def import_dndbeyond(req: DdbImport) -> dict:
    from .dndbeyond import (
        ImportError_, extract_id, fetch_character, fetch_official_source_ids, map_character,
    )

    try:
        data = fetch_character(extract_id(req.idOrUrl))
        name, fields, body = map_character(data, fetch_official_source_ids())
        return campaign.create("pc", name, fields, body)
    except (ImportError_, CampaignError) as e:
        raise HTTPException(status_code=400, detail=str(e))


class DdbResync(BaseModel):
    id: str


@app.post("/api/import/dndbeyond/resync")
def resync_dndbeyond(req: DdbResync) -> dict:
    """Re-fetch an imported PC from D&D Beyond and update its DDB-owned fields.

    Local-only state survives: color, player name, temp HP, notes body, and the entity's
    id/name (combat and wikilinks reference them). Current HP carries damage
    taken across the sync; a max-HP increase raises current HP by the same
    amount.
    """
    from .dndbeyond import ImportError_, fetch_character, fetch_official_source_ids, map_character

    entity = campaign.get(req.id)
    if entity is None:
        raise HTTPException(status_code=404, detail=f"no entity '{req.id}'")
    old = entity.get("fields") or {}
    ddb_id = old.get("ddbId")
    if not ddb_id:
        raise HTTPException(status_code=400, detail="this PC wasn't imported from D&D Beyond")

    try:
        data = fetch_character(str(ddb_id))
        _name, fields, _body = map_character(data, fetch_official_source_ids())
        fields.pop("color", None)
        fields.pop("player", None)
        old_max, old_hp = old.get("maxHp"), old.get("hp")
        if isinstance(old_max, int) and isinstance(old_hp, int):
            fields["hp"] = max(0, min(fields["maxHp"], old_hp + (fields["maxHp"] - old_max)))
        return campaign.update(req.id, fields=fields)
    except (ImportError_, CampaignError) as e:
        raise HTTPException(status_code=400, detail=str(e))


LISTENER_SESSIONS_DIR = Path(
    os.environ.get("GRIMOIRE_LISTENER_DIR", Path.home() / "DnD Listener" / "sessions")
)
LISTENER_CONTEXT_FILE = LISTENER_SESSIONS_DIR.parent / "campaign-context.json"


CAMPAIGN_CHANGING_ROUTES = ("/api/campaign", "/api/import/dndbeyond", "/api/import/digest/apply")


@app.middleware("http")
async def keep_listener_context_current(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    response = await call_next(request)
    if (
        request.method != "GET"
        and response.status_code < 400
        and request.url.path.startswith(CAMPAIGN_CHANGING_ROUTES)
    ):
        sync_listener_context()
    return response


def sync_listener_context() -> None:
    from .listener import build_context, write_context

    try:
        write_context(LISTENER_CONTEXT_FILE, build_context(campaign.index(), campaign.settings()))
    except OSError as e:
        print(f"Could not update {LISTENER_CONTEXT_FILE}: {e}")


@app.get("/api/listener/sessions")
def listener_sessions() -> dict:
    from .listener import list_listener_sessions

    return {"sessions": list_listener_sessions(LISTENER_SESSIONS_DIR)}


@app.get("/api/listener/sessions/{folder}")
def listener_session_digest(folder: str) -> dict:
    from .listener import load_listener_digest

    digest = load_listener_digest(LISTENER_SESSIONS_DIR, folder)
    if digest is None:
        raise HTTPException(status_code=404, detail=f"no digest for session '{folder}'")
    return {"digest": digest}


@app.get("/api/export/context")
def export_context() -> dict:
    from .listener import build_context

    return build_context(campaign.index(), campaign.settings())


class DigestPreview(BaseModel):
    digest: dict


class DigestApply(BaseModel):
    proposals: list[dict]


@app.post("/api/import/digest/preview")
def digest_preview(req: DigestPreview) -> dict:
    from .listener import propose

    return {"proposals": propose(req.digest, campaign)}


@app.post("/api/import/digest/apply")
def digest_apply(req: DigestApply) -> dict:
    from .listener import backup_campaign

    backup = backup_campaign(campaign.root) if req.proposals else None
    results = []
    for p in req.proposals:
        try:
            if p.get("action") == "create":
                entity = campaign.create(p["type"], p["name"], p.get("fields") or {}, p.get("body") or "")
            elif p.get("action") == "update" and p.get("id"):
                entity = campaign.update(p["id"], fields=p.get("fields") or None, body=p.get("body"))
            else:
                raise CampaignError(f"malformed proposal '{p.get('key')}'")
            results.append({"key": p.get("key"), "ok": True, "id": entity["id"]})
        except (CampaignError, KeyError) as e:
            results.append({"key": p.get("key"), "ok": False, "error": str(e)})
    return {"results": results, "backup": backup}


@app.post("/api/campaign")
async def campaign_create(req: EntityCreate) -> dict:
    try:
        return campaign.create(req.type, req.name, req.fields, req.body)
    except CampaignError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.put("/api/campaign/{entity_id}")
async def campaign_update(entity_id: str, req: EntityUpdate) -> dict:
    try:
        return campaign.update(entity_id, name=req.name, fields=req.fields, body=req.body)
    except CampaignError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.delete("/api/campaign/{entity_id}")
async def campaign_delete(entity_id: str) -> dict:
    try:
        campaign.delete(entity_id)
    except CampaignError as e:
        raise HTTPException(status_code=404, detail=str(e))
    return {"deleted": entity_id}


@app.websocket("/ws/combat")
async def combat_ws(ws: WebSocket) -> None:
    await ws.accept()
    await hub.join(ws, "dm")
    try:
        await ws.send_json({"type": "state", "state": engine.full_view()})
        while True:
            msg = await ws.receive_json()
            if msg.get("type") != "action":
                continue
            try:
                engine.apply(msg.get("op", ""), msg.get("payload") or {}, "dm")
            except CombatError as e:
                await ws.send_json({"type": "error", "message": str(e)})
                continue
            await hub.broadcast_state()
    except WebSocketDisconnect:
        pass
    finally:
        await hub.leave(ws)


# -- SPA serving (production / at-the-table mode) ---------------------------

if FRONTEND_DIST.is_dir():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    async def spa(path: str):  # noqa: ANN201 - starlette response types
        candidate = (FRONTEND_DIST / path).resolve()
        if path and candidate.is_file() and candidate.is_relative_to(FRONTEND_DIST):
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")
else:

    @app.get("/", include_in_schema=False)
    async def no_frontend() -> JSONResponse:
        return JSONResponse(
            {"detail": "frontend not built — run `bun run build` in frontend/, or use the Vite dev server"},
            status_code=503,
        )


def run() -> None:
    uvicorn.run(
        "grimoire.main:app",
        host=os.environ.get("GRIMOIRE_HOST", "0.0.0.0"),
        port=int(os.environ.get("GRIMOIRE_PORT", "8010")),
    )


if __name__ == "__main__":
    run()
