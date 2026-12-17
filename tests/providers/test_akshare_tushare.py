from contextlib import redirect_stdout, redirect_stderr
from io import StringIO
from tempfile import TemporaryDirectory
import json
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "providers"))
import akshare_daily
import export_daily
from provider_contract import ProviderError
import tushare_daily

START, END = "2026-01-05", "2026-01-08"


class DailyAdaptersTest(unittest.TestCase):
    def test_akshare_uses_current_official_endpoint_unadjusted_and_lots(self):
        calls = []

        def query(**kwargs):
            calls.append(kwargs)
            return SimpleNamespace(to_dict=lambda orient: [
                {"日期": "2026-01-08", "股票代码": "600000", "开盘": 9, "最高": 10, "最低": 8, "收盘": 9.5, "成交量": 15, "成交额": 2000},
                {"日期": "2026-01-05", "股票代码": "600000", "开盘": 9, "最高": 10, "最低": 8, "收盘": 9.4, "成交量": 10},
            ])

        result = akshare_daily.fetch("600000", START, END, sdk=SimpleNamespace(stock_zh_a_hist_em=query))
        self.assertEqual(calls, [dict(symbol="600000", period="daily", start_date="20260105", end_date="20260108", adjust="")])
        self.assertEqual(result[0], dict(date=START, open=9, high=10, low=8, close=9.4, volume=1000))
        self.assertEqual(result[1]["volume"], 1500)
        self.assertNotIn("amount", result[1])

    def test_tushare_daily_matches_symbol_units_and_reordered_fields(self):
        calls = []
        def post(payload):
            calls.append(payload)
            return {"code": 0, "data": {"fields": ["trade_date", "ts_code", "vol", "close", "low", "high", "open"],
                                        "items": [["20260105", "000001.SZ", 12.5, 14.2, 13, 15, 14]]}}
        with patch.dict(tushare_daily.os.environ, {"TUSHARE_TOKEN": "test-placeholder"}, clear=True):
            result = tushare_daily.fetch("000001", START, END, sdk=post)
        self.assertEqual(calls, [dict(api_name="daily", token="test-placeholder", fields="ts_code,trade_date,open,high,low,close,vol",
                                      params=dict(ts_code="000001.SZ", start_date="20260105", end_date="20260108"))])
        self.assertEqual(result, [dict(date=START, open=14, high=15, low=13, close=14.2, volume=1250)])

    def test_https_request_uses_fixed_official_endpoint(self):
        class Response:
            def __enter__(self): return self
            def __exit__(self, *_): return False
            def read(self, maximum):
                self.assert_limit = maximum
                return b'{"code":0}'
        def open_request(request, timeout):
            self.assertEqual(request.full_url, "https://api.tushare.pro")
            self.assertEqual(request.get_method(), "POST")
            self.assertEqual(json.loads(request.data), {"api_name": "daily"})
            self.assertEqual(timeout, 20)
            return Response()
        with patch.object(tushare_daily, "build_opener", return_value=SimpleNamespace(open=open_request)) as opener:
            self.assertEqual(tushare_daily._post({"api_name": "daily"}), {"code": 0})
        self.assertIsInstance(opener.call_args.args[0], tushare_daily._NoRedirect)

    def test_decimal_volume_through_cli_and_rejection_preserves_output(self):
        fields = list(tushare_daily.FIELDS)
        args = ("--symbol", "600000.SH", "--start", START, "--end", END)
        with TemporaryDirectory() as directory:
            base = Path(directory) / "base.json"
            output = Path(directory) / "with-chart.json"
            base.write_text(json.dumps(dict(symbol="600000.SH", asOf=END, version="operator-version",
                                            items=[dict(id="obs", summary="Offline only")])))
            args += ("--evidence", str(base), "--output", str(output))
            for provider in (akshare_daily, tushare_daily):
                provider_name = provider.__name__.split("_")[0]
                original = provider.fetch
                for value, expected in [(1.14, 114), (.14, 14), ("0.014", None), (True, None)]:
                    with self.subTest(provider=provider_name, lots=value):
                        if provider is akshare_daily:
                            sdk = SimpleNamespace(stock_zh_a_hist_em=lambda **_: SimpleNamespace(to_dict=lambda **_: [
                                {"日期": START, "股票代码": "600000", "开盘": 9, "最高": 10,
                                 "最低": 8, "收盘": 9.4, "成交量": value}]))
                        else:
                            sdk = lambda _: {"code": 0, "data": {"fields": fields, "items": [
                                ["600000.SH", START.replace("-", ""), 9, 10, 8, 9.4, value]]}}
                        before = output.read_bytes() if output.exists() else None
                        with patch.object(provider, "fetch", side_effect=lambda *a: original(*a, sdk=sdk)), \
                             patch.dict(tushare_daily.os.environ, {"TUSHARE_TOKEN": "test-placeholder"}, clear=True), \
                             redirect_stdout(StringIO()), redirect_stderr(StringIO()):
                            status = export_daily.main(["--provider", provider_name, *args])
                        if expected is None:
                            self.assertEqual(status, 1)
                            self.assertEqual(output.read_bytes(), before)
                        else:
                            self.assertEqual(status, 0)
                            volume = json.loads(output.read_bytes())["chart"]["bars"][0]["volume"]
                            self.assertIs(type(volume), int)
                            self.assertEqual(volume, expected)

    def test_clear_failure_for_absent_permission_and_missing_akshare(self):
        with patch.dict(tushare_daily.os.environ, {}, clear=True):
            with self.assertRaisesRegex(ProviderError, "not set"):
                tushare_daily.fetch("600000", START, END, sdk=lambda _: self.fail("No HTTP without token"))
        with patch.dict(tushare_daily.os.environ, {"TUSHARE_TOKEN": "test-placeholder"}, clear=True):
            with self.assertRaisesRegex(ProviderError, "daily-data permission") as err:
                tushare_daily.fetch("600000", START, END, sdk=lambda _: {"code": 2002, "msg": "test-placeholder"})
        self.assertNotIn("test-placeholder", str(err.exception))
        with patch.object(akshare_daily, "import_module", side_effect=ImportError):
            with self.assertRaisesRegex(ProviderError, "optional"):
                akshare_daily.fetch("600000", START, END)

    def test_empty_provider_response_not_reported_as_trading_holiday(self):
        sdk = SimpleNamespace(stock_zh_a_hist_em=lambda **_: SimpleNamespace(to_dict=lambda **_: []))
        with self.assertRaisesRegex(ProviderError, "no daily bars"):
            akshare_daily.fetch("600000", START, END, sdk=sdk)


if __name__ == "__main__":
    unittest.main()
