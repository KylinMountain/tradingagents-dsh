import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest

import baostock_daily
from export_daily import export
from provider_contract import ProviderError


class Result:
    error_code = "0"
    fields = baostock_daily.FIELDS.split(",")

    def __init__(self, rows):
        self.rows = iter(rows)

    def next(self):
        self.row = next(self.rows, None)
        return self.row is not None

    def get_row_data(self):
        return self.row


class BaoStock:
    def __init__(self, rows):
        self.rows = rows
        self.calls = []

    def login(self):
        self.calls.append("login")
        return SimpleNamespace(error_code="0")

    def query_history_k_data_plus(self, *args, **kwargs):
        self.calls.append((args, kwargs))
        return Result(self.rows)

    def logout(self):
        self.calls.append("logout")


class DailyTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.evidence = Path(tmp.name) / "base.json"
        self.output = self.evidence.with_name("daily.json")
        self.evidence.write_text(json.dumps(dict(symbol="600000.SH", asOf="2024-01-05",
            version="operator-version", items=[dict(id="obs-1", summary="Offline test input")])))

    def run_export(self, fetch):
        return export("baostock", "600000.SH", "2024-01-01", "2024-01-05",
                      self.evidence, self.output, fetcher=fetch)

    def test_offline_request_cutoff_suspension_and_stable_output(self):
        rows = [["2024-01-05","sh.600000","10","11","9","10.5","522","1"],
                ["2024-01-04","sh.600000","","","","","","0"],
                ["2024-01-03","sh.600000","10","11","9","10.2","453","1"]]
        sdk = BaoStock(rows)
        result = self.run_export(lambda *args: baostock_daily.fetch(*args, sdk=sdk))
        self.assertEqual(sdk.calls, ["login", (("sh.600000", baostock_daily.FIELDS),
            dict(start_date="2024-01-01", end_date="2024-01-05", frequency="d", adjustflag="3")), "logout"])
        self.assertEqual([(b["date"], b["volume"]) for b in result["chart"]["bars"]],
                         [("2024-01-03",453),("2024-01-05",522)])
        self.assertEqual(result["chart"]["adjustment"], "unadjusted")
        self.assertEqual(result["coverage"], {})
        self.assertEqual(result["items"], json.loads(self.evidence.read_text())["items"])
        self.assertEqual(self.output.stat().st_mode & 0o077, 0)
        first = self.output.read_bytes()
        self.run_export(lambda *args: baostock_daily.fetch(*args, sdk=BaoStock(rows)))
        self.assertEqual(first, self.output.read_bytes())

    def test_no_bars_bad_rows_and_provider_error_preserve_output(self):
        self.output.write_bytes(b"previous valid output")
        def failed(*args):
            raise ProviderError("test network failure")
        good = dict(date="2024-01-03", open=10, high=11, low=9, close=10, volume=1)
        for fetch in (lambda *_: [], failed, lambda *_: [good, good],
                      lambda *_: [dict(good, date="2024-01-06")],
                      lambda *_: [dict(good, volume=float("inf"))]):
            with self.subTest(fetch=fetch), self.assertRaises(ProviderError):
                self.run_export(fetch)
            self.assertEqual(self.output.read_bytes(), b"previous valid output")

    def test_preflight_does_not_fetch(self):
        def unreachable(*args):
            self.fail("provider contacted with invalid input")
        for symbol, start, end, target in (("600000.SZ","2024-01-01","2024-01-05",self.output),
           ("600000.SH","2024-01-01","2024-01-05",self.evidence),
           ("600000.SH","2023-01-01","2024-01-05",self.output),
           ("600000.SH","2999-01-01","2999-01-05",self.output)):
            with self.assertRaises(ProviderError):
                export("baostock", symbol, start, end, self.evidence, target, fetcher=unreachable)

    def test_wrong_returned_symbol_logs_out(self):
        sdk = BaoStock([["2024-01-05","sz.000001","10","11","9","10","522","1"]])
        with self.assertRaisesRegex(ProviderError, "inconsistent"):
            self.run_export(lambda *args: baostock_daily.fetch(*args, sdk=sdk))
        self.assertEqual(sdk.calls[-1], "logout")
        self.assertFalse(self.output.exists())
