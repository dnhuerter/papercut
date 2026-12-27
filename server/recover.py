"""List and verify backups. Only --apply changes the library, after saving its exact bytes."""

from __future__ import annotations

import argparse
import time
from pathlib import Path

import state_store as store
from files import DamagedFile, write_atomic


def restore(source: Path, apply: bool = False) -> int:
    if not apply:
        return len(store.decode(source.read_bytes())["scripts"])
    with store.locked():
        raw = source.read_bytes()
        count = len(store.decode(raw)["scripts"])
        previous = store.current()
        if previous is not None:
            safety = store.STATE.parent / "backups" / f"before-restore-{time.time_ns()}.json"
            write_atomic(safety, previous, sync=True)
        write_atomic(store.STATE, raw, sync=True)
    return count


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("backup", nargs="?", type=Path, help="path to a Papercut JSON backup")
    parser.add_argument("--apply", action="store_true", help="restore after closing Papercut and its service")
    args = parser.parse_args()
    if args.backup:
        try:
            count = restore(args.backup, args.apply)
        except (OSError, DamagedFile) as exc:
            parser.error(str(exc))
        print("Restored" if args.apply else "Verified", count, "scripts")
    elif args.apply:
        parser.error("Choose a backup first.")
    else:
        for path in sorted((store.STATE.parent / "backups").glob("*.json")):
            try:
                print(path.name, len(store.decode(path.read_bytes())["scripts"]), "scripts")
            except (OSError, DamagedFile) as exc:
                print(path.name, exc)


if __name__ == "__main__":
    main()
