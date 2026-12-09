"""Player devices paired to the campaign by scanning the DM's QR code.

The QR carries a short-lived join code. A phone trades it, plus the PC it
plays, for a long-lived device token kept in a cookie; from then on it can
open the player view for the rest of the campaign. Only token hashes are
stored, so the file is safe inside a git-backed campaign folder.
"""

from __future__ import annotations

import hashlib
import json
import secrets
import time
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

CODE_TTL_SECONDS = 10 * 60

# WebSocket close code telling a player page its device is not (or no longer) paired.
UNPAIRED_CLOSE_CODE = 4401


class PairingError(ValueError):
    pass


@dataclass
class Device:
    id: str
    token_hash: str
    character_id: str
    paired_at: str
    last_seen: str


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class PairingStore:
    def __init__(self, path: Path, clock: Callable[[], float] = time.monotonic) -> None:
        self.path = path
        self.clock = clock
        self.codes: dict[str, float] = {}
        self.devices: list[Device] = self._load()

    def _load(self) -> list[Device]:
        if not self.path.is_file():
            return []
        raw = json.loads(self.path.read_text(encoding="utf-8"))
        return [Device(**d) for d in raw.get("devices", [])]

    def _save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps({"devices": [asdict(d) for d in self.devices]}, indent=2), encoding="utf-8")
        tmp.replace(self.path)

    # -- join codes (in memory only: a restart closes the door) ---------------

    def issue_code(self) -> str:
        now = self.clock()
        self.codes = {c: exp for c, exp in self.codes.items() if exp > now}
        code = secrets.token_urlsafe(9)
        self.codes[code] = now + CODE_TTL_SECONDS
        return code

    def code_valid(self, code: str) -> bool:
        expires = self.codes.get(code)
        return expires is not None and expires > self.clock()

    # -- devices ---------------------------------------------------------------

    def pair(self, code: str, character_id: str, current_token: str | None) -> tuple[str, Device]:
        """Pair a device to a PC. A device that is already paired keeps its
        token and just switches character."""
        if not self.code_valid(code):
            raise PairingError("This QR code has expired. Ask the DM to show it again.")
        existing = self.device_for(current_token)
        if existing is not None and current_token is not None:
            existing.character_id = character_id
            existing.last_seen = _now()
            self._save()
            return current_token, existing
        token = secrets.token_urlsafe(32)
        device = Device(
            id=f"d-{secrets.token_hex(4)}",
            token_hash=_hash(token),
            character_id=character_id,
            paired_at=_now(),
            last_seen=_now(),
        )
        self.devices.append(device)
        self._save()
        return token, device

    def device_for(self, token: str | None) -> Device | None:
        if not token:
            return None
        wanted = _hash(token)
        return next((d for d in self.devices if secrets.compare_digest(d.token_hash, wanted)), None)

    def touch(self, device: Device) -> None:
        device.last_seen = _now()
        self._save()

    def revoke(self, device_id: str) -> bool:
        kept = [d for d in self.devices if d.id != device_id]
        if len(kept) == len(self.devices):
            return False
        self.devices = kept
        self._save()
        return True

    def revoke_all(self) -> list[str]:
        ids = [d.id for d in self.devices]
        self.devices = []
        self._save()
        return ids
