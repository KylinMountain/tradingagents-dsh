from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
import json
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

from baostock_runner import _fetch_verified, _result


INPUT = b'{"symbol":"600000.SH","start":"2024-01-02","end":"2024-01-05"}'
BAR = {"date": "2024-01-04", "open": 10, "high": 11, "low": 9, "close": 10, "volume": 114}


class BaostockRunnerTest(unittest.TestCase):
    def test_normalizes_provider_result_suppresses_transcript(self):
        def fetch(symbol, start, end):
            self.assertEqual((symbol, start, end), ("600000", "2024-01-02", "2024-01-05"))
            print("ordinary SDK login status")
            print("ordinary SDK log", file=sys.stderr)
            return [BAR, dict(BAR, date="2024-01-02")]
        with redirect_stdout(StringIO()) as out, redirect_stderr(StringIO()) as err:
            result = _result(INPUT, fetch)
        self.assertEqual((out.getvalue(), err.getvalue()), ("", ""))
        self.assertEqual(result, dict(version=1, symbol="600000.SH", start="2024-01-02", end="2024-01-05",
                                      bars=[dict(BAR, date="2024-01-02"), BAR]))

    def test_invalid_inputs_do_not_touch_provider(self):
        for raw in (INPUT + b" " * 513, b"[]", b'{"symbol":"600000.SH"}',
                    INPUT.replace(b".SH", b".SZ"), INPUT.replace(b"2024-01-05", b"2099-01-05"),
                    INPUT.replace(b'"start":', b'"start":"2024-01-02","start":')):
            with self.subTest(raw=raw):
                self.assertEqual(_result(raw, lambda *_: self.fail("provider contacted")),
                                 dict(version=1, error="INVALID_INPUT"))

    def test_empty_and_malformed_have_distinct_stable_errors(self):
        self.assertEqual(_result(INPUT, lambda *_: []), dict(version=1, error="NO_BARS"))

        def down(*_):
            raise ValueError("ordinary provider details not for Browser")

        for fetch in (down, lambda *_: [BAR, BAR], lambda *_: [dict(BAR, date="2024-01-08")],
                      lambda *_: [dict(BAR, volume=2**53)], lambda *_: [dict(BAR, high=float("inf"))]):
            self.assertEqual(_result(INPUT, fetch), dict(version=1, error="PROVIDER_UNAVAILABLE"))

    def test_missing_or_wrong_sdk_version_has_stable_error_without_fetch(self):
        for effect in (lambda *_: "0.9.3", lambda *_: (_ for _ in ()).throw(ImportError())):
            with patch("baostock_runner.version", side_effect=effect), \
                 patch("baostock_runner.baostock_daily.fetch") as query:
                self.assertEqual(_result(INPUT, _fetch_verified), dict(version=1, error="SDK_UNAVAILABLE"))
                query.assert_not_called()

    def test_actual_isolated_interpreter_one_line(self):
        script = Path(__file__).with_name("baostock_runner.py")
        completed = subprocess.run([sys.executable, "-I", "-B", str(script)],
                                   input=b"[]\n", capture_output=True, timeout=10, check=True)
        self.assertEqual(completed.stderr, b"")
        self.assertEqual(len(completed.stdout.splitlines()), 1)
        self.assertEqual(json.loads(completed.stdout), dict(version=1, error="INVALID_INPUT"))
