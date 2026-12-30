"""Copies of the Word files that scripts were imported from. The export makes a new document from them.

They stay when a script is deleted: a backup can bring it back, and then it needs its file."""

from __future__ import annotations

import base64
import binascii
import hashlib
import re
from pathlib import Path

from files import DATA, write_atomic
from params import Refused

ORIGINALS = DATA / "originals"
ZIP = b"PK\x03\x04"


def keep(data) -> str:
    """Saves the file once, however often it is imported. The key leads back to it."""
    try:
        raw = base64.b64decode(data, validate=True)
    except (TypeError, ValueError, binascii.Error) as exc:
        raise Refused("Invalid file") from exc
    if not raw.startswith(ZIP):
        raise Refused("Not a Word file")
    key = hashlib.sha256(raw).hexdigest()
    if not (ORIGINALS / f"{key}.docx").exists():
        write_atomic(ORIGINALS / f"{key}.docx", raw, sync=True)
    return key


def find(key) -> Path:
    file = ORIGINALS / f"{key}.docx"
    if not re.fullmatch("[0-9a-f]{64}", key or "") or not file.is_file():
        raise Refused("The original Word file is missing", 404)
    return file
