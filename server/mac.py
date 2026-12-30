"""What only macOS can do: its open dialog and showing a file in the Finder."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from files import AUDIO_EXT

# AppleScript's own dialogs offer either folders or files. The Mac's open panel takes both.
OPEN_PANEL = """
ObjC.import("AppKit");
function run(extensions) {
  const app = $.NSApplication.sharedApplication;
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
  const panel = $.NSOpenPanel.openPanel;
  panel.canChooseDirectories = true;
  panel.canChooseFiles = true;
  panel.allowsMultipleSelection = true;
  panel.allowedFileTypes = $(extensions.concat(["public.folder"]));
  panel.message = "Choose a folder or audio files";
  app.activateIgnoringOtherApps(true);
  const chosen = panel.runModal == $.NSModalResponseOK;
  return JSON.stringify(chosen ? ObjC.deepUnwrap(panel.URLs.valueForKey("path")) : []);
}
"""


def choose_recordings() -> list[Path]:
    """The folders and audio files picked in the Mac's own dialog, none if it was cancelled."""
    extensions = sorted(ext[1:] for ext in AUDIO_EXT)
    r = subprocess.run(["osascript", "-l", "JavaScript", "-e", OPEN_PANEL, *extensions], capture_output=True, text=True, timeout=600)
    if r.returncode:
        raise RuntimeError("Open dialog failed: " + (r.stderr.strip() or "unknown error"))
    return [Path(p).resolve() for p in json.loads(r.stdout)]


def show_in_finder(p: Path) -> None:
    subprocess.run(["open", "-R", str(p)], timeout=20)
