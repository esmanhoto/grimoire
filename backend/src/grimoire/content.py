"""SRD + homebrew content store.

Loads the committed SRD 5.2.1 JSON (content/srd/) and any local homebrew
files (content/homebrew/, gitignored) at startup, plus random tables from
tables.json, magic-item-tables.json and generators.json in either folder. Homebrew files mirror the
SRD filenames (spells.json, monsters.json, magic-items.json, rules.json)
and are treated identically — no second-class content.

Served two ways: a lightweight index the frontend fuzzy-searches locally
(instant, offline), and full entries fetched by id on demand.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

KIND_FILES = {
    "spell": "spells.json",
    "monster": "monsters.json",
    "item": "magic-items.json",
    "rule": "rules.json",
    "feature": "features.json",
    "gear": "equipment.json",
}


def _meta_line(kind: str, e: dict[str, Any]) -> str:
    if kind == "spell":
        lvl = "Cantrip" if e["level"] == 0 else f"Lvl {e['level']}"
        return f"{lvl} · {e['school']}"
    if kind == "monster":
        return f"CR {e['cr']} · {e['type']}"
    if kind == "item":
        return f"{e['itemType']} · {e['rarity']}"
    if kind == "feature":
        origin = e.get("origin") or "Feature"
        if e.get("source") == "class" and e.get("level"):
            return f"{origin} {e['level']}"
        if e.get("source") == "species":
            return f"{origin} trait"
        return origin
    if kind == "gear":
        return e.get("category") or "Gear"
    return e.get("tag") or "Rule"


IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp", ".gif"}

RARITY = re.compile(r"\b(Very Rare|Legendary|Uncommon|Rare|Common)\b")
RANGE = re.compile(r"\d+(?:[–-]\d+)?")
TABLE_ROW = re.compile(r"<tr>(.*?)</tr>", re.S)
TABLE_CELL = re.compile(r"<td>(.*?)</td>", re.S)
INLINE_VARIANT = re.compile(r"[_*]{1,2}([^_*\n]+?) \((Very Rare|Legendary|Uncommon|Rare|Common)\)\.?[_*]{1,2}")


def _variants(item: dict[str, Any]) -> list[tuple[str, str]]:
    """(name, rarity) pairs for an item whose rarity varies by type or potency."""
    found: list[tuple[str, str]] = []
    for row in TABLE_ROW.findall(item["body"]):
        cells = [c.strip() for c in TABLE_CELL.findall(row)]
        rarity = next((c for c in cells if RARITY.fullmatch(c)), None)
        if not cells or rarity is None:
            continue
        rolled = RANGE.fullmatch(cells[0]) and len(cells) > 1 and not RARITY.fullmatch(cells[1])
        label = cells[1] if rolled else cells[0]
        if label.split(" ")[0].lower().rstrip("s") == item["name"].split(" ")[0].lower().rstrip("s"):
            found.append((label, rarity))
        else:
            level = f"level {label}" if label.isdigit() else label
            found.append((f"{item['name']} ({level})", rarity))
    if not found:
        found = [(f"{item['name']} ({label})", rarity) for label, rarity in INLINE_VARIANT.findall(item["body"])]
    return found


def magic_item_pool(items: list[dict[str, Any]]) -> list[dict[str, str]]:
    """Every magic item at a single rarity, with varying-rarity items split into their variants."""
    pool = []
    for item in items:
        rarity = RARITY.search(item.get("rarity") or "")
        if rarity and "Rarity Varies" not in item["rarity"]:
            pairs = [(item["name"], rarity.group(1))]
        else:
            pairs = _variants(item)
        pool += [
            {
                "id": item["id"],
                "name": name,
                "rarity": r,
                "itemType": item.get("itemType", ""),
                "source": item["contentSource"],
                "book": item.get("book", ""),
            }
            for name, r in pairs
        ]
    return pool


ITEM_ALIASES = {
    "apparatus of kwalish": "apparatus of the crab",
    "deck of many things": "mysterious deck",
    "quiver of ehlonna": "efficient quiver",
    "iron bands of bilarro": "iron bands",
}


def _item_keys(name: str) -> set[str]:
    n = name.replace("’", "'").lower().strip()
    keys = {n, re.sub(r"\s*\(.*\)$", "", n), re.sub(r", \+\d.*$", "", n), re.sub(r"^potions ", "potion ", n)}
    keys |= {ITEM_ALIASES.get(k, k) for k in keys}
    return keys | {re.sub(r"^[\w-]+'s ", "", k) for k in keys}


def resolve_item_tables(tables: list[dict[str, Any]], items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Attach the matching item entry id (or None) to every row, by printed name."""
    by_key: dict[str, str] = {}
    for item in items:
        for key in _item_keys(item["name"]):
            by_key.setdefault(key, item["id"])
    return [
        {**t, "rows": [{**r, "ref": next((by_key[k] for k in _item_keys(r["item"]) if k in by_key), None)} for r in t["rows"]]}
        for t in tables
    ]


class ContentStore:
    def __init__(self, content_dir: Path) -> None:
        self.content_dir = content_dir
        self.homebrew_images = (content_dir / "homebrew" / "images").resolve()
        self.entries: dict[str, dict[str, dict[str, Any]]] = {k: {} for k in KIND_FILES}
        self.index: list[dict[str, str]] = []
        self.tables: list[dict[str, Any]] = []
        self.item_tables: list[dict[str, Any]] = []
        self.books: list[dict[str, Any]] = []
        self.generators: list[dict[str, Any]] = []
        for source in ("srd", "homebrew"):
            for fname, dest in (
                ("tables.json", self.tables),
                ("magic-item-tables.json", self.item_tables),
                ("books.json", self.books),
                ("generators.json", self.generators),
            ):
                path = content_dir / source / fname
                if path.is_file():
                    dest += json.loads(path.read_text(encoding="utf-8"))
            base = content_dir / source
            for kind, fname in KIND_FILES.items():
                path = base / fname
                if not path.is_file():
                    continue
                for e in json.loads(path.read_text(encoding="utf-8")):
                    # provenance (srd vs homebrew) — must not clobber an
                    # entry's own "source" field (feature classification)
                    e["contentSource"] = source
                    self.entries[kind][e["id"]] = e
        for kind, by_id in self.entries.items():
            for e in by_id.values():
                self.index.append(
                    {"id": e["id"], "name": e["name"], "kind": kind, "meta": _meta_line(kind, e)}
                )

    def get(self, kind: str, entry_id: str) -> dict[str, Any] | None:
        return self.entries.get(kind, {}).get(entry_id)

    def image(self, rel: str) -> Path | None:
        path = (self.homebrew_images.parent / rel).resolve()
        if not path.is_relative_to(self.homebrew_images) or path.suffix.lower() not in IMAGE_SUFFIXES or not path.is_file():
            return None
        return path

    def book_file(self, book_id: str) -> Path | None:
        book = next((b for b in self.books if b["id"] == book_id), None)
        if book is None:
            return None
        path = (self.content_dir / Path(book["file"]).expanduser()).resolve()
        return path if path.suffix.lower() == ".pdf" and path.is_file() else None

    def counts(self) -> dict[str, int]:
        return {k: len(v) for k, v in self.entries.items()}
