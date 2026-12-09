from pathlib import Path

import pytest

import grimoire.main as main


@pytest.fixture(autouse=True)
def listener_folder(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Tests never touch the real ~/DnD Listener; the folder is absent unless a test creates it."""
    folder = tmp_path / "listener"
    monkeypatch.setattr(main, "LISTENER_SESSIONS_DIR", folder / "sessions")
    monkeypatch.setattr(main, "LISTENER_CONTEXT_FILE", folder / "campaign-context.json")
    return folder
