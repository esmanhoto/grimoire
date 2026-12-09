import json
from pathlib import Path

import pytest

from grimoire.pairing import CODE_TTL_SECONDS, PairingError, PairingStore


class Clock:
    def __init__(self) -> None:
        self.t = 1000.0

    def __call__(self) -> float:
        return self.t


def test_codes_expire(tmp_path: Path):
    clock = Clock()
    store = PairingStore(tmp_path / "devices.json", clock)
    code = store.issue_code()
    assert store.code_valid(code)
    clock.t += CODE_TTL_SECONDS + 1
    assert not store.code_valid(code)
    with pytest.raises(PairingError):
        store.pair(code, "pc-ilyana", None)


def test_several_codes_can_be_live_at_once(tmp_path: Path):
    store = PairingStore(tmp_path / "devices.json")
    first, second = store.issue_code(), store.issue_code()
    assert store.code_valid(first) and store.code_valid(second)


def test_devices_survive_a_restart_and_only_hashes_are_stored(tmp_path: Path):
    path = tmp_path / ".grimoire" / "devices.json"
    store = PairingStore(path)
    token, device = store.pair(store.issue_code(), "pc-ilyana", None)

    assert token not in path.read_text()
    reloaded = PairingStore(path)
    assert reloaded.device_for(token).id == device.id
    assert reloaded.device_for("forged") is None
    assert reloaded.device_for(None) is None


def test_revoke(tmp_path: Path):
    store = PairingStore(tmp_path / "devices.json")
    a, dev_a = store.pair(store.issue_code(), "pc-ilyana", None)
    b, _ = store.pair(store.issue_code(), "pc-kaervek", None)
    assert store.revoke(dev_a.id)
    assert not store.revoke(dev_a.id)
    assert store.device_for(a) is None and store.device_for(b) is not None
    assert len(store.revoke_all()) == 1
    assert json.loads((tmp_path / "devices.json").read_text()) == {"devices": []}
