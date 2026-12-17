import json
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "providers"))
import akshare_daily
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
