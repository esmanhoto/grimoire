import json


from fastapi.testclient import TestClient

import grimoire.main as main

client = TestClient(main.app)


def test_content_counts():
    counts = main.content.counts()
    assert counts["spell"] >= 300
    assert counts["monster"] >= 300
    assert counts["item"] >= 200
    assert counts["rule"] >= 100


def test_index_and_detail_roundtrip():
    index = client.get("/api/content/index").json()["entries"]
    fireball = next(e for e in index if e["name"] == "Fireball")
    assert fireball["kind"] == "spell"
    assert fireball["meta"] == "Lvl 3 · Evocation"

    detail = client.get(f"/api/content/spell/{fireball['id']}").json()
    assert detail["concentration"] is False
    assert "20-foot-radius" in detail["body"]


def test_monster_detail_has_tracker_fields():
    gob = client.get("/api/content/monster/monster-goblin-warrior").json()
    assert (gob["ac"], gob["hp"], gob["initiativeBonus"], gob["cr"]) == (15, 10, 2, "1/4")


def test_missing_entry_404():
    assert client.get("/api/content/spell/spell-nope").status_code == 404


def test_homebrew_images_stay_inside_images_dir(tmp_path, monkeypatch):
    from grimoire.content import ContentStore

    (tmp_path / "homebrew" / "images").mkdir(parents=True)
    (tmp_path / "homebrew" / "images" / "lurker.jpg").write_bytes(b"\xff\xd8")
    (tmp_path / "homebrew" / "monsters.json").write_text("[]")
    store = ContentStore(tmp_path)
    monkeypatch.setattr(main, "content", store)
    assert client.get("/api/content-files/images/lurker.jpg").content == b"\xff\xd8"
    assert client.get("/api/content-files/monsters.json").status_code == 404
    assert client.get("/api/content-files/images/../monsters.json").status_code == 404


def test_tables_load_from_homebrew(tmp_path):
    from grimoire.content import ContentStore

    (tmp_path / "homebrew").mkdir()
    table = {"id": "t", "name": "T", "die": "d4", "rows": [{"min": 1, "max": 4, "text": "x"}]}
    (tmp_path / "homebrew" / "tables.json").write_text(json.dumps([table]))
    assert ContentStore(tmp_path).tables == [table]
    assert ContentStore(tmp_path / "missing").tables == []


def test_magic_item_pool_splits_varying_rarity():
    pool = client.get("/api/magic-items/pool").json()["items"]
    by_name = {i["name"]: i["rarity"] for i in pool}
    assert by_name["Potion of Healing"] == "Common"
    assert by_name["Potion of Healing (greater)"] == "Uncommon"
    assert by_name["Spell Scroll (level 1)"] == "Common"
    assert by_name["Spell Scroll (level 9)"] == "Legendary"
    assert by_name["Feather Token (Bird)"] == "Rare"
    assert by_name["Ioun Stone (Absorption)"] == "Very Rare"
    assert "Potions of Healing" not in by_name


def test_item_table_rows_resolve_to_entries_by_printed_name():
    from grimoire.content import resolve_item_tables

    items = [
        {"id": "item-weapon", "name": "Weapon, +1, +2, or +3"},
        {"id": "item-healing", "name": "Potions of Healing"},
        {"id": "item-haversack", "name": "Handy Haversack"},
        {"id": "item-luck", "name": "Stone of Good Luck (Luckstone)"},
    ]
    names = ["Weapon, +2", "Potion of Healing (greater)", "Heward's Handy Haversack", "Stone of Good Luck", "Nope"]
    tables = [{"theme": "Arcana", "rarity": "Rare", "rows": [{"min": i, "max": i, "item": n} for i, n in enumerate(names)]}]
    refs = [r["ref"] for r in resolve_item_tables(tables, items)[0]["rows"]]
    assert refs == ["item-weapon", "item-healing", "item-haversack", "item-luck", None]


def test_book_file_serves_only_listed_pdfs(tmp_path):
    from grimoire.content import ContentStore

    (tmp_path / "homebrew").mkdir()
    (tmp_path / "book.pdf").write_bytes(b"%PDF-1.4")
    (tmp_path / "notes.txt").write_text("x")
    (tmp_path / "homebrew" / "books.json").write_text(json.dumps([
        {"id": "dmg", "name": "DMG", "file": "book.pdf", "pageOffset": 4},
        {"id": "txt", "name": "Notes", "file": "notes.txt"},
    ]))
    store = ContentStore(tmp_path)
    assert store.book_file("dmg") == (tmp_path / "book.pdf").resolve()
    assert store.book_file("txt") is None
    assert store.book_file("missing") is None


def test_generators_and_spell_pool_endpoints():
    client = TestClient(main.app)
    assert isinstance(client.get("/api/generators").json()["generators"], list)
    spells = client.get("/api/spells/pool").json()["spells"]
    assert spells and {"id", "name", "level", "classes"} <= set(spells[0])
