"""ASGI entry point for the backend Vercel service."""
import os
import sys
from pathlib import Path

# Service bundles may start with the repository root on the import path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
os.environ.setdefault("VERCEL", "1")

from app.main import app  # noqa: E402,F401
