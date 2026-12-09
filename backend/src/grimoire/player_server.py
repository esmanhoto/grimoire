"""The player-facing side: pairing, the player socket, and the player-only server.

`player_router` is mounted on the DM app (handy on the LAN and under the
Vite dev proxy) and is the whole API of `create_player_app`, the server on
GRIMOIRE_PLAYER_PORT that a tunnel such as Tailscale Funnel exposes. That
server never reaches the DM dashboard, the campaign wiki or the DM socket.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
from pathlib import Path
from typing import Any, Iterator

import uvicorn
from fastapi import APIRouter, FastAPI, HTTPException, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .campaign import CampaignStore
from .combat import CombatEngine, CombatError
from .hub import Hub
from .pairing import UNPAIRED_CLOSE_CODE, Device, PairingError, PairingStore

COOKIE = "grimoire_player"
COOKIE_MAX_AGE = 400 * 24 * 3600  # the longest browsers keep a cookie; refreshed on every visit

log = logging.getLogger("grimoire.players")


class PairRequest(BaseModel):
    code: str
    characterId: str


def player_router(engine: CombatEngine, hub: Hub, campaign: CampaignStore, pairing: PairingStore) -> APIRouter:
    router = APIRouter()

    def party_summary() -> list[dict[str, Any]]:
        return [
            {"id": p["id"], "name": p["name"], "class": p["fields"].get("class", "")}
            for p in campaign.party()
        ]

    def me(device: Device) -> dict[str, Any]:
        return {"paired": True, "characterId": device.character_id, "party": party_summary()}

    def set_cookie(response: Response, token: str) -> None:
        response.set_cookie(COOKIE, token, max_age=COOKIE_MAX_AGE, httponly=True, samesite="lax")

    @router.get("/api/player/me")
    def player_me(request: Request, response: Response) -> dict:
        token = request.cookies.get(COOKIE)
        device = pairing.device_for(token)
        if device is None or token is None:
            return {"paired": False}
        set_cookie(response, token)
        return me(device)

    @router.get("/api/player/join/{code}")
    def join_info(code: str) -> dict:
        if not pairing.code_valid(code):
            raise HTTPException(status_code=410, detail="This QR code has expired. Ask the DM to show it again.")
        return {"party": party_summary()}

    @router.post("/api/player/pair")
    def pair(req: PairRequest, request: Request, response: Response) -> dict:
        if not any(p["id"] == req.characterId for p in campaign.party()):
            raise HTTPException(status_code=400, detail=f"no player character '{req.characterId}'")
        try:
            token, device = pairing.pair(req.code, req.characterId, request.cookies.get(COOKIE))
        except PairingError as e:
            raise HTTPException(status_code=410, detail=str(e))
        set_cookie(response, token)
        return me(device)

    @router.websocket("/ws/player")
    async def player_ws(ws: WebSocket) -> None:
        await ws.accept()
        device = pairing.device_for(ws.cookies.get(COOKIE))
        if device is None:
            await ws.close(code=UNPAIRED_CLOSE_CODE)
            return
        pairing.touch(device)
        await hub.join(ws, "player", device.id)
        try:
            await ws.send_json({"type": "state", "state": engine.player_view()})
            while True:
                msg = await ws.receive_json()
                if msg.get("type") != "action":
                    continue
                try:
                    engine.apply(msg.get("op", ""), msg.get("payload") or {}, "player", device.character_id)
                except CombatError as e:
                    await ws.send_json({"type": "error", "message": str(e)})
                    continue
                await hub.broadcast_state()
        except WebSocketDisconnect:
            pass
        finally:
            await hub.leave(ws)

    return router


def create_player_app(router: APIRouter, frontend_dist: Path) -> FastAPI:
    app = FastAPI(title="Grimoire players", docs_url=None, redoc_url=None, openapi_url=None)
    app.include_router(router)

    if not frontend_dist.is_dir():

        @app.get("/{path:path}", include_in_schema=False)
        async def no_frontend(path: str) -> JSONResponse:
            return JSONResponse({"detail": "frontend not built — run `bun run build` in frontend/"}, status_code=503)

        return app

    app.mount("/assets", StaticFiles(directory=frontend_dist / "assets"), name="assets")

    @app.get("/", include_in_schema=False)
    async def root() -> RedirectResponse:
        return RedirectResponse("/player")

    @app.get("/player", include_in_schema=False)
    @app.get("/join/{code}", include_in_schema=False)
    async def page() -> FileResponse:
        return FileResponse(frontend_dist / "index.html")

    @app.get("/{name}", include_in_schema=False)
    async def public_file(name: str) -> FileResponse:
        top_level = {p.name for p in frontend_dist.iterdir() if p.is_file()}
        if name not in top_level:
            raise HTTPException(status_code=404)
        return FileResponse(frontend_dist / name)

    return app


class _EmbeddedServer(uvicorn.Server):
    # The host uvicorn owns SIGINT/SIGTERM; grabbing them here breaks Ctrl-C and --reload.
    @contextlib.contextmanager
    def capture_signals(self) -> Iterator[None]:
        yield


@contextlib.asynccontextmanager
async def serving(app: FastAPI, host: str, port: int):  # noqa: ANN201 - async context manager
    """Run `app` on its own port for as long as the host app is up."""
    config = uvicorn.Config(app, host=host, port=port, log_config=None, timeout_graceful_shutdown=2)
    server = _EmbeddedServer(config)

    async def run() -> None:
        try:
            await server.serve()
        except SystemExit:
            log.error("player server could not start on %s:%d — is the port in use?", host, port)

    task = asyncio.create_task(run())
    try:
        yield
    finally:
        server.should_exit = True
        await task
