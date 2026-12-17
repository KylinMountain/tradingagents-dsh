"""Fixed stdio bridge for the optional operator-installed BaoStock SDK."""
from contextlib import redirect_stderr, redirect_stdout
from importlib.metadata import version
import json
import math
from pathlib import Path
import re
import sys

# Python -I disables the script directory. Restore only the installed sibling modules.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import baostock_daily
from provider_contract import ProviderError, exchange_for, iso_day, validate_window

MAX_INPUT = 512
MAX_BARS = 300
REQUIRED_SDK_VERSION = "0.9.4"
BAR_KEYS = {"date", "open", "high", "low", "close", "volume"}


class _SdkUnavailable(Exception):
    pass


def _fetch_verified(symbol, start, end):
    try:
        if version("baostock") != REQUIRED_SDK_VERSION:
            raise _SdkUnavailable()
        import baostock
    except Exception:
        raise _SdkUnavailable() from None
    return baostock_daily.fetch(symbol, start, end, sdk=baostock)


def _reject_duplicates(pairs):
    value = {}
    for key, item in pairs:
        if key in value:
            raise ValueError("duplicate JSON key")
        value[key] = item
    return value


def _result(raw, fetch):
    try:
        if len(raw) > MAX_INPUT:
            raise ValueError()
        value = json.loads(raw.decode("utf-8"), object_pairs_hook=_reject_duplicates)
        if not isinstance(value, dict) or set(value) != {"symbol", "start", "end"}:
            raise ValueError()
        symbol, start, end = (value[key] for key in ("symbol", "start", "end"))
        if (not isinstance(symbol, str) or not re.fullmatch(r"[0-9]{6}\.(SH|SZ)", symbol)
                or exchange_for(symbol[:6]) != symbol[7:]):
            raise ValueError()
        validate_window(start, end)
    except (ValueError, RecursionError, ProviderError):
        return {"version": 1, "error": "INVALID_INPUT"}

    try:
        with redirect_stdout(baostock_daily.DiscardTranscript()), redirect_stderr(baostock_daily.DiscardTranscript()):
            bars = fetch(symbol[:6], start, end)
        if isinstance(bars, list) and not bars:
            return {"version": 1, "error": "NO_BARS"}
        if not isinstance(bars, list) or len(bars) > MAX_BARS:
            raise ValueError()
        seen = set()
        for bar in bars:
            if not isinstance(bar, dict) or set(bar) != BAR_KEYS:
                raise ValueError()
            day = bar["date"]
            iso_day(day)
            if not start <= day <= end or day in seen:
                raise ValueError()
            seen.add(day)
            opened, high, low, close = (bar[k] for k in ("open", "high", "low", "close"))
            volume = bar["volume"]
            if (not all(type(n) in (int, float) and math.isfinite(n) for n in (opened, high, low, close))
                    or not 0 < low <= min(opened, close) <= max(opened, close) <= high
                    or type(volume) is not int or not 0 <= volume <= 2**53 - 1):
                raise ValueError()
        return {"version": 1, "symbol": symbol, "start": start, "end": end,
                "bars": sorted(bars, key=lambda b: b["date"])}
    except _SdkUnavailable:
        return {"version": 1, "error": "SDK_UNAVAILABLE"}
    except Exception:
        # The browser/host receives no raw SDK response or local paths.
        return {"version": 1, "error": "PROVIDER_UNAVAILABLE"}


def main():
    result = _result(sys.stdin.buffer.read(MAX_INPUT + 1), _fetch_verified)
    sys.stdout.write(json.dumps(result, separators=(",", ":"), allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
