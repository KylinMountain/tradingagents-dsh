"""Manually attach an authorized provider's daily chart to existing evidence."""
import argparse
import hashlib
import importlib
import json
import math
import os
from pathlib import Path
import re
import sys
import tempfile

from provider_contract import ProviderError, exchange_for, iso_day, validate_window

SOURCES = {"baostock": "BaoStock daily", "akshare": "AKShare / Eastmoney daily",
           "tushare": "Tushare daily"}
MAX_PACKET = 48_000
BAR_KEYS = {"date", "open", "high", "low", "close", "volume"}


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True,
                      separators=(",", ":")).encode("utf-8")


def read_base(path, symbol, as_of):
    try:
        with path.open("rb") as stream:
            raw = stream.read(MAX_PACKET + 1)
        base = json.loads(raw) if len(raw) <= MAX_PACKET else None
    except (OSError, ValueError):
        raise ProviderError("cannot read the base evidence JSON") from None
    if (not isinstance(base, dict) or set(base) - {"symbol", "asOf", "version", "items", "coverage", "chart"}
            or base.get("symbol") != symbol or base.get("asOf") != as_of
            or not re.fullmatch(r"[A-Za-z0-9_-]{12,128}", str(base.get("version", "")))
            or not isinstance(base.get("version"), str)):
        raise ProviderError("base evidence must match the symbol and cutoff, with a valid version")
    ids = set()
    items = base.get("items")
    if not isinstance(items, list) or not 1 <= len(items) <= 50:
        raise ProviderError("base evidence must include 1–50 operator-authored items")
    for item in items:
        if (not isinstance(item, dict) or set(item) != {"id", "summary"}
                or not isinstance(item["id"], str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", item["id"])
                or item["id"] in ids or not isinstance(item["summary"], str)
                or not item["summary"].strip() or len(item["summary"].encode("utf-16-le")) > 2400):
            raise ProviderError("invalid or duplicate base evidence item")
        ids.add(item["id"])
    coverage = base.get("coverage", {})
    if (not isinstance(coverage, dict) or len(coverage) > 32 or any(
        not re.fullmatch(r"[a-z][a-z0-9_]{0,39}", key) or value not in ("available", "missing")
        for key, value in coverage.items()
    )):
        raise ProviderError("invalid base evidence coverage")
    return base


def export(provider, symbol, start, end, evidence, output, *, fetcher=None):
    if not re.fullmatch(r"[0-9]{6}\.(SH|SZ)", symbol) or exchange_for(symbol[:6]) != symbol[7:]:
        raise ProviderError("use a supported stock code with explicit matching .SH or .SZ")
    validate_window(start, end)
    if provider not in SOURCES:
        raise ProviderError("unsupported daily provider")
    if output.resolve() == evidence.resolve() or (output.exists() and output.samefile(evidence)):
        raise ProviderError("output must not refer to the input evidence file")
    if output.is_symlink() or (output.exists() and not output.is_file()):
        raise ProviderError("output must be a regular file in an existing private directory")
    base = read_base(evidence, symbol, end)
    if fetcher is None:
        try:
            fetcher = importlib.import_module(f"{provider}_daily").fetch
        except ModuleNotFoundError:
            raise ProviderError("this optional provider adapter is unavailable") from None
    bars = fetcher(symbol[:6], start, end)
    if not isinstance(bars, list) or not 1 <= len(bars) <= 300:
        raise ProviderError("provider returned no usable bars or exceeded the row limit; no file written")
    seen = set()
    for bar in bars:
        if not isinstance(bar, dict) or set(bar) != BAR_KEYS:
            raise ProviderError("invalid daily bar fields")
        day = bar["date"]
        iso_day(day)
        if not start <= day <= end or day in seen:
            raise ProviderError("duplicate or out-of-window daily bar")
        seen.add(day)
        numbers = [bar[key] for key in ("open", "high", "low", "close", "volume")]
        if not all(type(v) in (float, int) and math.isfinite(v) for v in numbers):
            raise ProviderError("non-finite or non-numeric daily bar")
        opened, high, low, closed, volume = numbers
        if (not 0 < low <= min(opened, closed) <= max(opened, closed) <= high
                or not 0 <= volume <= 2**53 - 1 or int(volume) != volume):
            raise ProviderError("inconsistent prices or invalid share volume")
    chart = dict(symbol=symbol, asOf=end, source=SOURCES[provider], adjustment="unadjusted",
                 bars=sorted(bars, key=lambda bar: bar["date"]))
    packet = dict(symbol=symbol, asOf=end, items=base["items"], coverage=base.get("coverage", {}), chart=chart)
    # Derive version from the frozen normalized result; an identical re-export is stable.
    packet["version"] = "daily-" + hashlib.sha256(encode(packet)).hexdigest()
    raw = encode(packet)
    if len(raw) > MAX_PACKET:
        raise ProviderError("result exceeds the 48,000-byte DSH packet bound; no file written")
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(dir=output.parent, delete=False) as stream:
            temporary = stream.name
            stream.write(raw)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, output)
        temporary = None
    finally:
        if temporary is not None:
            Path(temporary).unlink(missing_ok=True)
    return packet


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--provider", required=True, choices=SOURCES)
    parser.add_argument("--symbol", required=True, help="e.g. six digits plus .SH or .SZ")
    parser.add_argument("--start", required=True, help="inclusive Shanghai date")
    parser.add_argument("--end", required=True, help="inclusive cutoff, before current Shanghai date")
    parser.add_argument("--evidence", required=True, type=Path, help="existing matching evidence JSON")
    parser.add_argument("--output", required=True, type=Path, help="distinct output path, atomically replaced on success")
    args = parser.parse_args(argv)
    try:
        packet = export(args.provider, args.symbol, args.start, args.end, args.evidence, args.output)
    except ProviderError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    except (OSError, ValueError, OverflowError, UnicodeError):
        print("could not validate or safely write the daily packet", file=sys.stderr)
        return 1
    bars = packet["chart"]["bars"]
    print(f"Exported {len(bars)} bars, {bars[0]['date']} through {bars[-1]['date']}; missing dates not inferred.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
