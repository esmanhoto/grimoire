"""The `grimoire` command: load the repo's .env, then serve the app.

Kept out of main.py on purpose: main reads its settings at import time, so
.env must be loaded before it is imported (and tests importing main never
pick up a developer's .env).
"""

from __future__ import annotations

import os
from pathlib import Path

import uvicorn
from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[3]


def run() -> None:
    load_dotenv(REPO_ROOT / ".env")  # values already set in the shell win
    uvicorn.run(
        "grimoire.main:app",
        host=os.environ.get("GRIMOIRE_HOST", "0.0.0.0"),
        port=int(os.environ.get("GRIMOIRE_PORT", "8010")),
    )
