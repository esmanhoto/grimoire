"""Live WebSocket connections and role-appropriate state broadcasts."""

from __future__ import annotations

import asyncio

from fastapi import WebSocket

from .combat import CombatEngine
from .pairing import UNPAIRED_CLOSE_CODE


class Hub:
    def __init__(self, engine: CombatEngine) -> None:
        self.engine = engine
        self.connections: dict[WebSocket, tuple[str, str | None]] = {}
        self.lock = asyncio.Lock()

    async def join(self, ws: WebSocket, role: str, device_id: str | None = None) -> None:
        async with self.lock:
            self.connections[ws] = (role, device_id)

    async def leave(self, ws: WebSocket) -> None:
        async with self.lock:
            self.connections.pop(ws, None)

    async def broadcast_state(self) -> None:
        full = {"type": "state", "state": self.engine.full_view()}
        projected = {"type": "state", "state": self.engine.player_view()}
        async with self.lock:
            targets = list(self.connections.items())
        for ws, (role, _device) in targets:
            try:
                await ws.send_json(full if role == "dm" else projected)
            except Exception:
                await self.leave(ws)

    def connected_devices(self) -> set[str]:
        return {device for _role, device in list(self.connections.values()) if device is not None}

    async def disconnect_devices(self, device_ids: set[str]) -> None:
        async with self.lock:
            targets = [ws for ws, (_role, device) in self.connections.items() if device in device_ids]
        for ws in targets:
            try:
                await ws.close(code=UNPAIRED_CLOSE_CODE)
            except Exception:
                pass
            await self.leave(ws)
