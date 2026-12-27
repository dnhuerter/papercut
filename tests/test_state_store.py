"""Concurrency, recovery and failures. No live Papercut library is opened."""

import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
import files  # noqa: E402
import recover  # noqa: E402
import state_store as store  # noqa: E402
from params import Refused  # noqa: E402


def request(title, revision="new", draft="a"):
    return {"draft": draft * 32, "revision": revision, "state": {"scripts": [{"id": "1", "title": title, "doc": None}]}}


class Library(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        patch = mock.patch.object(store, "STATE", self.root / "state.json")
        patch.start()
        self.addCleanup(patch.stop)
        self.backups = self.root / "backups"

    def test_existing_format_and_retry_after_missing_acknowledgement(self):
        data = request("Öffnen")
        files.write_json(store.STATE, data["state"])
        self.assertEqual(store.read(False), data["state"])
        self.assertEqual(store.save(data)["revision"], store.read(True)["revision"])
        self.assertFalse(self.backups.exists())

    def test_two_windows_cannot_overwrite_each_other(self):
        revision = store.save(request("start"))["revision"]

        def write(name):
            try:
                store.save(request(name, revision, name))
                return 200
            except Refused as exc:
                return exc.status

        with ThreadPoolExecutor(2) as pool:
            self.assertCountEqual(pool.map(write, "ab"), [200, 409])
        copies = [store.read(False), store.decode(next(self.backups.glob("conflict-*.json")).read_bytes())]
        self.assertCountEqual([c["scripts"][0]["title"] for c in copies], ["a", "b"])
        self.assertEqual(store.decode((self.backups / "previous.json").read_bytes()), request("start")["state"])

    def test_reject_invalid_or_unversioned_writes(self):
        for body in [None, {"scripts": []}, request("x", draft="/"), {**request("x"), "state": {"scripts": [None]}}]:
            with self.assertRaises(Refused):
                store.save(body)
        self.assertFalse(store.STATE.exists())

    def test_corrupt_library_survives_and_can_be_recovered(self):
        store.save(request("old"))
        source = next(self.backups.glob("state-*.json"))
        for raw in [b'{"scripts":', b'{"ok":1}', b"null"]:
            store.STATE.write_bytes(raw)
            with self.assertRaises(files.DamagedFile):
                store.save(request("new"))
            self.assertEqual(recover.restore(source), 1)
            self.assertEqual(store.STATE.read_bytes(), raw)
            recover.restore(source, True)
            self.assertEqual(store.read(False), request("old")["state"])
            self.assertIn(raw, [p.read_bytes() for p in self.backups.glob("before-restore-*")])

    def test_hourly_retention_keeps_recovery_files(self):
        for hour in range(50):
            with mock.patch.object(store.time, "strftime", return_value=f"state-202601{hour // 24 + 1:02d}-{hour % 24:02d}.json"):
                store.backup(None, b"{}")
        self.assertEqual(len(list(self.backups.glob("state-*.json"))), 48)
        self.assertTrue((self.backups / "state-20260103-01.json").exists())
        self.assertFalse((self.backups / "state-20260101-01.json").exists())

    def test_dry_run_never_creates_a_library_or_lock(self):
        backup = self.root / "backup.json"
        backup.write_bytes(store.encode(request("valid")["state"]))
        self.assertEqual(recover.restore(backup), 1)
        self.assertEqual(list(self.root.iterdir()), [backup])

    def test_invalid_backup_does_not_replace_the_library(self):
        store.save(request("ok"))
        bad = self.root / "broken.json"
        bad.write_bytes(b"{}")
        with self.assertRaises(files.DamagedFile):
            recover.restore(bad, True)
        self.assertEqual(store.read(False), request("ok")["state"])

    def test_disk_failure_keeps_old_bytes_and_no_temp_files(self):
        old = store.save(request("old"))
        with mock.patch.object(files.os, "replace", side_effect=OSError("disk full")), self.assertRaises(OSError):
            store.save(request("new", old["revision"]))
        self.assertEqual(store.read(False), request("old")["state"])
        self.assertFalse(list(self.root.rglob("tmp*")))
