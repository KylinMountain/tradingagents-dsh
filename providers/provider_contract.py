"""Shared contract for optional manually invoked A-share daily exporters."""
from datetime import date, datetime
import re
from zoneinfo import ZoneInfo


class ProviderError(Exception):
    """A concise operator-facing error; never include SDK response or secret."""


def exchange_for(symbol):
    if not isinstance(symbol, str) or not re.fullmatch(r"[0-9]{6}", symbol):
        raise ProviderError("expected a single six-digit A-share code")
    if symbol[:3] in ("600", "601", "603", "605", "688"):
        return "SH"
    if symbol[:3] in ("000", "001", "002", "003", "300", "301"):
        return "SZ"
    raise ProviderError("stock code not in supported Shanghai/Shenzhen A-share ranges")


def iso_day(value):
    try:
        if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
            raise ValueError()
        return date.fromisoformat(value)
    except ValueError:
        raise ProviderError("expected a valid YYYY-MM-DD date") from None


def validate_window(start, end, *, today=None):
    first, last = iso_day(start), iso_day(end)
    if today is None:
        today = datetime.now(ZoneInfo("Asia/Shanghai")).date()
    if first > last or (last - first).days > 299:
        raise ProviderError("expected an inclusive window of 1–300 calendar days")
    if last >= today:
        raise ProviderError("cutoff must be before today in Asia/Shanghai")
