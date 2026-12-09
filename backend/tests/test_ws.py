from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

import grimoire.main as main
from grimoire.pairing import UNPAIRED_CLOSE_CODE
from grimoire.seed import seed_if_missing


@pytest.fixture(autouse=True)
def fresh(tmp_path: Path, monkeypatch):
    main.engine.state = type(main.engine.state)()  # reset singleton state between tests
    seed_if_missing(tmp_path / "campaign")
    monkeypatch.setattr(main.campaign, "root", tmp_path / "campaign")
    monkeypatch.setattr(main.pairing, "path", tmp_path / "player-devices.json")
    monkeypatch.setattr(main.pairing, "devices", [])
    monkeypatch.setattr(main.pairing, "codes", {})


@pytest.fixture
def pc_id() -> str:
    return main.campaign.party()[0]["id"]


def paired(client: TestClient, character_id: str) -> TestClient:
    code = client.post("/api/pairing/code").json()["code"]
    r = client.post("/api/player/pair", json={"code": code, "characterId": character_id})
    assert r.status_code == 200, r.text
    return client


def start(dm, pc_ref: str) -> dict:
    dm.send_json(
        {
            "type": "action",
            "op": "start_combat",
            "payload": {
                "combatants": [
                    {"name": "Ilyana", "kind": "pc", "ref": pc_ref, "ac": 14, "hp": 46, "maxHp": 52},
                    {"name": "Brother", "kind": "pc", "ref": "pc-someone-else", "ac": 12, "hp": 30, "maxHp": 30},
                    {"name": "Goblin", "kind": "monster", "ref": "m-goblin", "ac": 15, "hp": 7, "maxHp": 7},
                ]
            },
        }
    )
    return dm.receive_json()["state"]


def test_health():
    client = TestClient(main.app)
    assert client.get("/api/health").json()["ok"] is True


def test_ws_two_way_sync_with_projection(pc_id: str):
    dm_client = TestClient(main.app)
    player_client = paired(TestClient(main.app), pc_id)
    with dm_client.websocket_connect("/ws/combat") as dm, player_client.websocket_connect("/ws/player") as player:
        assert dm.receive_json()["type"] == "state"
        assert player.receive_json()["type"] == "state"

        dm_state = start(dm, pc_id)
        player_state = player.receive_json()["state"]
        assert dm_state["active"] and player_state["active"]

        gob_dm = next(c for c in dm_state["combatants"] if c["name"] == "Goblin")
        assert gob_dm["hp"] == 7  # DM sees numbers
        gob_pl = next(c for c in player_state["combatants"] if c["name"] == "Goblin")
        assert "hp" not in gob_pl and gob_pl["status"] == "Healthy"

        # player edits their own PC; DM sees it live
        mine = next(c["id"] for c in player_state["combatants"] if c.get("ref") == pc_id)
        player.send_json({"type": "action", "op": "apply_hp_delta", "payload": {"id": mine, "delta": -7}})
        dm_state = dm.receive_json()["state"]
        player.receive_json()
        assert next(c for c in dm_state["combatants"] if c["id"] == mine)["hp"] == 39

        # ...but not someone else's PC, nor the monster
        theirs = next(c["id"] for c in player_state["combatants"] if c["name"] == "Brother")
        for target in (theirs, gob_pl["id"]):
            player.send_json({"type": "action", "op": "apply_hp_delta", "payload": {"id": target, "delta": -5}})
            assert player.receive_json()["type"] == "error"


def test_dm_socket_ignores_a_claimed_player_role():
    with TestClient(main.app).websocket_connect("/ws/combat?role=player") as dm:
        dm.receive_json()
        state = start(dm, "pc-x")
        assert next(c for c in state["combatants"] if c["name"] == "Goblin")["hp"] == 7


def test_unpaired_player_socket_is_closed():
    with pytest.raises(WebSocketDisconnect) as closed:
        with TestClient(main.app).websocket_connect("/ws/player") as ws:
            ws.receive_json()
    assert closed.value.code == UNPAIRED_CLOSE_CODE


def test_outside_combat_players_receive_nothing(pc_id: str):
    dm_client = TestClient(main.app)
    player_client = paired(TestClient(main.app), pc_id)
    with dm_client.websocket_connect("/ws/combat") as dm, player_client.websocket_connect("/ws/player") as player:
        dm.receive_json()
        assert player.receive_json()["state"] == {"active": False, "round": 1, "turnId": None, "combatants": []}
        start(dm, pc_id)
        assert player.receive_json()["state"]["combatants"]
        dm.send_json({"type": "action", "op": "end_combat", "payload": {}})
        dm.receive_json()
        assert player.receive_json()["state"]["combatants"] == []


def test_unpairing_kicks_a_connected_device(pc_id: str):
    dm_client = TestClient(main.app)
    player_client = paired(TestClient(main.app), pc_id)
    with player_client.websocket_connect("/ws/player") as player:
        player.receive_json()
        device = dm_client.get("/api/pairing/devices").json()["devices"][0]
        assert device["characterId"] == pc_id and device["online"]
        assert dm_client.delete(f"/api/pairing/devices/{device['id']}").status_code == 200
        with pytest.raises(WebSocketDisconnect) as closed:
            player.receive_json()
        assert closed.value.code == UNPAIRED_CLOSE_CODE
    assert player_client.get("/api/player/me").json() == {"paired": False}


def test_pairing_flow(pc_id: str):
    dm = TestClient(main.app)
    phone = TestClient(main.app)
    assert phone.get("/api/player/me").json() == {"paired": False}
    assert phone.get("/api/player/join/not-a-code").status_code == 410

    issued = dm.post("/api/pairing/code").json()
    assert issued["joinUrl"].endswith(f"/join/{issued['code']}")
    party = phone.get(f"/api/player/join/{issued['code']}").json()["party"]
    assert pc_id in [p["id"] for p in party]
    assert set(party[0]) == {"id", "name", "class"}

    bad = phone.post("/api/player/pair", json={"code": issued["code"], "characterId": "npc-nope"})
    assert bad.status_code == 400
    me = phone.post("/api/player/pair", json={"code": issued["code"], "characterId": pc_id}).json()
    assert me["paired"] and me["characterId"] == pc_id
    assert phone.get("/api/player/me").json()["characterId"] == pc_id

    # re-scanning switches character on the same device instead of adding one
    other = next(p["id"] for p in party if p["id"] != pc_id)
    phone.post("/api/player/pair", json={"code": issued["code"], "characterId": other})
    devices = dm.get("/api/pairing/devices").json()["devices"]
    assert [d["characterId"] for d in devices] == [other]

    assert dm.delete("/api/pairing/devices").json()["unpaired"] == [devices[0]["id"]]
    assert phone.get("/api/player/me").json() == {"paired": False}


def test_player_app_exposes_only_player_routes(pc_id: str):
    dm = TestClient(main.app)
    phone = TestClient(main.player_app)
    code = dm.post("/api/pairing/code").json()["code"]
    assert phone.post("/api/player/pair", json={"code": code, "characterId": pc_id}).status_code == 200
    assert phone.get("/api/player/me").json()["paired"]
    for path in ("/api/party", "/api/campaign", "/api/combat", "/api/pairing/devices", "/docs", "/openapi.json"):
        assert phone.get(path).status_code in (404, 503), path
    assert phone.post("/api/pairing/code").status_code in (404, 405, 503)
    with pytest.raises(WebSocketDisconnect):
        with phone.websocket_connect("/ws/combat") as ws:
            ws.receive_json()
