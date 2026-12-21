import datetime as dt
import io
import runpy
import unittest
import urllib.error
from pathlib import Path
from unittest.mock import patch

update = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/update-data.py"))
day = dt.date(2026, 12, 18)


class UpdateTests(unittest.TestCase):
    def setUp(self):
        self.roster = {"twse": {"A"}, "tpex": {"B"}, "emerging": {"C", "D", "E"}}
        self.names = {c: c for c in "ABCDE"}
        self.reports = {
            "twse": {"A": ("A", "2", "10"), "D": ("D", "1", "12")},
            "tpex": {"B": ("B", "2", "11"), "E": ("E", "0", "--")},
            "emerging": {"C": ("C", "3", "14")},
        }

    def reconcile(self):
        return update["reconcile_reports"](day, self.roster, self.names, self.reports)

    def test_transfer_with_and_without_trades(self):
        quotes, moves = self.reconcile()
        self.assertEqual(moves, {"D": "twse", "E": "tpex"})
        self.assertEqual(quotes, {"A": "10", "B": "11", "C": "14", "D": "12"})

    def test_missing_rows_still_block_publication(self):
        del self.reports["twse"]["D"]
        with self.assertRaisesRegex(ValueError, "emerging"):
            self.reconcile()

    def test_wrong_name_cannot_confirm_transfer(self):
        self.names["D"] = "Other"
        with self.assertRaisesRegex(ValueError, "emerging"):
            self.reconcile()

    def test_ambiguous_market(self):
        self.reports["tpex"]["D"] = ("D", "2", "10")
        with self.assertRaisesRegex(ValueError, "多個市場"):
            self.reconcile()

    @patch("time.sleep")
    @patch("urllib.request.urlopen")
    def test_wrapped_connection_reset_retries(self, request, sleep):
        request.side_effect = [urllib.error.URLError(ConnectionResetError()), io.BytesIO(b'{"ok":true}')]
        self.assertEqual(update["get_json"]("https://example.org/"), {"ok": True})
        self.assertEqual(request.call_count, 2)
